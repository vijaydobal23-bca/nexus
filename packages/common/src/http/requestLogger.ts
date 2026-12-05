import type { NextFunction, Request, Response } from "express";
import type { Logger } from "../logger.js";

const QUIET_PATHS = new Set(["/health/live", "/health/ready", "/metrics", "/"]);

/**
 * Logs one line per request when it finishes. Only the path is logged, never
 * the query string or body, which can carry personal data.
 */
export function requestLogger(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction) => {
    const start = process.hrtime.bigint();
    res.on("finish", () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      const fields = {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        userId: req.user?.id,
        // Explicit, because "finish" may fire outside the request's async context.
        correlationId: req.correlationId,
      };
      if (res.statusCode >= 500) logger.error(fields, "request failed");
      else if (QUIET_PATHS.has(req.path)) logger.debug(fields, "request");
      else logger.info(fields, "request");
    });
    next();
  };
}
