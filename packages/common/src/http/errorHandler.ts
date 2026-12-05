import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { AppError, codeForStatus } from "../errors.js";
import type { Logger } from "../logger.js";
import type { ErrorBody } from "./envelope.js";

export function zodIssues(error: ZodError) {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
    code: issue.code,
  }));
}

interface Normalized {
  status: number;
  body: ErrorBody;
  /** Unexpected errors are logged with their stack; expected ones are not. */
  unexpected: boolean;
}

/** Maps any thrown value to a status and a client-safe error body. */
export function normalizeError(err: unknown): Normalized {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: {
        code: err.code,
        message: err.expose ? err.message : "Internal server error",
        ...(err.details !== undefined && err.expose ? { details: err.details } : {}),
      },
      unexpected: err.status >= 500,
    };
  }

  if (err instanceof ZodError) {
    return {
      status: 400,
      body: { code: "VALIDATION_ERROR", message: "Request validation failed", details: zodIssues(err) },
      unexpected: false,
    };
  }

  const anyErr = err as { type?: string; status?: number; name?: string; message?: string; path?: string };

  // body-parser errors (malformed JSON, oversized body, bad encoding).
  if (anyErr?.type === "entity.parse.failed") {
    return { status: 400, body: { code: "MALFORMED_JSON", message: "Malformed JSON body" }, unexpected: false };
  }
  if (anyErr?.type === "entity.too.large") {
    return { status: 413, body: { code: "PAYLOAD_TOO_LARGE", message: "Request body too large" }, unexpected: false };
  }
  if (typeof anyErr?.status === "number" && anyErr.status >= 400 && anyErr.status < 500) {
    return {
      status: anyErr.status,
      body: { code: codeForStatus(anyErr.status), message: anyErr.message || "Bad request" },
      unexpected: false,
    };
  }

  // Mongoose errors that are caused by client input.
  if (anyErr?.name === "CastError") {
    return {
      status: 400,
      body: { code: "BAD_REQUEST", message: `Invalid value for ${anyErr.path ?? "field"}` },
      unexpected: false,
    };
  }
  if (anyErr?.name === "ValidationError" && anyErr.message) {
    return { status: 400, body: { code: "VALIDATION_ERROR", message: anyErr.message }, unexpected: false };
  }

  return { status: 500, body: { code: "INTERNAL_ERROR", message: "Internal server error" }, unexpected: true };
}

/** Terminal handler for unmatched routes. */
export function notFoundHandler(): RequestHandler {
  return (req, res) => {
    res.status(404).json({
      message: `Route not found: ${req.method} ${req.path}`,
      error: { code: "NOT_FOUND", message: `Route not found: ${req.method} ${req.path}` },
    });
  };
}

/**
 * Central error handler. Never leaks stack traces or internal messages to the
 * client; logs unexpected errors with their stack.
 */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      logger.error({ err, path: req.path }, "Error after response headers were sent");
      return next(err);
    }

    const { status, body, unexpected } = normalizeError(err);
    if (unexpected) {
      logger.error({ err, method: req.method, path: req.path }, "Unhandled request error");
    } else {
      logger.debug({ code: body.code, status, path: req.path }, "Request rejected");
    }

    res.status(status).json({ message: body.message, error: body });
  };
}
