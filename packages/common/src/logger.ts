import pino, { type Logger } from "pino";
import { getContext } from "./context.js";

export type { Logger };

/** Fields whose values are removed from every log line. */
const SECRET_PATHS = [
  "password",
  "*.password",
  "newPassword",
  "*.newPassword",
  "token",
  "*.token",
  "accessToken",
  "*.accessToken",
  "refreshToken",
  "*.refreshToken",
  "idempotencyKey",
  "*.idempotencyKey",
  "authorization",
  "*.authorization",
  "cookie",
  "*.cookie",
  "set-cookie",
  "*['set-cookie']",
  "headers.authorization",
  "headers.cookie",
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers['set-cookie']",
  "secret",
  "*.secret",
];

/** Fields that identify a bank account: kept, but masked to the last 4 characters. */
const ACCOUNT_NUMBER_PATHS = [
  "assignedAccountNumber",
  "*.assignedAccountNumber",
  "accountNumber",
  "*.accountNumber",
];

const ACCOUNT_NUMBER_KEYS = new Set(["assignedAccountNumber", "accountNumber"]);

export function maskAccountNumber(value: unknown): string {
  if (value === undefined || value === null) return String(value);
  const text = String(value);
  if (text.length <= 4) return "****";
  return `${"*".repeat(Math.min(text.length - 4, 8))}${text.slice(-4)}`;
}

/** pino redact censor: masks account numbers, removes everything else. */
export function censor(value: unknown, path: string[]): unknown {
  const key = path[path.length - 1];
  if (key !== undefined && ACCOUNT_NUMBER_KEYS.has(key)) return maskAccountNumber(value);
  return "[REDACTED]";
}

export const redactPaths = [...SECRET_PATHS, ...ACCOUNT_NUMBER_PATHS];

export interface LoggerOptions {
  service: string;
  level?: string;
  /** Destination stream; defaults to stdout. Used by tests. */
  destination?: pino.DestinationStream;
}

export function createLogger({ service, level, destination }: LoggerOptions): Logger {
  return pino(
    {
      level: level ?? process.env.LOG_LEVEL ?? "info",
      base: { service },
      timestamp: pino.stdTimeFunctions.isoTime,
      messageKey: "message",
      formatters: {
        level: (label) => ({ level: label }),
      },
      redact: { paths: redactPaths, censor },
      // Every log line written while handling a request or message carries its correlation id.
      mixin() {
        const context = getContext();
        if (!context) return {};
        return context.userId
          ? { correlationId: context.correlationId, userId: context.userId }
          : { correlationId: context.correlationId };
      },
      serializers: {
        err: pino.stdSerializers.err,
        error: pino.stdSerializers.err,
      },
    },
    destination
  );
}
