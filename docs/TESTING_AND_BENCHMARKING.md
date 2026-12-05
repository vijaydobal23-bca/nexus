# Testing and benchmarking

## Existing tests

The tracked automated tests are concentrated in `packages/common/test`:

- unit coverage for envelopes, cache/pagination, HTTP pipeline, JWT, logger, and security helpers;
- one messaging integration test suite.

Backend service package `test` scripts are placeholders and do not run service controller tests. Frontend package scripts provide build/dev/preview but no test script. No load-test script or benchmark result was found.

## Existing test evidence

The shared tests exercise JWT algorithm/claim rejection, role/permission guards, password policy, query pollution, body sanitization, secure headers, error envelope behavior, health readiness/liveness, route-label metrics, logger redaction, and messaging behavior. They do not prove end-to-end auth/account/transaction behavior against real MongoDB/RabbitMQ/Redis.

## Recommended test matrix

| Layer | Tests |
|---|---|
| Auth | Register/login/refresh rotation/logout, disabled user, lockout, wrong-secret/expired/algorithm-confusion tokens |
| Account | Duplicate type request, concurrent approval, account-number collision, stale decision, owner/staff access |
| Transactions | Insufficient balance, self-transfer, receiver state, duplicate key, same-sender concurrency, rollback, history visibility, deposit vault |
| Messaging | Outbox atomicity, broker outage/reconnect, retry/DLQ, inbox duplicate, audit transaction, task redelivery |
| API contract | Gateway routes, response envelopes, status codes, body caps, correlation propagation |
| Security | NoSQL injection, CSRF/origin, rate limits, cookie flags, secret redaction, network policies |
| Deployment | Kustomize render, probes, rolling restart, HPA, pod hardening, TLS/cookie secure behavior |

## Benchmark design

Seed realistic users/accounts/ledger history. Measure response p50/p95/p99, RPS, error rate, transaction conflicts, DB operation latency, connection pool usage, cache hit ratio, RabbitMQ publish/handler latency, outbox age, CPU, memory, and event-loop lag. Test cold/warm caches, one/many gateway replicas, and Redis/RabbitMQ failure.

## k6 outline

Use separate scenarios for public auth, customer reads, transfers, duplicate retries, concurrent same-sender transfers, staff deposits, and admin lists. Generate a stable unique idempotency key per business intent and intentionally replay it. Ramp virtual users rather than jumping directly to 10,000. Store JSON/Prometheus summaries with commit and environment metadata.

## Acceptance evidence

A capacity claim should include a reproducible command, dataset size, environment topology, test duration, achieved rate, latency percentiles, error/conflict rate, and resource/queue/cache evidence. Current repository evidence is insufficient for a 10,000-concurrent-user claim.
