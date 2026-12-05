import os from "node:os";
import amqplib, { type Channel, type ChannelModel, type ConfirmChannel, type ConsumeMessage, type Options } from "amqplib";
import { runWithContext } from "../context.js";
import type { HealthCheck } from "../http/health.js";
import { messageHandlingDuration, messagesConsumed, messagesPublished } from "../http/metrics.js";
import type { Logger } from "../logger.js";
import { parseEnvelope, type EventEnvelope } from "./envelope.js";
import { BrokerUnavailableError, NonRetryableError } from "./errors.js";

export const EVENTS_EXCHANGE = "nexus.events";

const ATTEMPTS_HEADER = "x-attempts";
const MAX_ERROR_HEADER_LENGTH = 500;

export interface MessageContext {
  /** 1 for the first delivery, 2 for the first retry, ... */
  attempt: number;
  maxAttempts: number;
  queue: string;
  routingKey: string;
}

export type EventHandler = (envelope: EventEnvelope, context: MessageContext) => Promise<void>;

export interface SubscribeOptions {
  /** Durable queue owned by this consumer, e.g. "nexus.admin.audit". */
  queue: string;
  /** Routing-key patterns bound on the events exchange. Empty for a queue that only receives direct sends. */
  bindings: string[];
  handler: EventHandler;
  /** Unacked messages per consumer channel. Default 10. */
  prefetch?: number;
  /** Total deliveries including the first. Default 5. */
  maxAttempts?: number;
  /**
   * Delay before a retry. It is the retry queue's x-message-ttl, so changing it
   * for an existing queue needs the retry queue deleted first. Default 10s.
   */
  retryDelayMs?: number;
}

export interface LegacyConsumerOptions {
  /** A pre-envelope queue to drain, if it still exists. It is never declared. */
  queue: string;
  /** Bindings to remove from the events exchange, so the queue stops filling. */
  unbind?: string[];
  /** Receives the parsed JSON body. Throwing drops the message (legacy queues have no DLQ). */
  handler: (body: unknown) => Promise<void>;
}

export interface RabbitClientOptions {
  url: string;
  /** Used in the connection name shown in the RabbitMQ management UI. */
  service: string;
  logger: Logger;
  exchange?: string;
  /** Queue type for main and dead-letter queues. Default RABBITMQ_QUEUE_TYPE or "quorum". */
  queueType?: "quorum" | "classic";
  heartbeatSec?: number;
  reconnectInitialDelayMs?: number;
  reconnectMaxDelayMs?: number;
  /** How long publish() waits for the broker confirm. Default 10s. */
  confirmTimeoutMs?: number;
}

interface ActiveConsumer {
  channel: Channel;
  consumerTag: string;
}

/**
 * RabbitMQ client with:
 *  - publisher confirms (publish resolves only once the broker has the message)
 *  - one durable topic exchange (nexus.events)
 *  - per-consumer queues with retry (TTL queue) and dead-letter queues:
 *        <queue>  --fail, attempts left-->  <queue>.retry --TTL--> <queue>
 *        <queue>  --fail, no attempts / poison-->  <queue>.dlq
 *  - manual ack, prefetch, automatic reconnect with re-subscription
 *  - graceful close that waits for in-flight handlers
 */
export class RabbitClient {
  private readonly options: Required<Omit<RabbitClientOptions, "logger" | "url" | "service">> &
    Pick<RabbitClientOptions, "logger" | "url" | "service">;
  private connection: ChannelModel | null = null;
  private publisher: ConfirmChannel | null = null;
  private readonly subscriptions: SubscribeOptions[] = [];
  private readonly legacyConsumers: LegacyConsumerOptions[] = [];
  private consumers: ActiveConsumer[] = [];
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private connecting: Promise<void> | null = null;
  private closing = false;
  private inFlight = 0;
  private idleWaiters: Array<() => void> = [];
  private readonly connectedListeners: Array<() => void> = [];

  constructor(options: RabbitClientOptions) {
    const queueType = (options.queueType ??
      (process.env.RABBITMQ_QUEUE_TYPE === "classic" ? "classic" : "quorum")) as "quorum" | "classic";
    this.options = {
      exchange: EVENTS_EXCHANGE,
      heartbeatSec: 30,
      reconnectInitialDelayMs: 1000,
      reconnectMaxDelayMs: 30_000,
      confirmTimeoutMs: 10_000,
      ...options,
      queueType,
    };
  }

  private get logger(): Logger {
    return this.options.logger;
  }

  get exchange(): string {
    return this.options.exchange;
  }

  isConnected(): boolean {
    return this.publisher !== null;
  }

  /** Called after every successful (re)connection. */
  onConnected(listener: () => void): void {
    this.connectedListeners.push(listener);
  }

  /**
   * Connects in the background. Resolves after the first attempt whether or
   * not it succeeded, so a service can start while the broker is down; the
   * client keeps reconnecting.
   */
  async start(): Promise<void> {
    this.closing = false;
    await this.connectOnce();
  }

  /** Registers a consumer. Applied now if connected, and again after every reconnect. */
  async subscribe(subscription: SubscribeOptions): Promise<void> {
    this.subscriptions.push(subscription);
    if (this.connection) await this.setupConsumer(this.connection, subscription);
  }

  async consumeLegacy(options: LegacyConsumerOptions): Promise<void> {
    this.legacyConsumers.push(options);
    if (this.connection) await this.setupLegacyConsumer(this.connection, options);
  }

  // ------------------------------------------------------------ connection

  private connectOnce(): Promise<void> {
    if (this.connecting) return this.connecting;
    this.connecting = this.connect()
      .catch((error) => {
        this.logger.warn({ err: error, attempt: this.reconnectAttempt }, "RabbitMQ connection failed");
        this.scheduleReconnect();
      })
      .finally(() => {
        this.connecting = null;
      });
    return this.connecting;
  }

  private async connect(): Promise<void> {
    const connection = await amqplib.connect(withHeartbeat(this.options.url, this.options.heartbeatSec), {
      clientProperties: { connection_name: `${this.options.service}@${os.hostname()}` },
    });

    try {
      connection.on("error", (error) => this.logger.warn({ err: error }, "RabbitMQ connection error"));
      connection.on("blocked", (reason) => this.logger.warn({ reason }, "RabbitMQ connection blocked"));
      connection.on("unblocked", () => this.logger.info("RabbitMQ connection unblocked"));
      connection.on("close", () => this.handleConnectionClosed(connection));

      const publisher = await connection.createConfirmChannel();
      publisher.on("error", (error) => this.logger.warn({ err: error }, "RabbitMQ publisher channel error"));
      // A channel-level error closes only the channel; reconnect everything to restore a clean state.
      publisher.on("close", () => {
        if (this.connection === connection && !this.closing) {
          this.logger.warn("RabbitMQ publisher channel closed; reconnecting");
          void connection.close().catch(() => undefined);
        }
      });
      await publisher.assertExchange(this.options.exchange, "topic", { durable: true });

      this.connection = connection;
      this.publisher = publisher;

      for (const subscription of this.subscriptions) {
        await this.setupConsumer(connection, subscription);
      }
      for (const legacy of this.legacyConsumers) {
        await this.setupLegacyConsumer(connection, legacy);
      }
    } catch (error) {
      this.connection = null;
      this.publisher = null;
      await connection.close().catch(() => undefined);
      throw error;
    }

    this.reconnectAttempt = 0;
    this.logger.info({ subscriptions: this.subscriptions.map((s) => s.queue) }, "RabbitMQ connected");
    for (const listener of this.connectedListeners) {
      try {
        listener();
      } catch (error) {
        this.logger.error({ err: error }, "RabbitMQ onConnected listener failed");
      }
    }
  }

  private handleConnectionClosed(connection: ChannelModel): void {
    if (this.connection !== connection && this.connection !== null) return;
    this.connection = null;
    this.publisher = null;
    this.consumers = [];
    if (this.closing) return;
    this.logger.warn("RabbitMQ connection closed; reconnecting");
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.closing || this.reconnectTimer) return;
    const base = Math.min(
      this.options.reconnectMaxDelayMs,
      this.options.reconnectInitialDelayMs * 2 ** this.reconnectAttempt
    );
    const delay = Math.round(base * (0.8 + Math.random() * 0.4));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectOnce();
    }, delay);
    this.reconnectTimer.unref();
  }

  // ------------------------------------------------------------ publishing

  /** Publishes an event to the events exchange, routed by its type. Resolves once confirmed. */
  async publish(envelope: EventEnvelope): Promise<void> {
    await this.publishRaw(this.options.exchange, envelope.type, Buffer.from(JSON.stringify(envelope)), propertiesFor(envelope));
  }

  /** Low-level confirmed publish. Throws BrokerUnavailableError when disconnected. */
  async publishRaw(exchange: string, routingKey: string, content: Buffer, properties: Options.Publish): Promise<void> {
    const channel = this.publisher;
    if (!channel) {
      messagesPublished.inc({ exchange, routing_key: routingKey, outcome: "unavailable" });
      throw new BrokerUnavailableError();
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out waiting for publisher confirm")), this.options.confirmTimeoutMs);
        try {
          channel.publish(exchange, routingKey, content, { persistent: true, ...properties }, (error) => {
            clearTimeout(timer);
            if (error) reject(error instanceof Error ? error : new Error(String(error)));
            else resolve();
          });
        } catch (error) {
          clearTimeout(timer);
          reject(error);
        }
      });
      messagesPublished.inc({ exchange, routing_key: routingKey, outcome: "confirmed" });
    } catch (error) {
      messagesPublished.inc({ exchange, routing_key: routingKey, outcome: "failed" });
      throw error;
    }
  }

  // ------------------------------------------------------------ consuming

  private async setupConsumer(connection: ChannelModel, subscription: SubscribeOptions): Promise<void> {
    const { queue } = subscription;
    const retryQueue = `${queue}.retry`;
    const deadLetterQueue = `${queue}.dlq`;
    const queueTypeArgs = { "x-queue-type": this.options.queueType };

    const channel = await connection.createChannel();
    channel.on("error", (error) => this.logger.warn({ err: error, queue }, "RabbitMQ consumer channel error"));
    channel.on("close", () => {
      this.consumers = this.consumers.filter((consumer) => consumer.channel !== channel);
      // Closed by the broker while the connection stays up (e.g. queue deleted): rebuild.
      if (this.connection === connection && !this.closing) {
        this.logger.warn({ queue }, "RabbitMQ consumer channel closed; reconnecting");
        void connection.close().catch(() => undefined);
      }
    });

    await channel.assertQueue(deadLetterQueue, { durable: true, arguments: queueTypeArgs });
    await channel.assertQueue(retryQueue, {
      durable: true,
      arguments: {
        // Classic: queue-level TTL for retries is well supported and the delay is uniform.
        "x-queue-type": "classic",
        "x-message-ttl": subscription.retryDelayMs ?? 10_000,
        "x-dead-letter-exchange": "",
        "x-dead-letter-routing-key": queue,
      },
    });
    await channel.assertQueue(queue, {
      durable: true,
      arguments: {
        ...queueTypeArgs,
        // Anything rejected without requeue (or over the delivery limit) lands in the DLQ.
        "x-dead-letter-exchange": "",
        "x-dead-letter-routing-key": deadLetterQueue,
      },
    });
    for (const pattern of subscription.bindings) {
      await channel.bindQueue(queue, this.options.exchange, pattern);
    }

    await channel.prefetch(subscription.prefetch ?? 10);
    const { consumerTag } = await channel.consume(
      queue,
      (message) => {
        if (!message) {
          this.logger.warn({ queue }, "Consumer cancelled by the broker");
          return;
        }
        void this.handleMessage(subscription, channel, message);
      },
      { noAck: false }
    );
    this.consumers.push({ channel, consumerTag });
  }

  private async handleMessage(subscription: SubscribeOptions, channel: Channel, message: ConsumeMessage): Promise<void> {
    const { queue } = subscription;
    const maxAttempts = subscription.maxAttempts ?? 5;
    const headers = message.properties.headers ?? {};
    const attempt = (Number(headers[ATTEMPTS_HEADER]) || 0) + 1;
    const routingKey = String(headers["x-original-routing-key"] ?? message.fields.routingKey);

    this.inFlight += 1;
    const stopTimer = messageHandlingDuration.startTimer({ queue });

    try {
      let envelope: EventEnvelope;
      try {
        envelope = parseEnvelope(JSON.parse(message.content.toString("utf8")));
      } catch (error) {
        await this.deadLetter(subscription, channel, message, error, attempt, routingKey);
        return;
      }

      try {
        await runWithContext({ correlationId: envelope.correlationId ?? envelope.id }, () =>
          subscription.handler(envelope, { attempt, maxAttempts, queue, routingKey })
        );
        safeAck(channel, message);
        messagesConsumed.inc({ queue, outcome: "ack" });
      } catch (error) {
        const retryable = !(error instanceof NonRetryableError);
        if (retryable && attempt < maxAttempts) {
          await this.retry(subscription, channel, message, error, attempt, routingKey);
        } else {
          await this.deadLetter(subscription, channel, message, error, attempt, routingKey);
        }
      }
    } finally {
      stopTimer();
      this.inFlight -= 1;
      if (this.inFlight === 0) {
        for (const resolve of this.idleWaiters.splice(0)) resolve();
      }
    }
  }

  private async retry(
    subscription: SubscribeOptions,
    channel: Channel,
    message: ConsumeMessage,
    error: unknown,
    attempt: number,
    routingKey: string
  ): Promise<void> {
    const { queue } = subscription;
    this.logger.warn(
      { queue, attempt, messageId: message.properties.messageId, err: error },
      "Message handler failed; scheduling retry"
    );
    try {
      await this.publishRaw("", `${queue}.retry`, message.content, {
        ...republishProperties(message),
        headers: {
          ...republishHeaders(message),
          [ATTEMPTS_HEADER]: attempt,
          "x-original-routing-key": routingKey,
          "x-last-error": errorText(error),
        },
      });
      safeAck(channel, message);
      messagesConsumed.inc({ queue, outcome: "retry" });
    } catch (publishError) {
      // Could not schedule the retry: dead-letter via the queue's DLX rather than lose it.
      this.logger.error({ queue, err: publishError }, "Retry publish failed; dead-lettering");
      safeNack(channel, message);
      messagesConsumed.inc({ queue, outcome: "dead_letter" });
    }
  }

  private async deadLetter(
    subscription: SubscribeOptions,
    channel: Channel,
    message: ConsumeMessage,
    error: unknown,
    attempt: number,
    routingKey: string
  ): Promise<void> {
    const { queue } = subscription;
    this.logger.error(
      { queue, attempt, messageId: message.properties.messageId, err: error },
      "Message dead-lettered"
    );
    try {
      await this.publishRaw("", `${queue}.dlq`, message.content, {
        ...republishProperties(message),
        headers: {
          ...republishHeaders(message),
          [ATTEMPTS_HEADER]: attempt,
          "x-original-routing-key": routingKey,
          "x-error": errorText(error),
          "x-failed-at": new Date().toISOString(),
        },
      });
      safeAck(channel, message);
    } catch {
      safeNack(channel, message);
    }
    messagesConsumed.inc({ queue, outcome: "dead_letter" });
  }

  private async setupLegacyConsumer(connection: ChannelModel, legacy: LegacyConsumerOptions): Promise<void> {
    // checkQueue on a missing queue closes the channel, so probe on a throwaway one.
    const probe = await connection.createChannel();
    probe.on("error", () => undefined);
    try {
      await probe.checkQueue(legacy.queue);
    } catch {
      return; // Queue does not exist: nothing to drain.
    } finally {
      await probe.close().catch(() => undefined);
    }

    const channel = await connection.createChannel();
    channel.on("error", (error) => this.logger.warn({ err: error, queue: legacy.queue }, "Legacy consumer channel error"));
    for (const pattern of legacy.unbind ?? []) {
      await channel.unbindQueue(legacy.queue, this.options.exchange, pattern).catch(() => undefined);
    }
    await channel.prefetch(5);
    const { consumerTag } = await channel.consume(legacy.queue, (message) => {
      if (!message) return;
      void (async () => {
        this.inFlight += 1;
        try {
          await legacy.handler(JSON.parse(message.content.toString("utf8")));
          safeAck(channel, message);
          messagesConsumed.inc({ queue: legacy.queue, outcome: "ack" });
        } catch (error) {
          this.logger.error({ queue: legacy.queue, err: error }, "Legacy message failed and was dropped");
          safeNack(channel, message);
          messagesConsumed.inc({ queue: legacy.queue, outcome: "dropped" });
        } finally {
          this.inFlight -= 1;
          if (this.inFlight === 0) for (const resolve of this.idleWaiters.splice(0)) resolve();
        }
      })();
    });
    this.consumers.push({ channel, consumerTag });
    this.logger.warn({ queue: legacy.queue }, "Draining legacy queue; delete it once empty");
  }

  // ------------------------------------------------------------ lifecycle

  healthCheck(critical = false): HealthCheck {
    return {
      name: "rabbitmq",
      critical,
      check: () => {
        if (!this.isConnected()) throw new Error("not connected");
      },
    };
  }

  /** Stops consuming, waits for in-flight handlers (up to drainTimeoutMs), then closes. */
  async close(drainTimeoutMs = 10_000): Promise<void> {
    this.closing = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    for (const consumer of this.consumers) {
      await consumer.channel.cancel(consumer.consumerTag).catch(() => undefined);
    }

    if (this.inFlight > 0) {
      await Promise.race([
        new Promise<void>((resolve) => this.idleWaiters.push(resolve)),
        new Promise<void>((resolve) => setTimeout(resolve, drainTimeoutMs).unref()),
      ]);
    }

    const connection = this.connection;
    this.connection = null;
    this.publisher = null;
    this.consumers = [];
    if (connection) await connection.close().catch(() => undefined);
  }
}

/** amqplib reads the heartbeat from the URL; a value already in the URL wins. */
export function withHeartbeat(url: string, heartbeatSec: number): string {
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("heartbeat")) parsed.searchParams.set("heartbeat", String(heartbeatSec));
    return parsed.toString();
  } catch {
    return url;
  }
}

function propertiesFor(envelope: EventEnvelope): Options.Publish {
  return {
    contentType: "application/json",
    messageId: envelope.id,
    type: envelope.type,
    appId: envelope.producer,
    correlationId: envelope.correlationId,
    timestamp: Math.floor(Date.parse(envelope.occurredAt) / 1000),
    headers: { "x-event-version": envelope.version },
  };
}

function republishProperties(message: ConsumeMessage): Options.Publish {
  const p = message.properties;
  return {
    contentType: p.contentType,
    contentEncoding: p.contentEncoding,
    messageId: p.messageId,
    correlationId: p.correlationId,
    type: p.type,
    appId: p.appId,
    timestamp: p.timestamp,
  };
}

/** Copies application headers, dropping the broker's x-death bookkeeping. */
function republishHeaders(message: ConsumeMessage): Record<string, unknown> {
  const { "x-death": _death, "x-first-death-exchange": _e, "x-first-death-queue": _q, "x-first-death-reason": _r, ...rest } =
    message.properties.headers ?? {};
  return rest;
}

function errorText(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.slice(0, MAX_ERROR_HEADER_LENGTH);
}

function safeAck(channel: Channel, message: ConsumeMessage): void {
  try {
    channel.ack(message);
  } catch {
    // Channel already closed: the broker redelivers; the inbox de-duplicates.
  }
}

function safeNack(channel: Channel, message: ConsumeMessage): void {
  try {
    channel.nack(message, false, false);
  } catch {
    // Channel already closed: the broker redelivers.
  }
}
