import mongoose, { type ClientSession, type Model } from "mongoose";
import { messagesConsumed } from "../http/metrics.js";
import type { EventEnvelope } from "./envelope.js";

/**
 * Inbox: makes consumers idempotent under at-least-once delivery.
 *
 * Each (consumer, event id) pair is recorded in `inbox_messages` with a unique
 * _id. A redelivered event finds its record and is skipped.
 */

export interface InboxRecord {
  _id: string;
  consumer: string;
  messageId: string;
  type: string;
  processedAt: Date;
}

const RETENTION_SECONDS = 30 * 24 * 60 * 60;

const inboxSchema = new mongoose.Schema<InboxRecord>(
  {
    _id: { type: String, required: true },
    consumer: { type: String, required: true },
    messageId: { type: String, required: true },
    type: { type: String, required: true },
    processedAt: { type: Date, required: true, default: () => new Date() },
  },
  { collection: "inbox_messages", versionKey: false }
);

// Redeliveries happen within minutes or hours; 30 days bounds the collection.
inboxSchema.index({ processedAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });

export const InboxModel: Model<InboxRecord> =
  (mongoose.models.InboxMessage as Model<InboxRecord> | undefined) ??
  mongoose.model<InboxRecord>("InboxMessage", inboxSchema);

export type InboxResult = "processed" | "duplicate";

function inboxKey(consumer: string, envelope: EventEnvelope): string {
  return `${consumer}:${envelope.id}`;
}

function isInboxDuplicate(error: unknown, key: string): boolean {
  const err = error as { code?: number; keyValue?: Record<string, unknown> };
  return err?.code === 11000 && err.keyValue?._id === key;
}

/**
 * Exactly-once effect for handlers whose effects are MongoDB writes in this
 * service's database: the inbox record and the handler's writes commit in one
 * transaction. The handler must use the given session for every write.
 * Requires a replica set (Atlas, or a single-node replica set locally).
 */
export async function processOnceTransactional(
  consumer: string,
  envelope: EventEnvelope,
  handler: (session: ClientSession) => Promise<void>
): Promise<InboxResult> {
  const key = inboxKey(consumer, envelope);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await InboxModel.create(
        [{ _id: key, consumer, messageId: envelope.id, type: envelope.type, processedAt: new Date() }],
        { session }
      );
      await handler(session);
    });
    return "processed";
  } catch (error) {
    if (isInboxDuplicate(error, key)) {
      messagesConsumed.inc({ queue: consumer, outcome: "duplicate" });
      return "duplicate";
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

/**
 * For handlers with external side effects (HTTP calls) that cannot share a
 * transaction: skips events already recorded, records after success. A crash
 * between the side effect and the record replays the side effect once, so it
 * must itself be idempotent or safely rejected (e.g. a guarded state change).
 */
export async function processOnce(
  consumer: string,
  envelope: EventEnvelope,
  handler: () => Promise<void>
): Promise<InboxResult> {
  const key = inboxKey(consumer, envelope);
  if (await InboxModel.exists({ _id: key })) {
    messagesConsumed.inc({ queue: consumer, outcome: "duplicate" });
    return "duplicate";
  }
  await handler();
  try {
    await InboxModel.create({ _id: key, consumer, messageId: envelope.id, type: envelope.type, processedAt: new Date() });
  } catch (error) {
    if (!isInboxDuplicate(error, key)) throw error;
  }
  return "processed";
}

/**
 * Creates the outbox/inbox collections and indexes up front. Collections cannot
 * always be created implicitly inside a transaction, so call this at startup.
 */
export async function ensureMessagingCollections(
  models: Array<{ createCollection(): Promise<unknown>; createIndexes(): Promise<unknown> }>
): Promise<void> {
  for (const model of models) {
    await model.createCollection().catch((error: any) => {
      // 48 = NamespaceExists
      if (error?.code !== 48) throw error;
    });
    await model.createIndexes();
  }
}
