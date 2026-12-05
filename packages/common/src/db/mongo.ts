import dns from "node:dns";
import mongoose from "mongoose";
import type { HealthCheck } from "../http/health.js";
import type { Logger } from "../logger.js";

/**
 * DNS_SERVERS controls the resolver used for mongodb+srv lookups:
 *   - unset: legacy behaviour, public resolvers 8.8.8.8 / 8.8.4.4 (keeps local
 *     Atlas SRV resolution working on networks whose DNS rejects SRV queries)
 *   - "system": do not override; use the platform/cluster DNS (Kubernetes, Docker)
 *   - comma-separated IPs: use those resolvers
 */
export function configureDnsResolvers(setting = process.env.DNS_SERVERS): void {
  const value = (setting ?? "8.8.8.8,8.8.4.4").trim();
  if (!value || value.toLowerCase() === "system") return;
  dns.setServers(
    value
      .split(",")
      .map((server) => server.trim())
      .filter(Boolean)
  );
}

export interface ConnectMongoOptions {
  uri: string | undefined;
  /** Env var name, used in the error message when the URI is missing. */
  uriEnvName: string;
  logger: Logger;
}

export async function connectMongo({ uri, uriEnvName, logger }: ConnectMongoOptions): Promise<void> {
  if (!uri) {
    throw new Error(`Database connection failed: ${uriEnvName} is not set`);
  }

  configureDnsResolvers();

  mongoose.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));
  mongoose.connection.on("reconnected", () => logger.info("MongoDB reconnected"));
  mongoose.connection.on("error", (error) => logger.error({ err: error }, "MongoDB connection error"));

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS) || 15_000,
      maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE) || 20,
    });
  } catch (error) {
    throw new Error("Database connection failed", { cause: error });
  }
  logger.info({ database: mongoose.connection.name }, "MongoDB connected");
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
}

export function mongoHealthCheck(): HealthCheck {
  return {
    name: "mongodb",
    critical: true,
    async check() {
      const db = mongoose.connection.db;
      if (mongoose.connection.readyState !== 1 || !db) {
        throw new Error("not connected");
      }
      await db.admin().ping();
    },
  };
}

/** True for transient transaction errors that are safe to retry (write conflicts, failovers). */
export function isTransientTransactionError(error: unknown): boolean {
  const err = error as { code?: number; errorLabels?: string[]; hasErrorLabel?: (label: string) => boolean };
  if (err?.code === 112) return true;
  if (typeof err?.hasErrorLabel === "function") {
    return err.hasErrorLabel("TransientTransactionError") || err.hasErrorLabel("UnknownTransactionCommitResult");
  }
  return Array.isArray(err?.errorLabels) && err.errorLabels.includes("TransientTransactionError");
}

export function isDuplicateKeyError(error: unknown): boolean {
  return (error as { code?: number })?.code === 11000;
}
