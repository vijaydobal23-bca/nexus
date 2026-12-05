import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

/**
 * Per-request (or per-message) context. It lets the logger, outgoing HTTP
 * clients and event producers pick up the correlation id without threading it
 * through every function call.
 */
export interface RequestContext {
  correlationId: string;
  userId?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export const CORRELATION_HEADER = "x-correlation-id";

/** Accepts only short, header-safe ids; anything else is replaced by a fresh one. */
const CORRELATION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

export function normalizeCorrelationId(value: unknown): string {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (typeof candidate === "string" && CORRELATION_ID_PATTERN.test(candidate)) {
    return candidate;
  }
  return randomUUID();
}

export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function getContext(): RequestContext | undefined {
  return storage.getStore();
}

export function getCorrelationId(): string | undefined {
  return storage.getStore()?.correlationId;
}

/** Headers to forward on service-to-service calls so one request can be traced across services. */
export function correlationHeaders(): Record<string, string> {
  const correlationId = getCorrelationId();
  return correlationId ? { [CORRELATION_HEADER]: correlationId } : {};
}
