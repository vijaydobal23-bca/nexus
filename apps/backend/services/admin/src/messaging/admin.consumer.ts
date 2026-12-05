import { isAxiosError } from "axios";
import jwt from "jsonwebtoken";
import {
  AdminAccountApprovedV1,
  AdminAccountRejectedV1,
  AdminTaskApproveAccountV1,
  AdminTaskRejectAccountV1,
} from "@nexus/common/events";
import {
  InboxModel,
  NonRetryableError,
  OutboxModel,
  decodeEvent,
  ensureMessagingCollections,
  processOnce,
  processOnceTransactional,
  validateIfKnown,
  type EventEnvelope,
} from "@nexus/common/messaging";
import { accountClient, forwardAuthHeaders } from "../clients/services.client.js";
import config from "../config/config.js";
import auditLogModel from "../model/auditLog.model.js";
import { logger } from "../platform.js";
import { AdminTaskMessage, LegacyAdminEventMessage, UserRole } from "../types/admin.types.js";
import {
  ADMIN_AUDIT_QUEUE,
  ADMIN_TASKS_QUEUE,
  LEGACY_AUDIT_QUEUE,
  LEGACY_TASKS_QUEUE,
  broker,
  outboxRelay,
  recordEvent,
} from "./rabbitmq.js";

const TASK_TOKEN_TTL_SECONDS = 60;

type Actor = { id: string; role: string };
type Decision = "APPROVE" | "REJECT";

/**
 * Issues a short-lived token for the actor who enqueued the task. The actor's
 * role was verified when the task was accepted; only admin tasks are queued.
 * Interim measure while all services share one HS256 secret; replaced by
 * service credentials when JWT signing moves to RS256 (plan D7).
 */
function mintTaskToken(actor: Actor): string {
  return jwt.sign({ id: actor.id, role: actor.role }, config.ACCESS_TOKEN_SECRET_KEY, {
    expiresIn: TASK_TOKEN_TTL_SECONDS,
  });
}

/**
 * Executes a queued approve/reject decision against the account service.
 * - 4xx: retrying cannot help -> NonRetryableError (dead-lettered), except
 *   "already <the requested state>", which means an earlier delivery already
 *   applied this decision.
 * - 5xx / network errors: thrown as-is, so the message is retried.
 */
async function executeDecision(decision: Decision, accountId: string, reason: string | undefined, actor: Actor | undefined) {
  if (!actor || actor.role !== UserRole.MANAGER) {
    throw new NonRetryableError("Refusing admin task from a non-admin actor");
  }

  const headers = forwardAuthHeaders(mintTaskToken(actor));
  const path = `/api/account/admin/requests/${encodeURIComponent(accountId)}/${decision === "APPROVE" ? "approve" : "reject"}`;

  let response;
  try {
    response = await accountClient.patch(path, decision === "REJECT" ? { reason } : {}, { headers });
  } catch (error) {
    if (isAxiosError(error) && error.response) {
      const status = error.response.status;
      const message = String(error.response.data?.message ?? "");
      const target = decision === "APPROVE" ? "ACTIVE" : "REJECTED";
      if (status === 400 && message.includes(`already ${target}`)) {
        logger.info({ accountId, decision }, "Decision already applied; treating as done");
        return;
      }
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        throw new NonRetryableError(`Account service rejected ${decision}: ${status} ${message}`.trim());
      }
    }
    throw error;
  }

  const account = response.data?.account;
  if (decision === "APPROVE") {
    await recordEvent(AdminAccountApprovedV1, { accountId, status: account?.status, mode: "async" }, actor, accountId);
  } else {
    await recordEvent(
      AdminAccountRejectedV1,
      { accountId, status: account?.status, reason: account?.rejectionReason, mode: "async" },
      actor,
      accountId
    );
  }
}

// ------------------------------------------------------------------ handlers

/** Every event on the bus becomes one audit-log row, exactly once. */
async function handleAuditEvent(envelope: EventEnvelope): Promise<void> {
  // Known event types are validated against their contract; unknown ones are still audited.
  validateIfKnown(envelope);

  await processOnceTransactional(ADMIN_AUDIT_QUEUE, envelope, async (session) => {
    const data = envelope.data;
    await auditLogModel.create(
      [
        {
          event: envelope.type,
          eventId: envelope.id,
          eventVersion: envelope.version,
          producer: envelope.producer,
          correlationId: envelope.correlationId,
          occurredAt: new Date(envelope.occurredAt),
          actorId: envelope.actor?.id ?? "system",
          actorRole: envelope.actor?.role ?? "system",
          targetId: envelope.subject,
          payload: data && typeof data === "object" && !Array.isArray(data) ? data : { value: data },
          source: "rabbitmq",
        },
      ],
      { session }
    );
  });
}

async function handleTask(envelope: EventEnvelope): Promise<void> {
  if (envelope.type === AdminTaskApproveAccountV1.type) {
    const { data } = decodeEvent(AdminTaskApproveAccountV1, envelope);
    await processOnce(ADMIN_TASKS_QUEUE, envelope, () =>
      executeDecision("APPROVE", data.accountId, undefined, envelope.actor)
    );
    return;
  }
  if (envelope.type === AdminTaskRejectAccountV1.type) {
    const { data } = decodeEvent(AdminTaskRejectAccountV1, envelope);
    await processOnce(ADMIN_TASKS_QUEUE, envelope, () =>
      executeDecision("REJECT", data.accountId, data.reason, envelope.actor)
    );
    return;
  }
  throw new NonRetryableError(`Unsupported admin task: ${envelope.type} v${envelope.version}`);
}

async function handleLegacyAuditMessage(body: unknown): Promise<void> {
  const message = body as Partial<LegacyAdminEventMessage>;
  if (!message || typeof message.event !== "string") throw new Error("Not a legacy audit message");
  await auditLogModel.create({
    event: message.event,
    actorId: String(message.actorId ?? "system"),
    actorRole: String(message.actorRole ?? "system"),
    targetId: message.targetId,
    payload: message.payload ?? {},
    source: "rabbitmq",
  });
}

async function handleLegacyTask(body: unknown): Promise<void> {
  const task = body as Partial<AdminTaskMessage> & { taskType?: string };
  const actor = task.actorId && task.actorRole ? { id: String(task.actorId), role: String(task.actorRole) } : undefined;
  const accountId = String(task.payload?.accountId ?? "");

  if (task.taskType === "APPROVE_ACCOUNT") return executeDecision("APPROVE", accountId, undefined, actor);
  if (task.taskType === "REJECT_ACCOUNT") {
    const reason = typeof task.payload?.reason === "string" ? task.payload.reason : undefined;
    return executeDecision("REJECT", accountId, reason, actor);
  }
  // Includes CREATE_EMPLOYEE messages from older versions, which carried a
  // plaintext password and a bearer token. Dropped without logging the payload.
  throw new Error(`Discarding unsupported legacy admin task: ${String(task.taskType)}`);
}

// ------------------------------------------------------------------ lifecycle

export async function startAdminMessaging(): Promise<void> {
  // Outbox, inbox and audit writes happen in transactions; create collections first.
  await ensureMessagingCollections([OutboxModel, InboxModel, auditLogModel]);

  await broker.subscribe({
    queue: ADMIN_AUDIT_QUEUE,
    bindings: ["#"],
    handler: handleAuditEvent,
    maxAttempts: 5,
    retryDelayMs: 10_000,
  });
  await broker.subscribe({
    queue: ADMIN_TASKS_QUEUE,
    bindings: ["admin.task.#"],
    handler: handleTask,
    prefetch: 5,
    maxAttempts: 5,
    retryDelayMs: 10_000,
  });
  await broker.consumeLegacy({ queue: LEGACY_AUDIT_QUEUE, unbind: ["#"], handler: handleLegacyAuditMessage });
  await broker.consumeLegacy({ queue: LEGACY_TASKS_QUEUE, handler: handleLegacyTask });

  // Connects in the background; the service starts even if the broker is down.
  await broker.start();
  outboxRelay.start();
}

export async function stopAdminMessaging(): Promise<void> {
  await outboxRelay.stop();
  await broker.close();
}
