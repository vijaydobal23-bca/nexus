# Failure handling and reliability

| Failure | Implemented response | Remaining risk |
|---|---|---|
| Service process crash | Kubernetes restarts pod; readiness/liveness probes exist | No evidence of rollout/restart drills |
| Mongo startup failure | Startup fails before listening; readiness is critical | Per-service data availability remains external |
| Mongo disconnect | Mongoose logs disconnected/reconnected; readiness fails | Controllers do not provide a universal retry policy |
| Redis outage | Cache and rate limiter fail open; DB loader continues | Rate limiting disappears; DB load rises |
| RabbitMQ outage | Client reconnects; outbox remains pending; service can remain ready | Queue processing and audit lag until recovery |
| Gateway upstream timeout | 504 after configured timeout | No circuit breaker/bulkhead |
| Gateway upstream unavailable | 502 | No retry or fallback |
| Admin upstream unavailable | 503 from Axios error path | No distributed rollback |
| Transfer failure | Mongo session abort, failed record attempt, 409/500 | Automatic transient retry absent |
| Duplicate transfer | Unique idempotency key and existing-status response | Key ownership and retention policy should be formalized |
| Event handler transient error | Retry TTL queue up to five attempts | Backoff is fixed 10 seconds at broker level |
| Event poison/permanent error | Non-retryable or exhausted message to DLQ | No automatic DLQ remediation |
| Consumer crash/duplicate | Broker redelivery; inbox deduplication | Task `processOnce` has a side-effect/recording crash window |
| SIGTERM | readiness 503, optional delay, drain, reverse shutdown hooks | Must fit pod termination grace period |

## Graceful shutdown

The common lifecycle sets shutdown readiness false, waits `SHUTDOWN_DELAY_MS`, stops accepting new HTTP work, drains connections for up to `SHUTDOWN_TIMEOUT_MS` (20 seconds default), then closes telemetry, Redis, RabbitMQ, and MongoDB hooks in reverse order. RabbitMQ consumers drain up to 10 seconds. Kubernetes ConfigMap uses a 5-second delay and a 30-second termination period, leaving a narrow but intended budget.

## Reliability recommendations

Add circuit breakers and bounded budgets around admin HTTP calls, transaction retry policy based on Mongo transient labels, HA Redis/RabbitMQ, backup/restore drills, disruption budgets, topology spread/anti-affinity, and failure-injection tests. Keep any retry idempotent and do not retry a money mutation without the idempotency key.
