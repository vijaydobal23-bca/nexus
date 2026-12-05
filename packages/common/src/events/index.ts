import { z } from "zod";
import { defineEvent } from "../messaging/envelope.js";

/**
 * Event contracts: the single definition of every event's data, shared by
 * producers and consumers. Rules:
 *  - Additive, optional fields may be added to an existing version.
 *  - Removing/renaming a field or changing its meaning requires a new version;
 *    producers publish both versions until every consumer has moved.
 * Documented in docs/RABBITMQ_EVENTS.md.
 */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "must be an ObjectId");
/** Integer paise. Phase C moves every amount to minor units (plan D3). */
const amountMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const syncMode = z.enum(["sync", "async"]);

// ---------------------------------------------------------------- transaction

export const TransactionCompletedV1 = defineEvent(
  "transaction.completed",
  1,
  z.object({
    transactionId: objectId,
    reference: z.string().min(1),
    kind: z.enum(["TRANSFER", "DEPOSIT"]),
    fromAccountId: objectId,
    toAccountId: objectId,
    amountMinor,
    currency: z.literal("INR"),
    initiatedBy: objectId,
    targetUserId: objectId.optional(),
  })
);

// ---------------------------------------------------------------- admin (audit trail)

export const AdminEmployeeCreatedV1 = defineEvent(
  "admin.employee.created",
  1,
  z.object({
    employeeId: z.string().min(1).optional(),
    role: z.string().min(1).optional(),
    mode: syncMode,
  })
);

/** Name kept for continuity of the audit trail; the employee is soft-disabled, not deleted. */
export const AdminEmployeeDeletedV1 = defineEvent(
  "admin.employee.deleted",
  1,
  z.object({ employeeId: z.string().min(1), mode: syncMode })
);

export const AdminSystemAccountInitializedV1 = defineEvent(
  "admin.system_account.initialized",
  1,
  z.object({ accountId: z.string().min(1).optional(), mode: syncMode })
);

export const AdminAccountApprovedV1 = defineEvent(
  "admin.account.approved",
  1,
  z.object({
    accountId: z.string().min(1),
    status: z.string().optional(),
    mode: syncMode,
  })
);

export const AdminAccountRejectedV1 = defineEvent(
  "admin.account.rejected",
  1,
  z.object({
    accountId: z.string().min(1),
    status: z.string().optional(),
    reason: z.string().max(500).optional(),
    mode: syncMode,
  })
);

export const EmployeeDepositCompletedV1 = defineEvent(
  "employee.deposit.completed",
  1,
  z.object({
    transactionReference: z.string().optional(),
    toAccountId: z.string().optional(),
    amount: z.number().positive(),
    mode: syncMode,
  })
);

// ---------------------------------------------------------------- admin tasks (commands)

/** Queued account decisions, executed by the admin task consumer. Carry ids only, never credentials. */
export const AdminTaskApproveAccountV1 = defineEvent(
  "admin.task.approve_account",
  1,
  z.object({ accountId: objectId })
);

export const AdminTaskRejectAccountV1 = defineEvent(
  "admin.task.reject_account",
  1,
  z.object({ accountId: objectId, reason: z.string().trim().max(500).optional() })
);
