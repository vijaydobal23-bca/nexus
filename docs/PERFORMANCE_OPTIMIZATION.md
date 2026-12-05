# Performance and optimization

No runtime benchmark artifacts were found. The table below describes implementation evidence and proposed measurement targets; targets are not achieved values.

| Area | Current implementation | Bottleneck/risk | Proposed improvement | Benefit | Benchmark |
|---|---|---|---|---|---|
| MongoDB pools | `maxPoolSize` defaults to 20 per process | Pool saturation under high concurrency; total connections multiply by pod count | Size pools against MongoDB limits and pod/HPA maxima | Lower queueing and fewer connection errors | k6 load plus MongoDB connection/latency metrics |
| Transaction reads | Ledger aggregation with covering index; fresh inside posting session | Ledger aggregation grows with account history | Benchmark aggregation plans; archive/partition policy if needed | Stable balance latency | `explain("executionStats")`, p95/p99 balance latency |
| Transaction history | Cursor pagination and two account indexes | `$or`/populate cost across large histories | Validate explain plans and projection size; materialized read model only if evidence demands | Lower deep-page latency | history p50/p95 by page depth |
| Redis reads | Read-through cache, in-process miss coalescing, version invalidation | Cache outage increases Mongo reads; single Redis pod | Managed HA Redis and alert on hit ratio | More stable DB load | `cache_operations_total` hit/miss and Mongo query rate |
| Gateway | Proxy timeout/body limit/compression | Gateway CPU and connection count are shared edge bottlenecks | Scale gateway, tune keep-alive, measure compression cost | Higher edge throughput | k6 through ingress and direct service comparison |
| RabbitMQ | Publisher confirms, outbox poll batch 100, prefetch | One broker/consumer deployment; audit queue fan-in | Scale consumers and broker, tune prefetch after measurement | Higher event throughput | publish/consume counters and handler p95 |
| Admin lists | Bounded offset pages with totals | Deep offset pages become slower | Cursor lists if totals are not needed | Predictable deep-page cost | explain and page-depth latency |
| Frontend bundles | Vite manual chunks for React/query/icons; hashed assets | Build/runtime bundle size not measured | Record bundle budget and Web Vitals | Faster first load | Lighthouse/Playwright + bundle analyzer |
| Node event loop | Async HTTP/Mongo/Redis/RabbitMQ code | bcrypt and compression consume CPU; no event-loop metric | Add event-loop lag and CPU dashboards; tune workers only with evidence | Detect saturation | `monitorEventLoopDelay`, Prometheus, p95 latency |
| Serialization | JSON responses and optional gateway gzip | Large account/audit payloads | Keep bounded pagination/projections; avoid compressing internal hops | Lower bandwidth/CPU | response size and CPU comparison |

## Current optimizations already present

- Mongo query indexes for list/history/balance access patterns.
- Cursor pagination for transaction and audit history.
- Redis cache-aside with namespace version invalidation.
- Outbox batch relay and atomic leases across replicas.
- RabbitMQ prefetch and persistent publisher confirms.
- Gateway-only response compression to avoid internal double compression.
- Bounded request bodies and query values.
- Frontends use query caching, invalidation, and manual code chunks.

## Benchmark protocol

Use an environment matching deployment topology, a replica-set MongoDB, RabbitMQ, Redis, and representative seeded accounts/history. Run warm-up then steady-state tests, record p50/p95/p99, error rate, DB operations, cache hit ratio, queue age, CPU, memory, and event-loop lag. Repeat at several rates and with Redis/RabbitMQ failure injection. Do not infer capacity from a single local run.
