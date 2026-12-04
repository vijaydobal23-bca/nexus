import crypto from "node:crypto";

export function generateReferenceId(prefix: "TXN" | "DEP"): string {
  const randomPart = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `${prefix}-${Date.now()}-${randomPart}`;
}

export function parseValidAmount(rawAmount: unknown): number | null {
  if (rawAmount === undefined || rawAmount === null || rawAmount === "") return null;
  if (typeof rawAmount === "object" || typeof rawAmount === "boolean") return null;
  const parsed = Number(rawAmount);
  if (!Number.isFinite(parsed) || parsed < 0.01) return null;
  const rounded = Math.round(parsed * 100);
  if (Math.abs(parsed * 100 - rounded) > 1e-6) return null;
  return rounded / 100;
}

export interface TransactionEmailPayload {
  to: string;
  name?: string;
  amount: number;
  fromAccount: string;
  toAccount: string;
}

export async function sendTransactionEmail(
  _payload: TransactionEmailPayload
): Promise<boolean> {
  // Email transport is not configured yet in this service.
  return false;
}
