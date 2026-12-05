import { z } from "@nexus/common";

export const objectIdParam = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id"),
});

export const identifierParam = z.object({
  identifier: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9]+$/, "Invalid account identifier"),
});

export const decisionSchema = z.object({
  decision: z.string().trim().regex(/^(approve|reject)$/i, "decision must be APPROVE or REJECT"),
  reason: z.string().trim().max(500).optional(),
});

export const rejectSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

/** Shape only; the transaction service validates the deposit fully. */
export const depositSchema = z.object({
  toAccount: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9]+$/, "Invalid account identifier"),
  amount: z.union([z.number(), z.string().trim().max(20)]),
  idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9_-]{8,100}$/, "Invalid idempotencyKey"),
  cashConfirmed: z.boolean(),
  note: z.string().trim().max(200).optional(),
});

/** Employee creation is validated in full by the auth service; reject obvious junk early. */
export const employeeShape = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().max(254),
  password: z.string().min(1).max(128),
  role: z.string().trim().max(20),
});

export const listQuery = z.object({
  page: z.string().regex(/^\d{1,6}$/).optional(),
  limit: z.string().regex(/^\d{1,3}$/).optional(),
  status: z.string().max(20).optional(),
  role: z.string().max(20).optional(),
  search: z.string().max(100).optional(),
  cursor: z.string().max(64).optional(),
  event: z.string().max(100).optional(),
});
