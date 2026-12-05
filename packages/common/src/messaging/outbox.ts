import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession, type Model } from "mongoose";
import { outboxOldestPendingAge, outboxPending } from "../http/metrics.js";
import type { Logger } from "../logger.js";
import type { EventEnvelope } from "./envelope.js";
import type { RabbitClient } from "./rabbit.js";

/**
 * Transactional outbox.
 *
 * A producer writes its events into `outbox_events` in the SAME MongoDB
 * transaction as the state change they describe, so either both are committed
 * or neither is. The OutboxRelay later publishes them to RabbitMQ with
 * publisher confirms and marks them PUBLISHED.
 *
 * Delivery is at-least-once: a crash between the broker confirm and the
 * status update republishes the event, so consumers de-duplicate on the
 * event id (see inbox.ts). Order is not guaranteed across events.
 */

export type OutboxStatus = "PENDING" | "PUBLISHED";

export interface OutboxRecord {
  _id: string;
  type: string;
  version: number;
  exchange: string;
  routingKey: string;
  /** The serialized envelope, stored as text so it is published byte-for-byte. */
  payload: string;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: Date;
  lockedUntil?: Date | null;
  lockedBy?: string | null;
  lastError?: string;
  publishedAt?: Date;
  createdAt: Date;
}

const PUBLISHED_RETENTION_SECONDS = 7 * 24 * 60 * 60;

const outboxSchema = new mongoose.Schema<OutboxRecord>(
  {
    _id: { type: String, required: true },
    type: { type: String, required: true },
    version: { type: Number, required: true },
    exchange: { type: String, required: true },
    routingKey: { type: String, required: true },
    payload: { type: String, required: true },
    status: { type: String, enum: ["PENDING", "PUBLISHED"], default: "PENDING", required: true },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    lockedUntil: { type: Date, default: null },
    lockedBy: { type: String, default: null },
    lastError: { type: String },
    publishedAt: { type: Date },
  },
  {
    collection: "outbox_events",
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

// The relay's claim query.
outboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
// Published events are kept a week for troubleshooting, then removed.
outboxSchema.index({ publishedAt: 1 }, { expireAfterSeconds: PUBLISHED_RETENTION_SECONDS });

export const OutboxModel: Model<OutboxRecord> =
  (mongoose.models.OutboxEvent as Model<OutboxRecord> | undefined) ??
  mongoose.model<OutboxRecord>("OutboxEvent", outboxSchema);

export interface EnqueueOptions {
  /** The session of the business transaction. Omit only when there is no state change to tie the event to. */
  session?: ClientSession;
  exchange?: string;
}

/** Stores events in the outbox. Call inside the transaction that makes the state change. */
export async function enqueueEvents(envelopes: EventEnvelope[], options: EnqueueOptions = {}): Promise<void> {
  if (envelopes.length === 0) return;
  const docs = envelopes.map((envelope) => ({
    _id: envelope.id,
    type: envelope.type,
    version: envelope.version,
    exchange: options.exchange ?? "nexus.events",
    routingKey: envelope.type,
    payload: JSON.stringify(envelope),
  }));
  await OutboxModel.create(docs, { session: options.session, ordered: true });
}

export interface OutboxRelayOptions {
  client: RabbitClient;
  logger: Logger;
  pollIntervalMs?: number;
  batchSize?: number;
  /** How long a claimed event stays reserved for this instance. */
  lockMs?: number;
  maxBackoffMs?: number;
}

/**
 * Publishes pending outbox events. Safe to run in every replica: each event is
 * claimed with an atomic findOneAndUpdate lease before it is published.
 */
export class OutboxRelay {
  private readonly instanceId = `${process.pid}-${randomUUID().slice(0, 8)}`;
  private readonly options: Required<Omit<OutboxRelayOptions, "client" | "logger">> &
    Pick<OutboxRelayOptions, "client" | "logger">;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private rerunRequested = false;
  private stopped = true;
  private lastGaugeUpdate = 0;

  constructor(options: OutboxRelayOptions) {
    this.options = {
      pollIntervalMs: 1000,
      batchSize: 100,
      lockMs: 30_000,
      maxBackoffMs: 60_000,
      ...options,
    };
    // Flush whatever accumulated while the broker was down.
    options.client.onConnected(() => this.kick());
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.schedule(0);
  }

  /** Publish now instead of waiting for the next poll (call after a commit). */
  kick(): void {
    if (this.stopped) return;
    if (this.running) {
      this.rerunRequested = true;
      return;
    }
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running;
  }

  /** Runs one relay pass. Exposed for tests and scripts. */
  async runOnce(): Promise<number> {
    let published = 0;
    if (this.options.client.isConnected()) {
      for (let i = 0; i < this.options.batchSize && !this.stopped; i++) {
        const record = await this.claimNext();
        if (!record) break;
        if (await this.publishRecord(record)) published += 1;
      }
    }
    await this.updateGauges();
    return published;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.running = this.runOnce()
        .then(() => undefined)
        .catch((error) => this.options.logger.error({ err: error }, "Outbox relay pass failed"))
        .finally(() => {
          this.running = null;
          const again = this.rerunRequested;
          this.rerunRequested = false;
          this.schedule(again ? 0 : this.options.pollIntervalMs);
        });
    }, delayMs);
    this.timer.unref();
  }

  private async claimNext(): Promise<OutboxRecord | null> {
    const now = new Date();
    return OutboxModel.findOneAndUpdate(
      {
        status: "PENDING",
        nextAttemptAt: { $lte: now },
        $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
      },
      { $set: { lockedUntil: new Date(now.getTime() + this.options.lockMs), lockedBy: this.instanceId } },
      { sort: { nextAttemptAt: 1, createdAt: 1 }, new: true }
    ).lean<OutboxRecord>();
  }

  private async publishRecord(record: OutboxRecord): Promise<boolean> {
    try {
      const envelope = JSON.parse(record.payload) as EventEnvelope;
      await this.options.client.publishRaw(record.exchange, record.routingKey, Buffer.from(record.payload), {
        contentType: "application/json",
        messageId: envelope.id,
        type: envelope.type,
        appId: envelope.producer,
        correlationId: envelope.correlationId,
        timestamp: Math.floor(Date.parse(envelope.occurredAt) / 1000),
        headers: { "x-event-version": envelope.version },
      });
      await OutboxModel.updateOne(
        { _id: record._id, lockedBy: this.instanceId },
        {
          $set: { status: "PUBLISHED", publishedAt: new Date(), lockedUntil: null, lockedBy: null },
          $unset: { lastError: 1 },
        }
      );
      return true;
    } catch (error: any) {
      const attempts = record.attempts + 1;
      const backoff = Math.min(this.options.maxBackoffMs, 1000 * 2 ** Math.min(attempts, 16));
      this.options.logger.warn(
        { err: error, eventId: record._id, type: record.type, attempts },
        "Outbox publish failed; will retry"
      );
      await OutboxModel.updateOne(
        { _id: record._id, lockedBy: this.instanceId },
        {
          $set: {
            attempts,
            nextAttemptAt: new Date(Date.now() + backoff),
            lastError: String(error?.message ?? error).slice(0, 500),
            lockedUntil: null,
            lockedBy: null,
          },
        }
      ).catch(() => undefined);
      return false;
    }
  }

  private async updateGauges(): Promise<void> {
    if (Date.now() - this.lastGaugeUpdate < 15_000) return;
    this.lastGaugeUpdate = Date.now();
    try {
      const [pending, oldest] = await Promise.all([
        OutboxModel.countDocuments({ status: "PENDING" }),
        OutboxModel.findOne({ status: "PENDING" }).sort({ createdAt: 1 }).select({ createdAt: 1 }).lean(),
      ]);
      outboxPending.set(pending);
      outboxOldestPendingAge.set(oldest ? (Date.now() - new Date(oldest.createdAt).getTime()) / 1000 : 0);
    } catch {
      // Metrics only; the next pass retries.
    }
  }
}
