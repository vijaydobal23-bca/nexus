import "./src/instrument.ts";
import { cache, startService } from "@nexus/common";
import { shutdownTelemetry } from "@nexus/common/otel";
import app from "./src/app.ts";
import config from "./src/config/config.ts";
import { connectDb, disconnectDb } from "./src/config/db.ts";
import { startAdminMessaging, stopAdminMessaging } from "./src/messaging/admin.consumer.ts";
import { SERVICE_NAME, logger } from "./src/platform.ts";

startService({
  name: SERVICE_NAME,
  app,
  port: config.PORT,
  logger,
  startup: [() => cache.init(logger), connectDb, startAdminMessaging],
  shutdownHooks: [
    { name: "telemetry", close: shutdownTelemetry },
    { name: "redis", close: () => cache.close() },
    { name: "mongodb", close: disconnectDb },
    // Runs first: stop consuming and drain handlers while the DB is still open.
    { name: "messaging", close: stopAdminMessaging },
  ],
}).catch((error) => {
  logger.fatal({ err: error }, "Failed to start");
  process.exit(1);
});
