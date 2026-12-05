import type { Server } from "node:http";
import type { Express } from "express";
import { healthState } from "./http/health.js";
import type { Logger } from "./logger.js";

export interface ShutdownHook {
  name: string;
  close: () => Promise<void> | void;
}

export interface StartServiceOptions {
  name: string;
  app: Express;
  port: number;
  logger: Logger;
  /** Run in order before the HTTP server starts listening (connect DB, broker...). */
  startup?: Array<() => Promise<void> | void>;
  /** Run in reverse registration order after the HTTP server has drained. */
  shutdownHooks?: ShutdownHook[];
}

function envMs(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * Starts an HTTP service and wires graceful shutdown:
 *
 * SIGTERM/SIGINT -> readiness turns 503 -> wait SHUTDOWN_DELAY_MS so load
 * balancers stop sending traffic -> stop accepting connections and wait for
 * in-flight requests (forced after SHUTDOWN_TIMEOUT_MS) -> run shutdown hooks
 * (stop consumers and relays, close broker and DB) -> exit.
 */
export async function startService(options: StartServiceOptions): Promise<Server> {
  const { name, app, port, logger } = options;
  const hooks = options.shutdownHooks ?? [];

  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled promise rejection");
  });
  process.on("uncaughtException", (error) => {
    logger.fatal({ err: error }, "Uncaught exception, exiting");
    process.exit(1);
  });

  for (const step of options.startup ?? []) {
    await step();
  }

  const server = await new Promise<Server>((resolve, reject) => {
    const listening = app.listen(port, (error?: Error) => {
      if (error) return reject(error);
      resolve(listening);
    });
  });
  // Keep idle connections open longer than typical load balancer idle timeouts.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  logger.info({ port }, `${name} listening`);

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    healthState.shuttingDown = true;
    logger.info({ signal }, "Shutdown started");

    const delayMs = envMs("SHUTDOWN_DELAY_MS", 0);
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));

    const timeoutMs = envMs("SHUTDOWN_TIMEOUT_MS", 20_000);
    await new Promise<void>((resolve) => {
      const force = setTimeout(() => {
        logger.warn({ timeoutMs }, "Forcing open connections closed");
        server.closeAllConnections();
        resolve();
      }, timeoutMs);
      force.unref();
      server.close(() => {
        clearTimeout(force);
        resolve();
      });
      server.closeIdleConnections();
    });

    for (const hook of [...hooks].reverse()) {
      try {
        await hook.close();
        logger.info({ hook: hook.name }, "Closed");
      } catch (error) {
        logger.error({ err: error, hook: hook.name }, "Shutdown hook failed");
      }
    }

    logger.info("Shutdown complete");
    process.exit(0);
  };

  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  return server;
}
