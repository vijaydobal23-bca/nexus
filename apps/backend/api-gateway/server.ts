import "./src/instrument.ts";
import { cache, startService } from "@nexus/common";
import { shutdownTelemetry } from "@nexus/common/otel";
import app from "./src/app.ts";
import { SERVICE_NAME, logger } from "./src/platform.ts";

startService({
  name: SERVICE_NAME,
  app,
  port: Number(process.env.PORT) || 3000,
  logger,
  startup: [() => cache.init(logger)],
  shutdownHooks: [
    { name: "telemetry", close: shutdownTelemetry },
    { name: "redis", close: () => cache.close() },
  ],
}).catch((error) => {
  logger.fatal({ err: error }, "Failed to start");
  process.exit(1);
});
