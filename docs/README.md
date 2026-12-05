# Nexus Bank documentation

This documentation describes the repository as implemented on 2026-12-05. It is an evidence-based code and deployment review; it does not imply that an unimplemented banking capability exists.

## Start here

- [Project overview](PROJECT_OVERVIEW.md) — scope, repository map, stack, and evidence boundaries.
- [Architecture](ARCHITECTURE.md) — runtime topology and service responsibilities.
- [System design](SYSTEM_DESIGN.md) — request paths, data ownership, consistency, and scaling model.
- [API documentation](API_DOCUMENTATION.md) — gateway routes, authentication, inputs, and response behavior.
- [Transaction workflow](TRANSACTION_WORKFLOW.md) — ledger, MongoDB transactions, idempotency, and failure paths.
- [Security audit](SECURITY_AUDIT.md) — implemented, partial, missing, and recommended controls.
- [Deployment guide](DEPLOYMENT_GUIDE.md) — local/Kubernetes/AWS deployment lifecycle.
- [Performance and scalability](PERFORMANCE_OPTIMIZATION.md) and [scalability assessment](SCALABILITY.md) — measured evidence versus targets.

## Canonical files

The uppercase files in this directory are the canonical project documentation. The earlier lowercase files are retained for compatibility and point-in-time context; they should not be treated as more authoritative than the canonical files.

## Evidence convention

Each document distinguishes:

- **Implemented** — directly traced to source or manifests.
- **Partial** — present, but with a limitation that matters operationally or for security.
- **Missing** — no implementation was found during the repository scan.
- **Recommendation** — a proposed improvement, not a current feature.

No throughput, latency, cache-hit, concurrency, or 10,000-user result is claimed without a benchmark artifact in the repository.

## Requested documentation map

| Topic | Document |
|---|---|
| Services and responsibilities | [MICROSERVICES.md](MICROSERVICES.md) |
| API surface | [API_DOCUMENTATION.md](API_DOCUMENTATION.md) |
| Authentication and authorization | [AUTHENTICATION.md](AUTHENTICATION.md) |
| Account lifecycle | [ACCOUNT_WORKFLOW.md](ACCOUNT_WORKFLOW.md) |
| Transactions | [TRANSACTION_WORKFLOW.md](TRANSACTION_WORKFLOW.md) |
| Admin and employee operations | [ADMIN_EMPLOYEE_WORKFLOW.md](ADMIN_EMPLOYEE_WORKFLOW.md) |
| Internal HTTP/event communication | [INTER_SERVICE_COMMUNICATION.md](INTER_SERVICE_COMMUNICATION.md) |
| RabbitMQ | [RABBITMQ.md](RABBITMQ.md) |
| Redis | [REDIS_CACHING.md](REDIS_CACHING.md) |
| MongoDB ownership and indexes | [DATABASE_DESIGN.md](DATABASE_DESIGN.md) |
| Docker/Kubernetes/deployment | [DOCKER.md](DOCKER.md), [KUBERNETES.md](KUBERNETES.md), [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) |
| Reliability/observability/testing | [FAILURE_HANDLING.md](FAILURE_HANDLING.md), [MONITORING_AND_LOGGING.md](MONITORING_AND_LOGGING.md), [TESTING_AND_BENCHMARKING.md](TESTING_AND_BENCHMARKING.md) |
| Career material | [RESUME_CONTENT.md](RESUME_CONTENT.md), [LINKEDIN_POST.md](LINKEDIN_POST.md) |

## Diagrams

Mermaid source files are in [diagrams/](diagrams/). They intentionally use the service and infrastructure names present in `apps/`, `packages/`, and `k8s/`.
