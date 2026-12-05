# Nexus Bank: Codebase Analysis

**Date:** 2026-12-04 · **Scope:** the whole repository at commit `be35b19` plus uncommitted changes (Dockerfile CMD edits, `k8s/`).
**Method:** every source file was read. Each backend service was type-checked (`tsc --noEmit`) and its Express app was loaded with `tsx`. Both frontends were built with `npm run build`. The k8s manifests were rendered with `kubectl kustomize`. Findings marked **[verified]** were reproduced, not just inferred from reading.

---

## 1. Existing Architecture Report

### 1.1 Repository layout (actual, not the aspirational `docs/architecture.md`)

```
apps/
  backend/
    api-gateway/            Express 5 + express-http-proxy, port 3000
    services/
      auth/                 users, bcrypt, JWT access/refresh, port 3001
      account/              bank-account requests/approval, port 3002
      transaction/          transfers + cash deposits + ledger, port 3003
      admin/                admin/employee orchestration + audit log + RabbitMQ, port 3005
  frontend/
    customer-app/           React 19 + Vite 6 + Tailwind 4, served by nginx
    employee-app/           React 19 + Vite 6 + Tailwind 4 (staff + admin portal)
k8s/                        (uncommitted) Deployments, HPAs, Services, Ingress, RabbitMQ
docs/                       two tree diagrams describing a *target* layout that was never built
```

`docs/architecture.md` describes `packages/shared-types`, `packages/event-contracts`, `infrastructure/docker`, a `ledger-service`, CI workflows and a root workspace. **None of those exist.** The gateway and k8s ConfigMap already route `/api/ledger` to `ledger-service:3004`, which does not exist either.

### 1.2 Tech stack

| Layer | Technology |
|---|---|
| Runtime | Node.js (local v24.15; Docker images `node:22-alpine`), TypeScript 7, executed with `tsx` (no compile step, even in production) |
| HTTP | Express 5.3 |
| DB | MongoDB Atlas via Mongoose 9 (multi-document transactions are used, so a replica set is required) |
| Messaging | RabbitMQ via `amqplib`. Only the admin service uses it, against CloudAMQP locally. |
| Auth | `jsonwebtoken` HS256, `bcrypt` (cost 10), HTTP-only cookies |
| Frontend | React 19, react-router 7, axios, Tailwind 4, lucide-react |
| Installed but **unused** | `zod`, `helmet`, `cors`, `express-rate-limit`, `ioredis`, `morgan`, `http-proxy-middleware` (in every service) |

### 1.3 Current runtime topology

```mermaid
flowchart LR
  subgraph Browser
    C[customer-app]:::fe
    E[employee-app]:::fe
  end
  C -- /api --> NG1[nginx in customer-app]
  E -- /api --> NG2[nginx in employee-app]
  NG1 --> GW[api-gateway :3000<br/>plain proxy, no auth]
  NG2 --> GW
  GW -->|/api/auth| AUTH[auth :3001]
  GW -->|/api/account| ACC[account :3002]
  GW -->|/api/transaction| TXN[transaction :3003]
  GW -->|/api/admin| ADM[admin :3005]
  GW -.->|/api/ledger| LED[(ledger :3004<br/>DOES NOT EXIST)]
  ADM -- HTTP + forwarded user JWT --> AUTH
  ADM -- HTTP + forwarded user JWT --> ACC
  ADM -- HTTP + forwarded user JWT --> TXN
  ADM <--> MQ[(RabbitMQ<br/>nexus.events topic<br/>admin.tasks queue)]
  AUTH --> DBA[(Mongo: nexus-auth)]
  ACC --> DBB[(Mongo: nexus-bank)]
  TXN --> DBB
  ADM --> DBB
  classDef fe fill:#eef,stroke:#88a
```

**The key fact:** locally, `account`, `transaction` and `admin` all point at the **same database** (`nexus-bank`). Account and Transaction each define their own `Account` model over the same `accounts` collection, and both read the `legers` collection directly. The services are separated as processes but share one database.

---

## 2. Service-by-Service Analysis

### 2.1 API Gateway (`apps/backend/api-gateway`)
- 30 lines. A path-prefix proxy over `express-http-proxy` for 5 targets. `GET /` returns a status JSON.
- **Missing:** authentication, rate limiting, helmet/security headers, CORS policy, request-size limits, correlation IDs, upstream timeouts, centralized error handling, a health/readiness split, and graceful shutdown.
- `/api/ledger` proxies to a non-existent service.
- Two proxy libraries are installed; only one is used.

### 2.2 Auth Service (`apps/backend/services/auth`)
- **Implemented:** register, login, refresh with rotation and reuse detection (the refresh token is stored as a SHA-256 hash), logout, `me`, `create-employee`, and the `authenticate`/`authorize` middleware.
- **[verified] CRITICAL, the service crashes on startup.** `src/routes/auth.routes.ts:20` has `authRouter.get("/user-details",)` with no handler. Express 5 throws `TypeError: argument handler is required` when the module loads. **Login and registration are down everywhere** (local, Docker and k8s).
- `src/routes/admin.routes.ts` and `src/controllers/admin.controller.ts` are **empty files** and the admin router is never mounted. The admin service calls `/api/auth/admin/create-employee`, `/api/auth/admin/employees`, `/api/auth/admin/users` and `DELETE /api/auth/admin/employees/:id`, **all of which return 404.**
- `src/app.ts` registers `app.use("/api/auth", authRouter)` *after* `export default`. It still works because of module evaluation order, but it is fragile.
- `server.ts` calls `connectDb()` without `await` or `.catch`, so a DB failure becomes an unhandled rejection and the server accepts traffic before the DB is ready.
- **Missing:** email verification, forgot/reset password, account status (disabled or locked users can still log in), login lockout, rate limiting, input validation, multi-session support (only one refresh token per user, so logging in on a second device logs out the first), and JWT `iss`/`aud`/`jti`.
- `AUTH_JWT_SECRET` is configured but never used.

### 2.3 Account Service (`apps/backend/services/account`)
- **Implemented:** request account (SAVINGS/CURRENT; one PENDING or ACTIVE account per type), list my accounts with balance, get by identifier (ObjectId, user id or account number) with an owner/staff check, balance, list requests by status, approve (generates `NXBK` + 10 random digits), reject with reason, and initialize the system vault account.
- **Data ownership violation:** `getBalance()` (`src/model/account.model.ts:114`) aggregates the `legers` collection, which is owned by the transaction service, directly from the DB.
- **Performance:** every balance read is a full aggregation over the ledger, and there is **no index on `legers.account`**, so each call scans the whole ledger collection. `getMyAccounts` does this once per account.
- **Race:** approve/reject do `findById`, then a status check, then `save()`. Two concurrent approvals both pass the check, and the last write wins with a *different* account number from the one the first caller was shown. A `findOneAndUpdate({status:"PENDING"})` guard is needed.
- An account-number collision is check-then-insert, so a race surfaces as an unhandled `11000` → 500. There is no check digit.
- **Missing:** freeze/unfreeze, close, activate/deactivate, minimum-balance rules, statements, KYC data (the "KYC" is a free-text `picture` URL that defaults to a DiceBear avatar), pagination, events, and validation.
- `approvedBy` is reused as the *rejecter* id on rejection.

### 2.4 Transaction Service (`apps/backend/services/transaction`)
- **Implemented, and the strongest part of the codebase:**
  - Transfers inside a Mongo multi-document transaction. The sender row is "locked" with `$inc: {__v: 1}` so concurrent spends cause a write conflict.
  - Two ledger entries (DEBIT/CREDIT) are written in the same transaction as the transaction record.
  - Idempotency uses a unique `idempotencyKey`, with ownership checked and duplicate-key fallback.
  - Ledger documents are immutable through Mongoose hooks.
  - Amount validation enforces a 2-decimal maximum.
  - Staff cash deposit moves money from the system vault account to the customer, and requires `cashConfirmed`.
  - History and get-by-id have participant/staff authorization.
- **Missing:** **withdrawal (none, anywhere)**, reversals, transaction limits (per-transaction or daily), minimum balance, receipts, pagination, filtering, events/notifications, and reconciliation. Its own `sendTransactionEmail` is a stub that returns `false`.
- **Write conflicts are not retried.** The user gets a 409 "please retry" instead of the driver's `withTransaction` retry loop.
- **Amounts are JS floating-point `Number`s** in both transactions and ledger. This is unsafe for money (see §5).
- Duplicates the `Account` model (`src/model/account.model.ts`) and uses `populate` across what should be a service boundary.
- The response of `getTransactionById` and history populates the counterparty's `user` id, which leaks another customer's internal id.

### 2.5 Admin Service (`apps/backend/services/admin`)
- **Implemented:**
  - Proxies to auth/account/transaction, forwarding the caller's JWT.
  - Publishes `admin.*` events to the `nexus.events` topic exchange.
  - Consumes all events (`#`) into an `AuditLog` collection.
  - An async task queue (`admin.tasks`) handles create-employee and approve/reject.
  - Audit-log listing (last 100).
- **Broken:** every employee/user endpoint, because the auth admin routes don't exist (§2.2).
- **Security:** async tasks put the **plaintext employee password and the admin's bearer token** into persistent RabbitMQ messages (`src/controllers/admin.controller.ts:56,193`) on a third-party broker. The token expires after 15 minutes, so queued tasks fail when they are processed late.
- **Messaging reliability:**
  - No publisher confirms.
  - No DLX: `nack(msg,false,false)` at `admin.consumer.ts:84,96` **silently drops** failed messages.
  - No prefetch, so unbounded concurrency.
  - **Consumers are never re-registered after a reconnect.** After any broker blip the service publishes but never consumes again.
  - No message schema, version, id or correlation id.
- Audit events are fire-and-forget *after* the business action. If publishing fails, the audit record is lost (no outbox).

### 2.6 Customer App (`apps/frontend/customer-app`): builds successfully [verified]
- **Pages:** Login, Register, Dashboard, Accounts (request + list), Send Money, Transactions, Beneficiaries.
- **Good:** cookie-based auth, single-flight refresh-on-401 interceptor, idempotency key per transfer submit.
- **Problems:**
  - **Beneficiaries are seeded with three fake people with real-looking account numbers** (`store/BeneficiaryContext.tsx`, e.g. `NXBK48291042`). If the bank ever issues one of those numbers, a customer clicking a default payee **sends real money to a stranger.** Beneficiaries also live only in `localStorage`.
  - The idempotency key is regenerated on every submit, so a double-click or retry after a network timeout creates **two transfers**. The key must be created once per form intent.
  - The notification bell is decorative, and the search box only navigates.
  - Missing: no error boundary, no statement download, no profile/security settings, no deposit/withdraw, no pagination or filtering, no role guard (staff can open the customer app).

### 2.7 Employee/Admin App (`apps/frontend/employee-app`): builds successfully [verified]
- **Pages:** Overview, Account Requests (approve/reject), Employees (admin only), Cash Deposits, Withdrawals, Customers, Audit.
- **Withdrawals page only checks a balance.** No withdrawal can be performed.
- The Employees and Customers pages are empty in practice because the backend returns 404 (§2.5).
- Missing: no stats endpoints for the dashboard counts the spec wants (totals, deposits/withdrawals volume), no freeze/unfreeze, no transaction monitoring, no reports. The header search is decorative.

---

## 3. Existing Functionality Report

| Capability | State |
|---|---|
| Register / login / refresh / logout | Implemented, **but auth crashes on boot** |
| Refresh-token rotation + reuse detection | Implemented (single session per user) |
| RBAC (`user` / `employee` / `manager`=admin) | Implemented, duplicated in 4 services |
| Request bank account | Implemented |
| Approve / reject account (admin) | Implemented (race condition) |
| Account number generation | Implemented (random, no check digit, independent of ObjectId ✔) |
| Balance | Implemented via full ledger aggregation (slow, crosses DB boundary) |
| Transfer (atomic, double-entry, idempotent) | **Implemented well**, with float amounts and no auto-retry |
| Cash deposit by staff | Implemented |
| Withdrawal | **Missing** |
| Transaction history | Implemented (no pagination) |
| Employee CRUD | **Broken** (auth endpoints missing) |
| Customer list for admin | **Broken** |
| Audit logs | Implemented (lossy) |
| RabbitMQ events | Admin only, fire-and-forget |
| Notifications / email | **Missing** |
| KYC / profile / documents | **Missing** |
| Freeze / unfreeze / close account | **Missing** (statuses exist in the enum, no API) |
| Statements / receipts | **Missing** |
| Reversals / reconciliation | **Missing** (`REVERSED` status exists, unused) |
| Tests | **None** (every `npm test` exits 1) |

---

## 4. Missing Functionality Report (against the requested target)

**Services:**
- **Ledger:** referenced but absent. The ledger lives inside the transaction service's DB.
- **Notification:** absent.
- **User/KYC:** absent.
- **Employee:** folded into admin + auth, partly broken.

**Workflows:**
- A. Registration has no email verification.
- B. Account approval is synchronous only, with no `AccountCreated` event and no notification.
- C. Employee creation is broken and has no activation email.
- D. Deposit exists but has no event or receipt.
- E. Withdrawal is missing.
- F. Transfer exists but has no notification or receipt.

**Platform:**
- Validation layer, consistent response envelope, error handler, health/readiness endpoints, graceful shutdown, Redis (rate limit, lockout), outbox/inbox, DLX/DLQ, schema-versioned events, observability (metrics, tracing, structured logs).
- docker-compose, PDBs, NetworkPolicies, persistent RabbitMQ, Redis/Mongo manifests, TLS, monitoring stack.
- Tests, load tests.
- Documentation (only two tree sketches exist).

---

## 5. Database and Schema Analysis

### 5.1 Databases and collections in use

| DB (local `.env`) | Collection | Writer(s) | Reader(s) |
|---|---|---|---|
| `nexus-auth` | `users` | auth | auth |
| `nexus-bank` | `accounts` | account, transaction (lock via `$inc __v`) | account, transaction |
| `nexus-bank` | `legers` *(sic)* | transaction | **account** (raw aggregate), transaction |
| `nexus-bank` | `transactions` | transaction | transaction |
| `nexus-bank` | `auditlogs` | admin | admin |

### 5.2 Configuration conflict: deployments will break [verified by reading]
`k8s/secret.example.yml` gives **separate** databases: `nexus_account`, `nexus_transaction`, `nexus_admin`. Following that template:
- Transaction service sees an **empty** `accounts` collection, so every transfer fails with "You do not have an approved bank account yet."
- Account service sees an **empty** `legers` collection, so every balance shows **0**.

The application only works today because the local `.env` files happen to share `nexus-bank`. The code assumes one shared DB while the deployment template assumes DB-per-service. The plan resolves this properly (§IMPLEMENTATION_PLAN Phase 2) instead of papering over it.

### 5.3 Schema issues
1. **Money as `Number` (IEEE-754 double).** Sums of many entries can drift, which is the reason for `Math.round(x*100)/100` in `getBalance`. Use **integer minor units (paise, `int64`)** and keep the API in decimal strings or numbers with exactly 2 decimals. This needs a one-off data migration of existing documents.
2. **No index on `legers.account`.** Balance aggregation is a collection scan.
3. **No stored balance.** Balance is recomputed from the full history on every read. The ledger should keep a per-account balance document, updated in the same DB transaction as the entries, with the aggregate used only for reconciliation.
4. The ledger entry has no `currency`, no `balanceAfter`, no `entryType`/`journalId`, and nothing to prevent writes from outside the hooks. Immutability is only enforced by Mongoose middleware; raw driver writes bypass it.
5. `transactions.type` enum lacks `WITHDRAWAL`/`REVERSAL`. `initiatedBy`/`targetUser` use `ref:"User"`, a model that does not exist in that service.
6. `accounts.picture` is required and carries the "KYC photo" as a URL string. No KYC model exists.
7. `users`: no `status`, `emailVerified`, `failedLoginAttempts`, `lockedUntil`, `passwordChangedAt`, or `tokenVersion`.
8. No soft-delete strategy (employee delete was intended as a hard delete through a non-existent route).
9. No pagination anywhere. `find()` returns everything. The audit log is hard-capped at 100.
10. **Cross-service `populate`** of `Account` from `transactions`.

---

## 6. API Documentation (as-built)

All paths are reached through the gateway at `/api/...`. "Auth" means an `accessToken` cookie or a `Bearer` header.

| Method & path | Role | Notes |
|---|---|---|
| `POST /auth/register` | public | `{name,email,password}`, minimum 6 characters |
| `POST /auth/login` | public | sets `accessToken` (15 min) and `refreshToken` (7 days, path `/api/auth`) cookies, and also returns `accessToken` in the body |
| `POST /auth/refresh` | cookie | rotates both tokens |
| `POST /auth/logout` | any | revokes the refresh token |
| `GET /auth/me` | auth | |
| `POST /auth/create-employee` | manager | **overwrites the password and role of ANY existing user with that email** (see §7) |
| `GET /auth/user-details` | — | **crashes the service** |
| `POST /account`, `POST /account/request` | user | `{picture, accountType, branch?, currency?}` |
| `GET /account`, `GET /account/my-accounts` | auth | includes `balance` |
| `GET /account/:identifier` | owner/staff | identifier = account `_id` \| user id \| account number |
| `GET /account/:identifier/balance` | owner/staff | |
| `GET /account/admin/requests?status=` | staff | `PENDING` (default), `ALL`, or a status |
| `PATCH /account/admin/requests/:id/approve` | manager | |
| `PATCH /account/admin/requests/:id/reject` | manager | `{reason?}` |
| `POST /account/admin/system-account` | manager | creates the vault account |
| `POST /transaction`, `/transaction/transfer` | user | `{fromAccount?, toAccount, amount, idempotencyKey, note?}` |
| `POST /transaction/deposit`, `/transaction/system/initial-funds` | staff | `{toAccount, amount, idempotencyKey, cashConfirmed:true, note?}` |
| `GET /transaction`, `/transaction/my-transactions` | auth | |
| `GET /transaction/:id` | participant/staff | `_id` or `transactionId` |
| `POST /admin/employees`, `/admin/create-employee` | manager | proxied, **404 upstream** |
| `POST /admin/employees/async` | manager | queues the plaintext password + token |
| `GET /admin/employees`, `GET /admin/users` | manager | **404 upstream** |
| `DELETE /admin/employees/:id` | manager | **404 upstream** |
| `POST /admin/system-account` | manager | proxy |
| `GET /admin/account-requests` | manager | proxy |
| `PATCH /admin/account-requests/:id/approve` and `/reject` | manager | proxy + event |
| `POST /admin/account-requests/:id/decision-async` | manager | queued |
| `GET /admin/audit-logs` | manager | last 100 |
| `GET /admin/employee/account-requests` | staff | proxy |
| `GET /admin/employee/accounts/:identifier[/balance]` | staff | proxy |
| `POST /admin/employee/deposit` | staff | proxy + event |

Response shapes are inconsistent. Errors are `{message}` or `{message, success:false}`, and successes are raw objects with or without `success`.

---

## 7. Security Audit

Severity: **C** = critical, **H** = high, **M** = medium, **L** = low.

| # | Sev | Finding | Location |
|---|---|---|---|
| S1 | C | Auth service fails at startup (availability) | `auth/src/routes/auth.routes.ts:20` |
| S2 | **C** | `create-employee` **resets the password and role of any existing account** matching the email, including customers and other admins. An admin (or a stolen admin token) can silently take over any customer's login, and the action is not audited. | `auth/src/controllers/auth.controller.ts:168-190` |
| S3 | **H** | Plaintext passwords and live bearer tokens are persisted in RabbitMQ messages (on a third-party broker locally) | `admin/src/controllers/admin.controller.ts:52-60,189-196` |
| S4 | **H** | Fake default beneficiaries with plausible account numbers. Money can go to an unintended real account. | `customer-app/src/store/BeneficiaryContext.tsx:6-10` |
| S5 | **H** | Idempotency key is regenerated per submit, so a retry after a timeout creates a duplicate transfer | `customer-app/.../SendMoneyPanel.tsx` |
| S6 | H | No rate limiting or lockout on login/register/refresh, so brute force and credential stuffing are open | gateway, auth |
| S7 | H | One HS256 secret shared by all 5 services. Any compromised service can mint admin tokens. No `iss`/`aud`. | all `auth.middleware.ts` |
| S8 | H | Disabled or deleted users keep access for up to 15 min, and there is no user status at all. Role changes are not reflected until refresh. | auth |
| S9 | M | No input validation layer (zod installed, unused). Body fields are passed into queries. `String()` casts mitigate most operator injection, but not systematically. | all |
| S10 | M | Cookies lack `secure: true`. Fine on localhost, but must be on under TLS. | `auth/src/utils/cookie.util.ts` |
| S11 | M | No helmet / security headers, no explicit CORS policy (same-origin through nginx today), no body-size limits on the gateway | all |
| S12 | M | Counterparty internal user ids are exposed through `populate` in history | transaction |
| S13 | M | Ledger immutability is enforced only in Mongoose hooks. The DB user can still update or delete. | transaction |
| S14 | M | Approve-account race can issue two different account numbers | account |
| S15 | M | `dns.setServers(["8.8.8.8"])` hard-codes public DNS. It breaks `mongodb+srv` resolution in clusters that restrict egress and bypasses cluster DNS. | every `db.ts:5` |
| S16 | L | Minimum password length 6, no complexity or breached-password check | auth |
| S17 | L | `morgan` is installed but there is no logging at all, so no audit trail of access. When logging is added it must redact cookies and authorization headers. | all |
| S18 | L | Containers run dev dependencies plus `tsx` in production | Dockerfiles |

**Secrets hygiene:** `.env` files are git-ignored and were **never committed** [verified with `git log --all`]. Local `.env` files hold live Atlas and CloudAMQP credentials and JWT secrets. Rotate them before any shared or production use.

**Compliance:** no regulatory compliance is claimed or implied. Payments must stay sandbox-only until proper banking partnerships and approvals exist.

---

## 8. Docker and Kubernetes Audit

### Docker
- One Dockerfile per backend service and per frontend ✔. Non-root `USER node` ✔ for the backend. `.dockerignore` ✔.
- Single stage, with `npm ci` installing **dev dependencies into the runtime image**. TypeScript runs through `tsx` at runtime (slower cold start, larger image) instead of compiled JS.
- No `HEALTHCHECK`. No init process: node runs as PID 1, and **there is no SIGTERM handler in any service**, so in-flight requests are dropped on every rollout.
- Frontend images: nginx runs as root on port 80 (use `nginxinc/nginx-unprivileged` on 8080). No cache or security headers in `nginx.conf`.
- **No docker-compose**, so no local stack with Mongo replica set, RabbitMQ and Redis.

### Kubernetes (uncommitted `k8s/`, renders cleanly [verified])
- **Good:** Deployments, ClusterIP Services, an HPA for **every** service (min 2), resource requests/limits, startup/readiness/liveness probes, Ingress, namespace, ConfigMap, secret template.
- **Gaps:**
  - Probes hit `/`, which does not check the DB or broker. There is no readiness/liveness separation.
  - No `securityContext` (runAsNonRoot, readOnlyRootFilesystem, dropped capabilities), no PodDisruptionBudgets, no rolling-update strategy, no `terminationGracePeriodSeconds`/`preStop`.
  - No NetworkPolicies. No topology spread or anti-affinity, so both replicas can land on one node.
  - **RabbitMQ is a Deployment with no persistent volume**, so durable queues are lost on pod restart. It has default `guest` credentials and no liveness probe.
  - No Mongo or Redis manifests (Atlas is assumed).
  - `:latest` images with `IfNotPresent`, which makes rollouts non-deterministic.
  - Ingress has no TLS. There is no metrics-server/Prometheus.
  - `secret.example.yml` DB split breaks the app (§5.2).
  - Gateway is configured for a non-existent `ledger-service`.

---

## 9. Performance and Scalability Audit

| Issue | Impact |
|---|---|
| Balance = full ledger aggregation, no `account` index | O(total ledger rows) per balance read. Gets worse with every transaction. This is the #1 bottleneck. |
| `getMyAccounts` does one aggregation per account | N extra scans per dashboard load |
| Unpaginated `find()` on history, requests and users | Unbounded memory and response size |
| Sender lock via `$inc __v` + write-conflict abort with no retry | Correct, but contention surfaces to users as 409s |
| Gateway has no keep-alive tuning or upstream timeouts | One slow service can exhaust gateway sockets |
| Admin service proxies synchronously through another hop | Extra latency; it is a second gateway |
| RabbitMQ consumer with no prefetch | One replica can grab the whole backlog |
| `tsx` at runtime | Higher memory and startup time per pod |

**Statelessness for horizontal scaling:** services keep no in-memory session state ✔ (JWT and DB-stored refresh hash). Rate-limit and lockout state, once added, **must** live in Redis.

**No load test has been run.** No throughput claims can be made yet.

---

## 10. Duplication and Coupling Summary
- The `UserRole`, `TokenPayload`, `authenticate`/`authorize` middleware and dotenv loader are copied **5 times**. The `Account` model and `getBalance` are copied **twice** (account + transaction).
- The admin service acts as a second gateway: it re-authenticates and re-forwards user tokens instead of the services exposing staff APIs directly behind the gateway.
- Account ↔ Transaction coupling goes through a shared DB and collections (§5).
