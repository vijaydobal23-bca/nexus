# Monitoring and logging

## Logs

Pino emits structured JSON with service, ISO timestamp, level, message, and request/message context. Request logs include method, path without query string, status, duration, user ID, and correlation ID. Secrets, tokens, cookies, authorization headers, passwords, and idempotency keys are redacted; account numbers are masked to their final four characters.

## Health endpoints

- `GET /health/live` is a process liveness check and remains 200 during dependency outages.
- `GET /health/ready` runs dependency checks with a two-second check timeout and returns 503 for critical failures or shutdown. MongoDB is critical; Redis/RabbitMQ are non-critical where configured.
- `/metrics` exposes Prometheus text metrics.

## Metrics

| Metric | Meaning |
|---|---|
| `http_request_duration_seconds` | HTTP latency by method, route pattern, status |
| `http_request_errors_total` | 4xx/5xx response counts |
| `messaging_published_total` | RabbitMQ publish outcomes |
| `messaging_consumed_total` | ack/retry/dead_letter/duplicate/dropped outcomes |
| `messaging_handler_duration_seconds` | Consumer handler duration |
| `outbox_pending_events` | Number of unpublished outbox rows |
| `outbox_oldest_pending_age_seconds` | Age of oldest pending event |
| `cache_operations_total` | Cache hit/miss/error/bypass by cache |
| Node default metrics | Process CPU/memory/event-loop-related defaults from Prometheus client |

Route labels use Express route patterns rather than raw IDs to avoid cardinality explosions. OpenTelemetry is optional and activates when an OTLP endpoint is configured; it instruments HTTP, Express, MongoDB, and amqplib.

## Recommended alerting

- Readiness failures and repeated liveness restarts.
- HTTP p95/p99 and 5xx rate by service/route.
- Transfer conflict/failed rate and duplicate-key rate.
- Outbox oldest age and pending count.
- RabbitMQ DLQ depth, retry rate, and consumer handler p95.
- Redis error/bypass rate and gateway 429 rate.
- Mongo pool saturation, transaction aborts, replication lag, and storage.
- CPU/memory limit throttling and event-loop lag.

## Evidence limitation

The repository contains metric instrumentation, not monitoring dashboards, alert rules, SLOs, or recorded measurements. Those must be supplied by the deployment environment.
