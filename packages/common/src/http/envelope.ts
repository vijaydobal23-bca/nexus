import type { NextFunction, Request, Response } from "express";
import { codeForStatus } from "../errors.js";
import "../types.js";

/**
 * Response envelope (plan Phase B, step 3).
 *
 * Success: { success: true, data: <payload>, correlationId }
 * Failure: { success: false, error: { code, message, details? }, message, correlationId }
 *
 * Transition rule: existing handlers keep their legacy top-level fields, so the
 * frontends keep working. This middleware adds `success`, `correlationId` and,
 * on failures, the `error` object (the legacy top-level `message` is kept).
 * It does not copy a legacy body into `data`, which would double every payload;
 * handlers that are migrated use `sendData()` and put their payload in `data`.
 */

export interface ErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

const ENVELOPED = Symbol.for("nexus.enveloped");

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !Buffer.isBuffer(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

export function envelopeBody(
  body: unknown,
  status: number,
  correlationId: string | undefined
): unknown {
  if (!isPlainObject(body)) return body;

  const result: Record<string, unknown> = { ...body };
  const failed = status >= 400;
  result.success = typeof body.success === "boolean" ? body.success && !failed : !failed;

  if (failed && !isPlainObject(body.error)) {
    const message =
      typeof body.message === "string" && body.message ? body.message : "Request failed";
    const error: ErrorBody = {
      code: typeof body.code === "string" ? body.code : codeForStatus(status),
      message,
    };
    if (body.details !== undefined) error.details = body.details;
    result.error = error;
    if (typeof result.message !== "string") result.message = message;
  }

  if (correlationId) result.correlationId = correlationId;
  return result;
}

export function envelopeMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const originalJson = res.json.bind(res);
    res.json = ((body?: unknown) => {
      if ((res as unknown as Record<symbol, boolean>)[ENVELOPED]) return originalJson(body);
      (res as unknown as Record<symbol, boolean>)[ENVELOPED] = true;
      return originalJson(envelopeBody(body, res.statusCode, req.correlationId));
    }) as Response["json"];
    next();
  };
}

/** Sends a migrated-style success response: { success: true, data, correlationId }. */
export function sendData(res: Response, data: unknown, status = 200): Response {
  return res.status(status).json({ data });
}
