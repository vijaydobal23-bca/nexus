import { z } from "@nexus/common";

/** Upper bound per transaction (₹100 crore): keeps paise arithmetic exact. */
export const MAX_AMOUNT = 1_000_000_000;

const amount = z.union([z.number(), z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Invalid amount")]).refine(
  (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0.01 && n <= MAX_AMOUNT;
  },
  { message: `Amount must be between ₹0.01 and ₹${MAX_AMOUNT.toLocaleString("en-IN")}` }
);

const idempotencyKey = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{8,100}$/, "idempotencyKey must be 8-100 letters, digits, '-' or '_'");

/** Mongo id, user id or account number. */
const accountIdentifier = z
  .string()
  .trim()
  .min(1, "Receiver account is required")
  .max(64)
  .regex(/^[A-Za-z0-9]+$/, "Invalid account identifier");

const note = z.string().trim().max(200).optional();

export const transferSchema = z.object({
  fromAccount: z
    .union([z.literal(""), z.string().regex(/^[a-f0-9]{24}$/i, "Invalid sender account ID")])
    .optional()
    .nullable(),
  toAccount: accountIdentifier,
  amount,
  idempotencyKey,
  note,
});

export const depositSchema = z.object({
  toAccount: accountIdentifier,
  amount,
  idempotencyKey,
  cashConfirmed: z.literal(true, { message: "Employee confirmation that physical cash was received is required" }),
  note,
});

export const historyQuery = z.object({
  limit: z.string().regex(/^\d{1,3}$/).optional(),
  cursor: z.string().max(64).optional(),
  direction: z.string().max(10).optional(),
});

export const transactionIdParam = z.object({
  id: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "Invalid transaction id"),
});
