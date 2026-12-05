import type { NextFunction, Request, RequestHandler, Response } from "express";
import client from "@prometheus-io/client";

/**
 * One Prometheus registry per process. Every metric carries a `service` label
 * so dashboards can aggregate across services.
 */
export const registry = new client.Registry();

let defaultsCollected = false;

export function initMetrics(service: string): void {
  registry.setDefaultLabels({ service });
  if (!defaultsCollected) {
    client.collectDefaultMetrics({ register: registry });
    defaultsCollected = true;
  }
}

export const httpRequestDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "HTTP request latency in seconds",
  labelNames: ["method", "route", "status_code"] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

export const httpRequestErrors = new client.Counter({
  name: "http_request_errors_total",
  help: "HTTP responses with status >= 400",
  labelNames: ["method", "route", "status_code", "class"] as const,
  registers: [registry],
});

export const messagesPublished = new client.Counter({
  name: "messaging_published_total",
  help: "Messages published to RabbitMQ (confirmed by the broker)",
  labelNames: ["exchange", "routing_key", "outcome"] as const,
  registers: [registry],
});

export const messagesConsumed = new client.Counter({
  name: "messaging_consumed_total",
  help: "Messages handled by a consumer, by outcome (ack, retry, dead_letter, duplicate)",
  labelNames: ["queue", "outcome"] as const,
  registers: [registry],
});

export const messageHandlingDuration = new client.Histogram({
  name: "messaging_handler_duration_seconds",
  help: "Time spent in a message handler",
  labelNames: ["queue"] as const,
  buckets: [0.005, 0.01, 0.05, 0.1, 0.5, 1, 5, 15, 30],
  registers: [registry],
});

export const outboxPending = new client.Gauge({
  name: "outbox_pending_events",
  help: "Outbox events not yet published",
  registers: [registry],
});

export const outboxOldestPendingAge = new client.Gauge({
  name: "outbox_oldest_pending_age_seconds",
  help: "Age of the oldest unpublished outbox event (0 when empty)",
  registers: [registry],
});

/**
 * Route label: the matched Express route pattern (e.g. /api/account/:id), never
 * the raw URL, so ids do not explode label cardinality.
 */
function routeLabel(req: Request): string {
  const routePath = req.route?.path;
  if (typeof routePath === "string") return `${req.baseUrl}${routePath}` || "/";
  return "unmatched";
}

export function metricsMiddleware(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const end = httpRequestDuration.startTimer();
    res.on("finish", () => {
      const labels = {
        method: req.method,
        route: routeLabel(req),
        status_code: String(res.statusCode),
      };
      end(labels);
      if (res.statusCode >= 400) {
        httpRequestErrors.inc({ ...labels, class: res.statusCode >= 500 ? "5xx" : "4xx" });
      }
    });
    next();
  };
}

export function metricsHandler(): RequestHandler {
  return async (_req, res) => {
    res.setHeader("Content-Type", registry.contentType);
    res.send(await registry.metrics());
  };
}
