import type { NextFunction, Request, Response } from "express";
import { CORRELATION_HEADER, normalizeCorrelationId, runWithContext } from "../context.js";
import "../types.js";

/**
 * Reads the incoming correlation id (x-correlation-id, falling back to
 * x-request-id) or creates one, echoes it on the response, rewrites the request
 * header so proxies forward the normalized value, and runs the rest of the
 * request inside a context that the logger and HTTP clients read from.
 */
export function correlationMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const correlationId = normalizeCorrelationId(
      req.headers[CORRELATION_HEADER] ?? req.headers["x-request-id"]
    );
    req.correlationId = correlationId;
    req.headers[CORRELATION_HEADER] = correlationId;
    res.setHeader(CORRELATION_HEADER, correlationId);
    runWithContext({ correlationId }, next);
  };
}
