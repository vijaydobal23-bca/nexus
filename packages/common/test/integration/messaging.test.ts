/**
 * Messaging integration tests against a real RabbitMQ and a MongoDB replica set.
 *
 *   docker run -d --name nexus-it-rabbit -p 56720:5672 rabbitmq:4-management
 *   docker run -d --name nexus-it-mongo -p 27117:27017 mongo:8 --replSet rs0 --bind_ip_all
 *   docker exec nexus-it-mongo mongosh --quiet --eval "rs.initiate()"
 *   npm run test:integration --workspace=@nexus/common
 *
 * The broker-restart test runs only when NEXUS_IT_RABBIT_CONTAINER names the
 * RabbitMQ container (it is restarted with `docker restart`).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import amqplib, { type Channel, type ChannelModel } from "amqplib";
import mongoose from "mongoose";
import { z } from "zod";
import { createEvent, defineEvent, type EventEnvelope } from "../../src/messaging/envelope.ts";
import { NonRetryableError } from "../../src/messaging/errors.ts";
import { InboxModel, ensureMessagingCollections, processOnce, processOnceTransactional } from "../../src/messaging/inbox.ts";
import { OutboxModel, OutboxRelay, enqueueEvents } from "../../src/messaging/outbox.ts";
import { RabbitClient } from "../../src/messaging/rabbit.ts";
import { memoryLogger } from "../unit/helpers.ts";

const RABBIT_URL = process.env.NEXUS_IT_RABBIT_URL ?? "amqp://guest:guest@127.0.0.1:56720";
const MONGO_URI =
  process.env.NEXUS_IT_MONGO_URI ?? "mongodb://127.0.0.1:27117/nexus_it?replicaSet=rs0&directConnection=true";
const RABBIT_CONTAINER = process.env.NEXUS_IT_RABBIT_CONTAINER;

const run = randomUUID().replace(/-/g, "").slice(0, 10);
let counter = 0;

/** A unique event type and queue per test, so tests cannot see each other's messages. */
function fixture() {
  counter += 1;
  const type = `it.r${run}.e${counter}`;
  const contract = defineEvent(type, 1, z.object({ n: z.number().int() }));
  return { type, contract, queue: `it.${run}.q${counter}` };
}

const Effect = mongoose.model(
  "ItEffect",
  new mongoose.Schema({ eventId: String, n: Number }, { collection: "it_effects" })
);

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 15_000, label = "condition") {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`Timed out waiting for ${label}`);
}

describe("messaging (RabbitMQ + MongoDB)", { timeout: 180_000 }, () => {
  const { logger } = memoryLogger("fatal");
  let client: RabbitClient;
  let raw: ChannelModel;
  let rawChannel: Channel;

  before(async () => {
    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10_000 });
    await mongoose.connection.db!.dropDatabase();
    await ensureMessagingCollections([OutboxModel, InboxModel, Effect]);

    client = new RabbitClient({
      url: RABBIT_URL,
      service: "it",
      logger,
      reconnectInitialDelayMs: 200,
      reconnectMaxDelayMs: 2000,
    });
    await client.start();
    assert.ok(client.isConnected(), "RabbitMQ not reachable at " + RABBIT_URL);

    raw = await amqplib.connect(RABBIT_URL);
    rawChannel = await raw.createChannel();
  });

  after(async () => {
    await client?.close(2000);
    await raw?.close().catch(() => undefined);
    await mongoose.disconnect();
  });

  async function dlqMessages(queue: string) {
    const messages = [];
    for (;;) {
      const message = await rawChannel.get(`${queue}.dlq`, { noAck: true });
      if (!message) break;
      messages.push(message);
    }
    return messages;
  }

  it("publishes outbox events only for committed transactions, and exactly once into the consumer's effects", async () => {
    const { contract, queue, type } = fixture();
    const received: EventEnvelope[] = [];

    await client.subscribe({
      queue,
      bindings: [type],
      handler: async (envelope) => {
        received.push(envelope);
        await processOnceTransactional(queue, envelope, async (session) => {
          await Effect.create([{ eventId: envelope.id, n: (envelope.data as { n: number }).n }], { session });
        });
      },
    });

    // Committed: business write + outbox in one transaction.
    const committed = createEvent(contract, { n: 1 }, { producer: "it" });
    await mongoose.connection.transaction(async (session) => {
      await Effect.create([{ eventId: "business-write", n: 0 }], { session });
      await enqueueEvents([committed], { session });
    });

    // Aborted: neither the write nor the event may survive.
    const aborted = createEvent(contract, { n: 2 }, { producer: "it" });
    await assert.rejects(
      mongoose.connection.transaction(async (session) => {
        await enqueueEvents([aborted], { session });
        throw new Error("business rule failed");
      })
    );
    assert.equal(await OutboxModel.countDocuments({ _id: aborted.id }), 0);

    const relay = new OutboxRelay({ client, logger, pollIntervalMs: 100 });
    relay.start();
    try {
      await waitFor(() => received.length >= 1, 15_000, "outbox delivery");
      await waitFor(
        async () => (await OutboxModel.findById(committed.id).lean())?.status === "PUBLISHED",
        5000,
        "PUBLISHED status"
      );
    } finally {
      await relay.stop();
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(received.length, 1);
    assert.equal(received[0]!.id, committed.id);
    assert.equal(await Effect.countDocuments({ eventId: committed.id }), 1);
    assert.equal(await Effect.countDocuments({ eventId: aborted.id }), 0);
  });

  it("de-duplicates redelivered events with the inbox", async () => {
    const { contract, queue, type } = fixture();
    const results: string[] = [];
    await client.subscribe({
      queue,
      bindings: [type],
      handler: async (envelope) => {
        results.push(
          await processOnceTransactional(queue, envelope, async (session) => {
            await Effect.create([{ eventId: envelope.id, n: 99 }], { session });
          })
        );
      },
    });

    const event = createEvent(contract, { n: 7 }, { producer: "it" });
    await client.publish(event);
    await client.publish(event);
    await waitFor(() => results.length === 2, 10_000, "two deliveries");
    assert.deepEqual(results.sort(), ["duplicate", "processed"]);
    assert.equal(await Effect.countDocuments({ eventId: event.id }), 1);
  });

  it("processOnce (non-transactional) skips already processed events", async () => {
    const event = createEvent(fixture().contract, { n: 1 }, { producer: "it" });
    let calls = 0;
    assert.equal(await processOnce("it-plain", event, async () => void (calls += 1)), "processed");
    assert.equal(await processOnce("it-plain", event, async () => void (calls += 1)), "duplicate");
    assert.equal(calls, 1);
  });

  it("retries a failing handler through the retry queue, then succeeds", async () => {
    const { contract, queue, type } = fixture();
    const attempts: number[] = [];
    await client.subscribe({
      queue,
      bindings: [type],
      retryDelayMs: 300,
      maxAttempts: 5,
      handler: async (_envelope, context) => {
        attempts.push(context.attempt);
        if (context.attempt < 3) throw new Error("transient failure");
      },
    });

    await client.publish(createEvent(contract, { n: 1 }, { producer: "it" }));
    await waitFor(() => attempts.length === 3, 10_000, "three attempts");
    await new Promise((resolve) => setTimeout(resolve, 800));
    assert.deepEqual(attempts, [1, 2, 3]);
    assert.equal((await dlqMessages(queue)).length, 0);
  });

  it("dead-letters after maxAttempts with the error and attempt count", async () => {
    const { contract, queue, type } = fixture();
    let calls = 0;
    await client.subscribe({
      queue,
      bindings: [type],
      retryDelayMs: 200,
      maxAttempts: 3,
      handler: async () => {
        calls += 1;
        throw new Error("always fails");
      },
    });

    const event = createEvent(contract, { n: 1 }, { producer: "it" });
    await client.publish(event);
    await waitFor(async () => (await rawChannel.checkQueue(`${queue}.dlq`)).messageCount === 1, 10_000, "DLQ");
    const [dead] = await dlqMessages(queue);
    assert.equal(calls, 3);
    assert.equal(dead!.properties.messageId, event.id);
    assert.equal(dead!.properties.headers?.["x-attempts"], 3);
    assert.match(String(dead!.properties.headers?.["x-error"]), /always fails/);
    assert.equal(dead!.properties.headers?.["x-original-routing-key"], type);
    assert.equal(JSON.parse(dead!.content.toString()).id, event.id);
  });

  it("dead-letters non-retryable failures and poison messages immediately", async () => {
    const { contract, queue, type } = fixture();
    let calls = 0;
    await client.subscribe({
      queue,
      bindings: [type],
      retryDelayMs: 200,
      maxAttempts: 5,
      handler: async () => {
        calls += 1;
        throw new NonRetryableError("downstream said 400");
      },
    });

    await client.publish(createEvent(contract, { n: 1 }, { producer: "it" }));
    // Poison: not JSON at all, published straight onto the exchange.
    rawChannel.publish("nexus.events", type, Buffer.from("not json"));

    await waitFor(async () => (await rawChannel.checkQueue(`${queue}.dlq`)).messageCount === 2, 10_000, "2 DLQ messages");
    const dead = await dlqMessages(queue);
    assert.equal(calls, 1);
    assert.ok(dead.every((message) => message.properties.headers?.["x-attempts"] === 1));
  });

  it("close() waits for in-flight handlers before closing", async () => {
    const { contract, queue, type } = fixture();
    const local = new RabbitClient({ url: RABBIT_URL, service: "it-close", logger });
    await local.start();
    let started = false;
    let finished = false;
    await local.subscribe({
      queue,
      bindings: [type],
      handler: async () => {
        started = true;
        await new Promise((resolve) => setTimeout(resolve, 700));
        finished = true;
      },
    });

    await local.publish(createEvent(contract, { n: 1 }, { producer: "it" }));
    await waitFor(() => started, 5000, "handler start");
    await local.close(5000);
    assert.equal(finished, true);
    // Acked before close: nothing left in the queue.
    assert.equal((await rawChannel.checkQueue(queue)).messageCount, 0);
  });

  it("drains a legacy queue and removes its catch-all binding", async () => {
    const legacyQueue = `it.${run}.legacy`;
    await rawChannel.assertExchange("nexus.events", "topic", { durable: true });
    await rawChannel.assertQueue(legacyQueue, { durable: true });
    await rawChannel.bindQueue(legacyQueue, "nexus.events", "#");
    rawChannel.sendToQueue(legacyQueue, Buffer.from(JSON.stringify({ taskType: "LEGACY", n: 1 })));

    const bodies: unknown[] = [];
    await client.consumeLegacy({ queue: legacyQueue, unbind: ["#"], handler: async (body) => void bodies.push(body) });
    await waitFor(() => bodies.length === 1, 5000, "legacy message");
    assert.deepEqual(bodies[0], { taskType: "LEGACY", n: 1 });

    // After unbinding, new events no longer reach the legacy queue.
    await client.publish(createEvent(fixture().contract, { n: 1 }, { producer: "it" }));
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(bodies.length, 1);

    // A legacy queue that does not exist is ignored.
    await client.consumeLegacy({ queue: `it.${run}.missing`, handler: async () => undefined });
    assert.ok(client.isConnected());
  });

  it("reconnects after a broker restart, re-subscribes, and flushes the outbox", { skip: !RABBIT_CONTAINER }, async () => {
    const { contract, queue, type } = fixture();
    const received: string[] = [];
    await client.subscribe({
      queue,
      bindings: [type],
      handler: async (envelope) => void received.push(envelope.id),
    });
    const relay = new OutboxRelay({ client, logger, pollIntervalMs: 200 });
    relay.start();

    try {
      await raw.close().catch(() => undefined);
      execFileSync("docker", ["restart", RABBIT_CONTAINER!], { stdio: "ignore" });

      // While the client is reconnecting, the event waits in the outbox.
      const event = createEvent(contract, { n: 1 }, { producer: "it" });
      await enqueueEvents([event]);

      await waitFor(() => client.isConnected(), 60_000, "reconnect");
      await waitFor(() => received.includes(event.id), 30_000, "delivery after reconnect");

      // The re-created subscription also handles direct publishes.
      const second = createEvent(contract, { n: 2 }, { producer: "it" });
      await client.publish(second);
      await waitFor(() => received.includes(second.id), 10_000, "second delivery");
    } finally {
      await relay.stop();
      raw = await amqplib.connect(RABBIT_URL);
      rawChannel = await raw.createChannel();
    }
  });
});
