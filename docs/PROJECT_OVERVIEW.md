# Project overview

## Scope

Nexus is a banking application monorepo containing a customer web application, an employee/admin web application, an API gateway, four backend services, a shared Node/TypeScript platform package, MongoDB-backed service stores, optional Redis, RabbitMQ eventing, and Kubernetes deployment manifests.

The backend uses service boundaries rather than a shared application database:

| Component | Responsibility | Port |
|---|---|---:|
| `api-gateway` | Edge security, rate limiting, authentication pre-checks, and reverse proxying | 3000 |
| `auth` / `auth-service` | Users, credentials, JWT/refresh sessions, staff credentials | 3001 |
| `account` / `account-service` | Customer account requests, approval state, account identifiers, display balances | 3002 |
| `transaction` / `transaction-service` | Transfers, staff cash deposits, double-entry ledger, history, transaction events | 3003 |
| `admin` / `admin-service` | Staff/admin orchestration, audit events, queued account decisions | 3005 |
| `customer-app` | Customer-facing React UI | 8080 in the container |
| `employee-app` | Employee/manager React UI | 8080 in the container |
| `@nexus/common` | Shared HTTP, JWT, Mongo, Redis, RabbitMQ, logging, metrics, telemetry, and lifecycle code | library |

There is no implemented `ledger-service` in the repository. The ledger model is owned by `transaction-service`; `LEDGER_SERVICE_URL` appears in the gateway ConfigMap but is not used by the gateway source.

## Implemented product capabilities

- Customer registration, login, refresh, logout, and current-user lookup.
- Manager-created employee/manager credentials and soft-disabling of staff accounts.
- Customer account requests for savings/current accounts.
- Manager approval/rejection and generated `NXBK` account numbers.
- System vault account initialization.
- Customer transfers with ownership checks, active-account checks, two ledger entries, MongoDB transaction boundaries, idempotency-key reuse handling, and transaction history.
- Staff cash deposits into active customer accounts after `cashConfirmed: true`.
- Employee account lookup and balance lookup.
- Manager audit-log browsing and event-driven audit ingestion.
- Optional Redis caching and shared gateway rate limiting.
- RabbitMQ transactional outbox, retry, dead-letter, inbox deduplication, and reconnect behavior.
- Kubernetes probes, per-service Deployments/Services, HPAs, ingress, network policies, and pod hardening patches.

## Explicitly absent or incomplete capabilities

- No withdrawal API or withdrawal backend workflow was found. The employee UI contains a withdrawals route/panel, but the documented backend route set has no withdrawal handler.
- No separate ledger service exists.
- No benchmark results, load-test scripts, or evidence supporting 10,000 concurrent users were found.
- No application-level circuit breaker was found.
- MongoDB connection pools are configured, but there is no repository-wide transaction retry loop for transient conflicts; the transfer path reports a conflict and asks the caller to retry.
- Redis and RabbitMQ are single-replica in the supplied Kubernetes manifests.
- The services run TypeScript through `tsx` in the container image; the Docker comments identify production bundling as future work.

## Architecture rationale, as implemented

The split isolates credential/session data, account lifecycle data, money movement, and administrative orchestration. That permits service-specific scaling and database ownership, while the gateway gives clients one API origin. The trade-off is explicit: admin operations use synchronous HTTP calls across services, and money movement is locally atomic in the transaction service rather than a distributed transaction across several databases.

## Evidence boundary

The repository contains unit and integration tests for shared platform concerns, but the service package scripts still report no service-specific tests. The deployment manifests provide intended replica counts and HPA bounds; they do not prove runtime availability, throughput, or correctness under load.
