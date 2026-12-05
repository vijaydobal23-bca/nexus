import type { AuthUser } from "@nexus/common";
import { TransactionCompletedV1 } from "@nexus/common/events";
import {
  OutboxModel,
  OutboxRelay,
  RabbitClient,
  createEvent,
  ensureMessagingCollections,
} from "@nexus/common/messaging";
import config from "../config/config.js";
import { SERVICE_NAME, logger } from "../platform.js";
import type { ITransactionDocument } from "../types/transaction.types.js";

export const broker = config.RABBITMQ_URL
  ? new RabbitClient({ url: config.RABBITMQ_URL, service: SERVICE_NAME, logger })
  : null;

export const outboxRelay = broker ? new OutboxRelay({ client: broker, logger }) : null;

export async function startMessaging(): Promise<void> {
  // The outbox is written inside money-movement transactions, so its
  // collection must exist before the first one.
  await ensureMessagingCollections([OutboxModel]);
  if (!broker || !outboxRelay) {
    logger.warn("RABBITMQ_URL is not set: events are stored in the outbox and published once a broker is configured");
    return;
  }
  await broker.start();
  outboxRelay.start();
}

export async function stopMessaging(): Promise<void> {
  await outboxRelay?.stop();
  await broker?.close();
}

/** Builds transaction.completed v1 for a posted transaction (amount in paise). */
export function transactionCompletedEvent(transaction: ITransactionDocument, actor: AuthUser) {
  const id = String(transaction._id);
  return createEvent(
    TransactionCompletedV1,
    {
      transactionId: id,
      reference: transaction.transactionId!,
      kind: transaction.type,
      fromAccountId: transaction.fromAccount.toString(),
      toAccountId: transaction.toAccount.toString(),
      // Amounts are validated to 2 decimals on input; rounding removes float noise.
      amountMinor: Math.round(transaction.amount * 100),
      currency: "INR",
      initiatedBy: transaction.initiatedBy!.toString(),
      targetUserId: transaction.targetUser?.toString(),
    },
    { producer: SERVICE_NAME, subject: id, actor: { id: actor.id, role: actor.role } }
  );
}
