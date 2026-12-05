# Nexus Bank: Implementation Plan

Companion to `CODEBASE_ANALYSIS.md`. Findings are referenced as §n / Sn from that file.
Progress is tracked in `PROJECT_PROGRESS.md`.

---

## 0. Architectural Decisions (confirmed 2026-12-04; see PROJECT_PROGRESS.md decisions log)

| # | Decision | Recommendation | Why |
|---|---|---|---|
| **D1** | Where is the atomic money boundary? | **CONFIRMED: the ledger stays inside the Transaction Service** (no separate Ledger service). Transaction owns `transactions`, immutable ledger entries, and a **stored per-account balance document** (`balances`: `accountId`, `balanceMinor`, `version`, `status`, `minBalanceMinor`). Each money movement is **one local Mongo transaction** in the transaction DB covering the transaction record, both ledger lines, both balance updates and the outbox event. The Account Service **no longer reads the ledger**; it gets balances through the transaction service's API. | This is the simplest design that is strongly consistent, and it removes the cross-service DB reads (§5.2) without a distributed saga. |
| D2 | Failure handling | Because a posting is a single local DB transaction, there is no partial state. Transient write conflicts are retried automatically with `session.withTransaction` (bounded) before a 409 is returned. A periodic **reconciliation job** compares each stored balance to the sum of its entries and checks that every journal balances, reporting drift as a metric and an alert. | Gives a recovery path and detects drift. |
| D3 | Money representation | **Integer minor units (paise) stored as `Number` integers ≤ 2^53**, validated as safe integers. The API accepts and returns rupees with at most 2 decimals. A one-off migration script converts existing documents. | Removes float drift (§5.3-1) without the friction of Decimal128 in JS. |
| D4 | Account status vs money movement | The Account Service is the source of truth for the lifecycle. On approve, freeze, unfreeze or close it **calls the transaction service synchronously** (`PUT /internal/balances/:accountId/status`, service-authenticated) *and* emits an outbox event. The transaction service refuses postings unless its local balance record is ACTIVE. | Freezing takes effect immediately, and no service reads another's DB. |
| D5 | Which new services? | **CONFIRMED: add `notification` and `user` (customer profile, address, KYC, documents).** No Ledger service (per D1). No separate Employee, Audit or Reporting service: staff profiles, audit and reporting stay in the existing **admin** service. Credentials stay in **auth**. | Avoids unnecessary services (rule 5). |
| D6 | Shared code | **npm workspaces** at the repo root with `packages/common` (auth middleware, errors, response envelope, validation helpers, logger, metrics, RabbitMQ client with outbox/inbox, event contracts). Docker builds use the repo root as context. | Removes the 5× duplication (§10) and gives one definition of every event contract. |
| D7 | JWT | Move from a shared HS256 secret to **RS256**. Only auth holds the private key, and other services verify with the public key (mounted from a Secret). The gateway verifies and services verify again. Add `iss`, `aud`, `jti` and a per-user `tokenVersion` (bumped on disable or password change, checked at refresh). | Fixes S7. **This logs out all existing sessions once.** |
| D8 | Roles | Keep the stored role values `user`, `employee`, `manager` (manager = Admin in the UI). Add fine-grained **permissions** for employees (e.g. `cash.deposit`, `cash.withdraw`, `accounts.review`). | No migration of existing users is needed. |
| D9 | Shared state for scaling | **Redis** for rate limiting (gateway + login), login lockout counters and short-lived idempotency response cache. | Required for correctness with more than one replica. |
| D10 | Email / files | Nodemailer over SMTP. Dev uses **Mailpit** in compose and prod uses SES SMTP. Documents use the S3 API: **MinIO** locally and **S3** on AWS. | No local filesystem, so pods stay stateless. |
| D11 | Production runtime | Compile each service to JS with **esbuild** (bundle) in a build stage. The runtime is `node:22-alpine` with production deps only, non-root, and `tini` as PID 1. | Fixes S18, plus smaller and faster pods. |
| D12 | Withdrawals | (a) **Counter withdrawal** by permitted staff: debit customer, credit the branch cash GL account. (b) **Customer self-service withdrawal** to a clearly labelled **sandbox settlement account** (no real payout rail). | The brief needs both, and no real payment rails may be used. |
| D13 | Admin service as a second gateway | Keep its existing routes working (no breaking change for the employee app), fix the upstreams, and stop forwarding user tokens into queues. | Rule 4: do not break existing APIs. |
| D14 | Data stores per environment | Local: compose with **Mongo single-node replica set**, RabbitMQ, Redis, MinIO, Mailpit. k8s dev: StatefulSets with PVCs. AWS: **MongoDB Atlas** (DocumentDB lacks parts of the transaction and aggregation semantics used here), Amazon MQ for RabbitMQ, ElastiCache Redis, S3, SES. | Details go in AWS_DEPLOYMENT.md. |

### Target architecture

```mermaid
flowchart LR
  FE1[customer-app] & FE2[employee-app] --> ING[Ingress / ALB + TLS]
  ING --> GW[api-gateway<br/>JWT verify · Redis rate-limit · validation · correlation-id]
  GW --> AUTH[auth]
  GW --> USER[user / KYC]
  GW --> ACC[account]
  GW --> TXN[transaction]
  GW --> ADM[admin: staff, audit, reports]
  ACC -- sync status push + balance lookups (service JWT) --> TXN
  TXN -- account resolution: number to id/owner --> ACC
  AUTH & USER & ACC & TXN & ADM -- outbox → events --> MQ[(RabbitMQ<br/>nexus.events topic + DLX)]
  MQ --> NOTIF[notification] --> SMTP[(SMTP / SES)]
  MQ --> ADM
  MQ --> ACC
  AUTH --> DB1[(auth db)]
  USER --> DB2[(user db)] & S3[(S3 / MinIO)]
  ACC --> DB3[(account db)]
  TXN --> DB4[(transaction db:<br/>transactions · ledger entries · balances · outbox)]
  ADM --> DB6[(admin db)]
  NOTIF --> DB7[(notification db)]
  GW & AUTH --> R[(Redis)]
```

Each service owns its database. No service reads another's collections or uses `populate` across services.

---

## 1. Prioritized Steps

Each phase ends with: a summary, modified/new files, remaining issues, test results, and an update to `PROJECT_PROGRESS.md`.

### Phase A: Critical fixes (no architecture change, small diffs)
1. **S1** Remove the handler-less `/user-details` route, so auth boots.
2. **S2** `create-employee` must **never** modify an existing user. It returns 409 if the email exists. The role is restricted to `employee` (or `manager` with an explicit flag), and the action is audited.
3. Implement the missing auth admin endpoints the admin service already calls: `GET /admin/employees`, `GET /admin/users` (paginated), `DELETE /admin/employees/:id` as a **soft disable**, and `POST /admin/create-employee`.
4. **S3** Async admin tasks: no passwords and no bearer tokens in messages. Tasks carry ids only, and execution uses service-to-service credentials.
5. **S14** Atomic approve/reject (`findOneAndUpdate` guarded on `status: PENDING`) with retry on account-number collision.
6. **S4/S5** Remove the fake beneficiaries. Use one idempotency key per transfer intent (regenerated only after a definitive result).
7. Await the DB connection before `listen`, and add process-level error handling. Make `dns.setServers` opt-in through an env var (S15).
8. Add an index on `legers.account` (immediate relief for §9, before the ledger extraction).
9. Fix `k8s/secret.example.yml` so the DB layout matches how the code works *today* (until Phase B lands).
10. Clean up the duplicated `.gitignore`.

### Phase B: Platform foundation
1. Root npm workspace with `packages/common`:
   - Error classes, a central error handler and a consistent envelope `{success, data | error:{code,message,details}, correlationId}`
   - A zod `validate()` middleware
   - A pino logger with redaction (passwords, tokens, cookies, authorization, account numbers masked to the last 4 digits)
   - Correlation-id middleware
   - `/health/live` and `/health/ready` (DB + broker + Redis checks)
   - Graceful shutdown (SIGTERM → stop accepting, drain, close DB and broker)
   - Prometheus metrics (`prom-client`): HTTP latency histogram and error counters
   - OpenTelemetry SDK bootstrap
   - RS256 JWT verification and `authorize(roles|permissions)`
2. RabbitMQ library:
   - Confirm channels and a durable topic exchange `nexus.events`
   - Per-consumer queues with a **retry queue (TTL) → DLX → DLQ** chain
   - Manual ack, prefetch, reconnect with re-subscription
   - A **transactional outbox** (written in the same Mongo transaction as the state change, relayed by a poller) and an **inbox** (processed-message-id unique index), so consumers are idempotent
   - Versioned event envelope `{id, type, version, occurredAt, correlationId, producer, data}`, validated with zod on both ends
3. Migrate each existing service onto `common` incrementally, keeping routes and response fields backward compatible (add `success`/`data`, keep the legacy top-level fields during the transition, and document this in API_DOCUMENTATION.md).

### Phase C: Financial core (D1–D4, D12): ledger stays inside the transaction service
1. **Transaction service data model** (transaction DB only):
   - `balances`: `accountId` unique, `ownerUserId`, `status`, `currency`, `balanceMinor`, `minBalanceMinor`, `allowNegative` (GL only), `version`
   - `ledger_entries`: immutable, `transactionId` + `lineNo` unique, `direction`, `amountMinor`, `balanceAfterMinor`, index `{accountId, createdAt}`
   - `transactions`: `type` gains `WITHDRAWAL` and `REVERSAL`; amounts in minor units; `reversalOf`
   - `outbox`
   - GL system accounts: `VAULT_CASH` (replaces the vault "account" stored in the accounts collection) and `SANDBOX_SETTLEMENT`
2. **Posting engine:**
   - One `withTransaction` covers: insert transaction, two ledger lines, two conditional `balances` updates (`{accountId, status:"ACTIVE", balanceMinor ≥ amount + min}` → `$inc`), and an outbox row
   - Balances cannot go negative except on GL accounts. Concurrency safety comes from the conditional update and write conflicts, retried with bounds.
3. **Operations:**
   - Transfer, staff deposit, staff counter withdrawal (permission-gated), customer self-service withdrawal to the sandbox settlement account
   - Reversal (admin) as compensating entries, never an edit
   - Per-transaction and daily limits; receipts (`GET /transaction/:id/receipt`)
   - Paginated and filtered history; statement entries (`GET /transaction/accounts/:id/statement`)
4. **Reconciliation job:** stored balance vs. sum of entries per account, plus journal balance. It exposes `nexus_ledger_drift_accounts` and an admin endpoint.
5. **Account service:**
   - Stops reading `legers`. Balances come from the transaction service's internal API.
   - Lifecycle APIs: freeze/unfreeze/close (admin), activate/deactivate
   - Pushes status to the transaction service on change (D4). Account number gets a **Luhn check digit** for new accounts.
   - Events `AccountCreated`/`AccountApproved`/`AccountRejected`/`AccountFrozen`/`AccountUnfrozen`/`AccountClosed` via the outbox
   - Statements (CSV) built from the transaction service statement API
6. **Transaction service** removes its duplicate `Account` model and cross-service `populate`. It resolves accounts through the account service's internal API (number → id/owner/status).
7. **Migration script** (`scripts/migrate-money.ts`), dry-run by default:
   - Converts amounts to paise
   - Builds `balances` from existing `legers` and copies entries into `ledger_entries`
   - Creates the GL vault account from the existing system account
   - Copies `accounts` → account DB and `transactions`/ledger → transaction DB
   - Verifies per-account totals match before and after, and prints a reconciliation report. The old collections are left untouched for rollback.

### Phase D: Identity, profiles, notifications
1. **Auth:**
   - User `status` (PENDING_VERIFICATION, ACTIVE, DISABLED, LOCKED) and email verification (hashed one-time token with expiry)
   - Forgot/reset password (hashed token, 30-minute expiry, revokes all sessions)
   - Lockout after N failures (Redis), and multi-session support (a refresh-token family collection with per-device rotation)
   - Password policy (min 10, checked against a common-password list), `secure` cookies when behind TLS
   - **CSRF:** `SameSite=Strict` plus an `X-Requested-With` / Origin check on state-changing routes
   - Events: `UserRegistered`, `EmailVerified`, `PasswordResetRequested`
2. **User service:**
   - Profile, addresses, KYC (status NOT_SUBMITTED, SUBMITTED, VERIFIED, REJECTED)
   - Documents uploaded with **pre-signed S3/MinIO URLs** (type and size whitelist)
   - Profile created on `UserRegistered`
   - Account approval requires KYC VERIFIED; the admin sees KYC data in the approval view
3. **Admin service (staff):**
   - `employee_profiles` (department, branch, permissions, assigned customers, status)
   - Employee creation flow: auth creates a credential in `PENDING_ACTIVATION` with **no admin-chosen password**, and an activation email lets the employee set their own password
   - Dashboard stats and reports built from event-fed read models (no cross-DB reads)
   - Paginated and filterable audit logs fed from all events
4. **Notification service:** consumes the events listed in RABBITMQ_EVENTS.md, uses templated emails, keeps a `notifications` collection (also serving the in-app bell), and is idempotent through the inbox.

### Phase E: Gateway
- Verify RS256 tokens at the edge, attach `x-user-*` headers (services still verify)
- Redis rate limits (global, plus stricter on `/auth/login`, `/auth/register`, `/auth/forgot-password`, and money-movement routes)
- Helmet, strict CORS allow-list, 100 kB body limit, upstream timeouts and keep-alive
- Correlation-id propagation, a consistent 502/504 envelope, and service URLs from env (k8s DNS as service discovery)

### Phase F: Frontend completion
- **Customer:**
  - Dashboard with real data, transfer (stable idempotency key, confirmation step, receipt)
  - Self-service withdrawal (sandbox), paginated and filterable history with search
  - Statement download, profile and KYC upload, notifications, security settings (change password, sessions)
  - Server-backed beneficiaries (in the user service), error boundary, role guard
- **Employee:** account application review with KYC, deposit and withdrawal (permission-gated), customer lookup, assigned customers, activity history
- **Admin:** stats, customers, employees (create/disable/permissions), approve/reject/freeze, transaction monitoring, audit logs, reports
- Shared: loading and empty states, form validation, accessible labels and focus states

### Phase G: Docker
- Multi-stage Dockerfile per service (esbuild bundle, prod deps, non-root, tini, HEALTHCHECK) and `.dockerignore`
- Frontends on `nginx-unprivileged:8080` with security headers
- `docker-compose.yml` for the full stack (Mongo RS, RabbitMQ with definitions, Redis, MinIO, Mailpit, all services), plus a `docker-compose.dev.yml` override with hot reload
- Validate: `docker compose build` and `up`, then an end-to-end smoke script

### Phase H: Kubernetes (restructure `k8s/` into a kustomize base and overlays)
- `k8s/base/{config,infrastructure/{mongodb,rabbitmq,redis,minio,mailpit},services/<svc>/{deployment,service,hpa,pdb}.yaml,ingress,network-policies,monitoring}`, plus overlays `local` and `aws`
- Per service: rolling update `maxUnavailable: 0`, `securityContext`, probes on `/health/*`, `preStop` sleep plus `terminationGracePeriodSeconds`, topology spread, a PDB with `minAvailable: 1`, an HPA (CPU 70%, memory 75%, scale-up and scale-down stabilization) **tuned per service**
- Stateful infrastructure as StatefulSets with PVCs (dev only; AWS uses managed services)
- NetworkPolicies: default-deny plus explicit allows
- **KEDA** `ScaledObject` on RabbitMQ queue length for notification and admin consumers (evaluated; an HPA fallback is documented)
- Validate with `kubectl kustomize` plus `kubeconform`, and a real deploy to the local `docker-desktop` cluster

### Phase I: Observability
- Prometheus (scraping `/metrics` with ServiceMonitor or annotations), the RabbitMQ Prometheus plugin, the MongoDB exporter
- OpenTelemetry Collector → Jaeger/Tempo
- Grafana dashboards: service RED metrics, infrastructure, RabbitMQ queues and DLQ, transactions (count, value, failures, reconciliation drift)
- Alert rules: error rate, p99, DLQ greater than 0, reconciliation drift not equal to 0

### Phase J: Tests
- **Jest + Supertest** per service, using **mongodb-memory-server (replica set)** for integration
- Contract tests for event schemas, and RabbitMQ integration tests against compose
- Finance tests: concurrent transfers from one account (N parallel, never negative, sum conserved), duplicate idempotency keys, ledger failure mid-flight → reconciler completes, reversal
- RBAC matrix tests, Playwright end-to-end for the key flows
- **k6** stages at 100 → 250 → 500 → 1000 RPS against the local k8s cluster. Report RPS, average, p95, p99, error %, CPU/memory and HPA events. **Results are recorded as measured on this laptop's Docker Desktop cluster and are not a production capacity claim.**

### Phase K: Documentation
ARCHITECTURE, SERVICE_DOCUMENTATION, API_DOCUMENTATION, DATABASE_DESIGN, RABBITMQ_EVENTS, DOCKER_GUIDE, KUBERNETES_GUIDE, AWS_DEPLOYMENT, SECURITY_AUDIT and LOAD_TEST_REPORT, written as each phase lands, not invented ahead of time.

---

## 2. Breaking changes / migration requirements (to be documented as they land)
- **D7:** all users are signed out once when RS256 replaces HS256.
- **D3:** a one-time data migration of amounts to minor units, plus the move of account and transaction data into separate DBs with stored balances (script with dry-run and reconciliation; old collections kept for rollback).
- **Phase D:** existing users are marked `emailVerified: true` by the migration so nobody gets locked out. New users must verify.
- Responses gain `success`/`data`. Legacy top-level fields are kept until both frontends are migrated.

## 3. Risks
- **Mongo transactions need a replica set** everywhere (compose and k8s dev use a single-node RS).
- Load-test numbers from a single-laptop cluster are limited by the host and are only meaningful relative to each other.
- KEDA and the Prometheus stack need cluster-level installs (Helm), so they are documented as prerequisites.
