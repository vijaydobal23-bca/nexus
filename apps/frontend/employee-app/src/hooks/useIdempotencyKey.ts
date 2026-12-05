import { useRef } from "react";
import { isAxiosError } from "axios";
import { generateIdempotencyKey } from "../utils/format";

/**
 * True when the server definitively answered the request, so retrying with the
 * same key would only replay that answer. Network errors, timeouts, 5xx, 408,
 * 409 (concurrency conflict, rolled back) and 429 are *not* definitive: the
 * original attempt may or may not have been applied, so a retry must reuse the
 * same key to stay safe against duplicate money movement.
 */
export function isDefinitiveFailure(error: unknown): boolean {
  if (!isAxiosError(error) || !error.response) return false;
  const { status } = error.response;
  return status >= 400 && status < 500 && status !== 408 && status !== 409 && status !== 429;
}

/**
 * One idempotency key per payment *intent*. The key is created on first use and
 * reused for every retry of the same intent (same fields), so a double-click or
 * a retry after a timeout can never create a second transaction. A new key is
 * issued when the intent fields change, after success, or after a definitive
 * failure.
 */
export function useIdempotencyKey(prefix: string, intent: readonly unknown[]) {
  const keyRef = useRef<string | null>(null);
  const intentRef = useRef<string | null>(null);

  const signature = JSON.stringify(intent);
  if (signature !== intentRef.current) {
    intentRef.current = signature;
    keyRef.current = null;
  }

  const getKey = (): string => {
    if (!keyRef.current) keyRef.current = generateIdempotencyKey(prefix);
    return keyRef.current;
  };

  /** Call after the request settles: with no argument on success, or with the error. */
  const settle = (error?: unknown): void => {
    if (error === undefined || isDefinitiveFailure(error)) keyRef.current = null;
  };

  return { getKey, settle };
}
