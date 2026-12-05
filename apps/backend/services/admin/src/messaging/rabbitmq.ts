import type { Request } from "express";
import {
  OutboxRelay,
  RabbitClient,
  createEvent,
  enqueueEvents,
  type EventContract,
  type EventDataOf,
} from "@nexus/common/messaging";
import config from "../config/config.js";
import { SERVICE_NAME, logger } from "../platform.js";

/** Consumer queues (each with <queue>.retry and <queue>.dlq). */
export const ADMIN_AUDIT_QUEUE = "nexus.admin.audit";
export const ADMIN_TASKS_QUEUE = "nexus.admin.tasks";

/**
 * Pre-envelope queues used by earlier versions. They are drained (and the
 * audit queue's catch-all binding removed) by the consumers at startup, and can
 * be deleted once empty: see docs/RABBITMQ_EVENTS.md.
 */
export const LEGACY_AUDIT_QUEUE = "admin.audit";
export const LEGACY_TASKS_QUEUE = "admin.tasks";

export const broker = new RabbitClient({ url: config.RABBITMQ_URL, service: SERVICE_NAME, logger });
export const outboxRelay = new OutboxRelay({ client: broker, logger });

/**
 * Stores an event in the outbox; the relay publishes it. Admin actions have
 * no local state change to share a transaction with, but the outbox still
 * means an event is never lost when the broker is briefly unavailable.
 * Returns false (and logs) if the event could not be stored.
 */
export async function recordEvent<C extends EventContract>(
  contract: C,
  data: EventDataOf<C>,
  actor: { id: string; role: string } | undefined,
  subject?: string
): Promise<boolean> {
  try {
    await enqueueEvents([createEvent(contract, data, { producer: SERVICE_NAME, actor, subject })]);
    outboxRelay.kick();
    return true;
  } catch (error) {
    logger.error({ err: error, type: contract.type }, "Failed to record event");
    return false;
  }
}

/** Records an event caused by the authenticated user of this request. */
export function recordRequestEvent<C extends EventContract>(
  req: Request,
  contract: C,
  data: EventDataOf<C>,
  subject?: string
): Promise<boolean> {
  return recordEvent(contract, data, req.user ? { id: req.user.id, role: req.user.role } : undefined, subject);
}
