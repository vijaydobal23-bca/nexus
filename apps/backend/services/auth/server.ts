import "./src/instrument.ts";
import { cache, startService } from "@nexus/common";
import { shutdownTelemetry } from "@nexus/common/otel";
import app from "./src/app.ts";
import { connectDb, disconnectDb } from "./src/config/db.ts";
import { SERVICE_NAME, logger } from "./src/platform.ts";

startService({
  name: SERVICE_NAME,
  app,
  port: Number(process.env.PORT) || 3001,
  logger,
  // Accept traffic only once the database is reachable.
  startup: [() => cache.init(logger), connectDb],
  shutdownHooks: [
    { name: "telemetry", close: shutdownTelemetry },
    { name: "redis", close: () => cache.close() },
    { name: "mongodb", close: disconnectDb },
  ],
}).catch((error) => {
  logger.fatal({ err: error }, "Failed to start");
  process.exit(1);
});
