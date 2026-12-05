# Scalability assessment

## What can be claimed

The manifests are designed to scale stateless HTTP pods horizontally. They do not provide evidence that the system supports 10,000 concurrent users or any specific requests-per-second/transactions-per-second rate. No load-test result was found.

## Kubernetes scaling configuration

| Workload | Base replicas | HPA min/max | CPU target | Memory target |
|---|---:|---:|---:|---:|
| API gateway | 2 | 2/6 | 70% | 80% |
| Auth | 2 | 2/6 | 70% | 80% |
| Account | 2 | 2/6 | 70% | 80% |
| Transaction | 2 | 2/6 | 70% | 80% |
| Admin | 2 | 2/5 | 70% | 80% |
| Customer app | 2 | 2/5 | 70% | 80% |
| Employee app | 2 | 2/5 | 70% | 80% |

The AWS overlay intentionally patches all Deployments to one replica and all HPAs to min 1/max 2 for a low-cost cluster. That overlay is not a high-availability capacity profile.

## Registered versus active versus concurrent users

- **Registered users:** database row count; no configured upper bound in code.
- **Active users:** users with active credentials/accounts; depends on business data and auth status.
- **Concurrent users:** simultaneous in-flight browser/API sessions; not measured.
- **Requests per second:** gateway/ingress and service throughput; not measured.
- **Transactions per second:** bounded by MongoDB transaction/write-conflict behavior, connection pools, ledger indexes, and transaction-service pods; not measured.

## Strengths for 10,000 registered users

The stateless gateway/services, per-service HPAs, bounded pagination, indexes, optional shared Redis rate limiting, and cursor-based history are compatible with a 10,000-registered-user product. Ten thousand registered users alone is not a demanding capacity assertion.

## Bottlenecks and single points of failure

- MongoDB deployment topology and pool limits are external; four service databases/URIs need appropriate Atlas capacity and indexes.
- Transaction-service owns the critical posting path and is the concurrency hotspot.
- Redis is one pod with no persistence/replication in base Kubernetes; rate limiting fails open during loss.
- RabbitMQ is one pod with no persistent volume in the manifest; events buffer in Mongo but live consumers are unavailable.
- The AWS overlay runs one application replica on one node and is not resilient to node loss.
- Ingress has configured limits and the gateway has a shared per-IP budget, but no measured capacity.

## Scaling approach

1. Load-test gateway, auth, account reads, transaction posting, and admin workflows separately.
2. Scale gateway and read-heavy services horizontally while watching Mongo connection totals.
3. Scale transaction-service conservatively; preserve idempotency and verify write conflicts under parallel transfers from one sender.
4. Move Redis to managed HA and RabbitMQ to a durable multi-node topology before relying on them for shared coordination.
5. Use MongoDB replica-set/sharding strategy appropriate to the workload and verify transaction limitations before sharding the posting path.
6. Add custom HPA metrics for request latency, queue age, and transaction conflict rate; CPU/memory alone can react too late.

## Proposed k6/Artillery plan

Scenarios: login/refresh, account list, account request, history, transfer with unique idempotency keys, duplicate transfer retry, concurrent same-sender transfers, deposit, audit list, and Redis/RabbitMQ outage. Start at 10/25/50/100/250 RPS per scenario, ramp gradually, and define success as agreed p95/p99 and error/conflict budgets. Record registered/active/concurrent virtual users separately. A test result must include commit, environment, seed size, duration, rate, p95/p99, errors, CPU/memory, DB connections, cache hit ratio, and queue age.

Conclusion: **no evidence supports 10,000 concurrent users today**. The architecture is a reasonable starting point for a load-tested 10,000-registered-user target, not proof of concurrent-user capacity.
