import { parse as parseQueryString } from "node:querystring";
import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import helmet from "helmet";

/**
 * Security middleware shared by every service (wired by createServiceApp and
 * bodyParsers). Defence in depth: the gateway applies the edge checks (auth,
 * rate limits, origin), and every service still protects itself in case it is
 * reached directly inside the cluster.
 */

/** Keys that could become MongoDB operators or dotted paths. */
function isDangerousKey(key: string): boolean {
  return key.startsWith("$") || key.includes(".") || key === "__proto__" || key === "constructor" || key === "prototype";
}

/**
 * Query parser that prevents HTTP parameter pollution (`?status=A&status=B`
 * becomes the last value, never an array) and drops operator-like keys.
 * Replaces `hpp`, which cannot work on Express 5 (req.query is a getter that
 * re-parses on every access, so in-place fixes are lost).
 */
export function safeQueryParser(query: string): Record<string, string> {
  const parsed = parseQueryString(query);
  const result: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(parsed)) {
    if (isDangerousKey(key) || value === undefined) continue;
    const last = Array.isArray(value) ? value[value.length - 1] : value;
    // Cap each value: no legitimate parameter is longer than this.
    result[key] = String(last ?? "").slice(0, 512);
  }
  return result;
}

/**
 * Recursively removes operator-like keys ($gt, $where, "a.b", __proto__) from
 * parsed JSON so user input can never become a MongoDB query operator or
 * pollute prototypes, whatever a controller later does with it.
 */
export function sanitizeValue<T>(value: T, depth = 0): T {
  if (depth > 20) return undefined as T;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1)) as T;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const clean: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (isDangerousKey(key)) continue;
      clean[key] = sanitizeValue(inner, depth + 1);
    }
    return clean as T;
  }
  return value;
}

export function sanitizeBody(): RequestHandler {
  return (req, _res, next) => {
    if (req.body && typeof req.body === "object") {
      req.body = sanitizeValue(req.body);
    }
    next();
  };
}

/**
 * JSON + urlencoded parsers with a size cap, followed by sanitisation.
 * Usage: app.use(...bodyParsers()).
 */
export function bodyParsers(limit = "100kb"): RequestHandler[] {
  return [
    express.json({ limit, strict: true }),
    express.urlencoded({ extended: false, limit, parameterLimit: 50 }),
    sanitizeBody(),
  ];
}

/** Secure response headers for JSON APIs (helmet) and safe query parsing. */
export function applySecurity(app: Express): void {
  app.set("query parser", safeQueryParser);
  app.use(
    helmet({
      // APIs return JSON only: forbid every kind of embedding and active content.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: "same-site" },
      // HSTS only matters over HTTPS; browsers ignore it on plain HTTP.
      strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true },
      referrerPolicy: { policy: "no-referrer" },
      frameguard: { action: "deny" },
    })
  );
}

/** Rejects requests whose body was not JSON when a body is present (415). */
export function requireJsonBody(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const hasBody =
      Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    if (!hasBody || ["GET", "HEAD", "OPTIONS", "DELETE"].includes(req.method)) return next();
    if (req.is("application/json")) return next();
    return res.status(415).json({
      success: false,
      message: "Content-Type must be application/json",
      error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Content-Type must be application/json" },
    });
  };
}

/** Password rules shared by registration and staff creation. */
export const PASSWORD_RULES =
  "Password must be 8-72 characters and contain at least one letter and one number";

export function isStrongPassword(password: unknown): password is string {
  return (
    typeof password === "string" &&
    password.length >= 8 &&
    // bcrypt only uses the first 72 bytes: longer passwords give a false sense of strength.
    Buffer.byteLength(password, "utf8") <= 72 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password)
  );
}
