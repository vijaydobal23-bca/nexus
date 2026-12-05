import "./src/instrument.ts";
import { cache, startService } from "@nexus/common";
import { shutdownTelemetry } from "@nexus/common/otel";
import app from "./src/app.ts";
import config from "./src/config/config.ts";
import { connectDb, disconnectDb } from "./src/config/db.ts";
import { startMessaging, stopMessaging } from "./src/messaging/events.ts";
import { SERVICE_NAME, logger } from "./src/platform.ts";

startService({
  name: SERVICE_NAME,
  app,
  port: config.PORT,
  logger,
  // Accept traffic only once the database is reachable and the outbox exists.
  startup: [() => cache.init(logger), connectDb, startMessaging],
  shutdownHooks: [
    { name: "telemetry", close: shutdownTelemetry },
    { name: "redis", close: () => cache.close() },
    { name: "mongodb", close: disconnectDb },
    { name: "messaging", close: stopMessaging },
  ],
}).catch((error) => {
  logger.fatal({ err: error }, "Failed to start");
  process.exit(1);
});
