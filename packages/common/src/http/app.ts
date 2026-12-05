import compression from "compression";
import express, { type Express } from "express";
import type { Logger } from "../logger.js";
import { correlationMiddleware } from "./correlation.js";
import { envelopeMiddleware } from "./envelope.js";
import { errorHandler, notFoundHandler } from "./errorHandler.js";
import { healthRouter, type HealthCheck } from "./health.js";
import { initMetrics, metricsHandler, metricsMiddleware } from "./metrics.js";
import { requestLogger } from "./requestLogger.js";
import { applySecurity } from "./security.js";

export interface ServiceAppOptions {
  service: string;
  logger: Logger;
  checks?: HealthCheck[];
  /**
   * Add the JSON response envelope. Off for the gateway, which passes upstream
   * bodies through untouched.
   */
  envelope?: boolean;
  /**
   * gzip responses above 1 KB. On for the gateway (the edge) only: compressing
   * again between services costs CPU for no bandwidth gain.
   */
  compress?: boolean;
}

/**
 * Creates an Express app with the platform middleware in a fixed order:
 * correlation id -> metrics -> request log -> envelope -> /health, /metrics.
 * Add body parsers and routes, then call finalizeServiceApp().
 */
export function createServiceApp(options: ServiceAppOptions): Express {
  initMetrics(options.service);

  const app = express();
  app.disable("x-powered-by");
  // Behind the ingress / gateway: trust one proxy hop for req.ip and req.protocol.
  app.set("trust proxy", 1);
  // Secure headers and pollution-safe query parsing for every service.
  applySecurity(app);

  if (options.compress) app.use(compression({ threshold: 1024 }));
  app.use(correlationMiddleware());
  app.use(metricsMiddleware());
  app.use(requestLogger(options.logger));
  if (options.envelope !== false) app.use(envelopeMiddleware());

  app.use(healthRouter(options.service, options.checks ?? []));
  app.get("/metrics", metricsHandler());

  return app;
}

/** Adds the 404 handler and the central error handler. Call after all routes. */
export function finalizeServiceApp(app: Express, logger: Logger): Express {
  app.use(notFoundHandler());
  app.use(errorHandler(logger));
  return app;
}
