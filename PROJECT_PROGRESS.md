# Project Progress

Resume point for multi-session work. Update after every phase.

## Status

| Phase | Description | Status |
|---|---|---|
| 1 | Codebase analysis (`CODEBASE_ANALYSIS.md`) | ✅ Done 2026-12-04 |
| — | Implementation plan (`IMPLEMENTATION_PLAN.md`) | ✅ Decisions confirmed |
| A | Critical fixes | ✅ Done 2026-12-04 (user moved on to B) |
| B | Platform foundation (common pkg, RabbitMQ outbox/inbox) | 🟡 Implemented 2026-12-04; **messaging integration tests not yet run (Docker engine hung)**, awaiting review |
| C | Financial core (ledger service, withdrawals, reconciliation) | ⏳ |
| D | Auth hardening, user/KYC, staff, notifications | ⏳ |
| E | Gateway | ⏳ |
| F | Frontends | ⏳ |
| G | Docker / compose | ⏳ |
| H | Kubernetes | ⏳ |
| I | Observability | ⏳ |
| J | Tests + load tests | ⏳ |
| K | Documentation set | ⏳ |

## Verified baseline (2026-12-04)
- `tsc --noEmit`: clean for all 5 backend packages.
- App module load: gateway, account, transaction and admin load. **Auth fails** with `argument handler is required` (`auth.routes.ts:20`).
- Both frontends: `npm run build` succeeds.
- `kubectl kustomize k8s`: renders 26 objects (8 Deployments, 7 HPAs, 8 Services, Ingress, ConfigMap, Namespace).
- Tooling available: Node 24.15, npm 11.12, Docker 29.6, kubectl 1.36 (context `docker-desktop`).
- `.env` files are git-ignored and absent from git history.

## Phase A verification (2026-12-04)
- Items A1–A9 implemented (see `git diff`; new: `auth/src/controllers/admin.controller.ts`, `auth/src/routes/admin.routes.ts`, `*/src/hooks/useIdempotencyKey.ts`).
- Fixed a regression found during verification: `auth/src/config/config.ts` had lost `export default config`.
- `tsc --noEmit` clean for all 5 backends; **all 4 service apps now load (auth included)**; both frontends build; `kubectl kustomize k8s` renders 26 objects.
- Admin → auth contract checked: `/api/auth/admin/{create-employee,employees,users,employees/:id}`; responses `{employees}` / `{users}` match the employee app.
- Not yet run: live end-to-end against the databases (there are no automated tests yet; see Phase J).
- Behaviour changes: `POST /admin/employees/async` now runs synchronously (201/409 like the sync route). Legacy queued `CREATE_EMPLOYEE` messages are dead-lettered. Deleting an employee is now a soft disable (login 403, refresh 401). The `user` role can no longer be assigned through create-employee.

## Phase B (2026-12-04)
**Delivered**
- Root npm workspace (`package.json`, single root `package-lock.json`; per-service lockfiles removed). Frontends are not workspaces.
- `packages/common` (`@nexus/common`, TS sources run by tsx, no build step): correlation id (AsyncLocalStorage), pino logger with redaction (secrets removed, account numbers masked to last 4), AppError family + central error handler, response envelope middleware, zod `validate()`, `/health/live` + `/health/ready` (critical vs non-critical checks), Prometheus metrics (`@prometheus-io/client`, the maintained successor of the deprecated `prom-client`), graceful shutdown (`startService`), JWT verifier (HS256 now, RS256 when `JWT_PUBLIC_KEY` is set; alg pinned) + `authorize`/`requirePermission`, Mongo connect helper (DNS_SERVERS logic moved here), OpenTelemetry bootstrap (off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set).
- Messaging: `RabbitClient` (confirm channel, topic exchange `nexus.events`, per-consumer quorum queue + `.retry` (TTL) + `.dlq`, manual ack, prefetch, reconnect with re-subscription, drain on close, legacy-queue drain), transactional outbox + multi-replica-safe relay, inbox (transactional and non-transactional), versioned envelope, event contracts (`packages/common/src/events`).
- All 5 backends migrated: shared middleware/auth/logging/metrics/health/shutdown; types re-export `UserRole`/`AuthUser` from common; `src/instrument.ts` loaded first; `src/platform.ts` per service.
- transaction: writes `transaction.completed` v1 (amountMinor) to the outbox inside the posting transaction; relay runs when `RABBITMQ_URL`/`RABBIT_URL` is set.
- admin: audit + tasks moved to `nexus.admin.audit` / `nexus.admin.tasks` with retry/DLQ and inbox; all admin events and queued tasks go through the outbox; legacy `admin.audit` (unbound from `#`) and `admin.tasks` are drained; axios clients forward `x-correlation-id`.
- gateway: correlation/metrics/health/shutdown, JSON 502/504 on upstream failure, no envelope rewriting.
- Dockerfiles: build from repo root (`docker build -f apps/backend/services/<svc>/Dockerfile -t nexus/<svc>-service .`), root `.dockerignore`, per-service `.dockerignore` removed.
- k8s: probes → `/health/live` (startup, liveness) and `/health/ready` (readiness); `SHUTDOWN_DELAY_MS=5000`, `LOG_LEVEL` in ConfigMap; transaction gets `RABBITMQ_URL`.
- Docs: `docs/RABBITMQ_EVENTS.md`, `docs/API_DOCUMENTATION.md`.

**Verified**
- `npm run typecheck` (all 6 workspaces) clean. `npm test`: 29/29 unit tests pass (envelope/contracts, redaction, HTTP pipeline, error mapping, validation, health, metrics labels, JWT HS256/RS256/alg-confusion, roles/permissions).
- Each service's app loads with its real `.env` and serves `/health/live` 200, `/health/ready` 503 when the DB is not connected, JSON 404 envelope, unchanged 401 messages, `/metrics`.
- `npm ci --workspace=<svc>` (as the Dockerfiles run it) simulated for transaction and gateway: installs common's deps, tsx and peer mongoose; does not pull other services' deps.
- `kubectl kustomize k8s` renders 26 objects.

**Not verified / to do**
- `npm run test:integration` (outbox → relay → consumer, inbox de-dup, retry, DLQ, poison, drain on close, legacy drain, broker restart) is written (`packages/common/test/integration`) but **not run**: Docker Desktop's engine hangs on every container start (even `docker run --rm mongo:7 echo`). Containers `nexus-it-rabbit` / `nexus-it-mongo` are stuck in "Created" and could not be removed; remove them after restarting Docker Desktop. Run instructions are at the top of the test file.
- Docker images not built (same cause).
- Services not started against the live Atlas/CloudAMQP on purpose: the admin service would create the new queues and unbind/drain `admin.audit` on the real broker.
- The local `transaction/.env` has no `RABBIT_URL`: transaction events accumulate in its outbox locally until one is added.
- Rolling-upgrade note: while old admin pods still run, their old-format events reach `nexus.admin.audit` and are dead-lettered as invalid envelopes (audit rows for those few actions are missing).

## Performance pass (2026-12-05, outside the phase plan)
**Delivered**
- `@nexus/common`: Redis cache (`src/cache/redis.ts`, ioredis; fail-open, 500 ms command timeout, no offline queue, single-flight, version-namespace invalidation, Redis fixed-window rate limiter, non-critical readiness check) and shared keys/TTLs/invalidation helpers (`src/cache/keys.ts`); pagination helpers (`src/http/pagination.ts`, offset + `_id` keyset cursor); optional gzip in `createServiceApp` (`compress`, gateway only).
- Gateway: Redis rate limiting (`src/rateLimit.ts`), gzip, `Cache-Control: no-store` on `/api`.
- Services: cursor-paged + cached history (transaction), cached account list and display balances (account), paged + cached request queue and new `/requests/stats` (account, proxied by admin), cached user/employee lists (auth), cursor-paged audit logs (admin). Invalidation after every posting, account decision and user change.
- Indexes: transactions `{fromAccount:1,_id:-1}` + `{toAccount:1,_id:-1}` (replace single-field ones); ledger covering `{account:1,type:1,amount:1}` (replaces `account`); accounts `{status:1,createdAt:-1}`, `{createdAt:-1}`; users `{role,status,createdAt}`, `{role,createdAt}`, `{createdAt}`. Mongoose creates new indexes at startup but does **not** drop the old single-field ones in Atlas; drop them by hand once the new ones are built.
- Frontends: TanStack Query v5 (stale-while-revalidate, targeted invalidation, cache cleared on login/logout); "Load more" history and audit trail; paged request queue; dashboard KPIs from `/stats` and server totals; vendor chunk splitting; nginx gzip + immutable `/assets` caching.
- k8s: in-cluster `redis.yml` (cache only, 128 MB LRU, no persistence), `REDIS_*` + rate-limit keys in the ConfigMap, `REDIS_PASSWORD` in `nexus-secrets`.
- Docs: "Pagination, caching and rate limiting" section in `docs/API_DOCUMENTATION.md`.

**Verified**: `npm run typecheck` clean; `npm test` 34/34 (new: pagination, cache fail-open); live checks against a local Redis (single-flight, hit, version bump, balance delete, rate limit); both frontends typecheck and build.

**Open**: the Redis Cloud host given by the user (`*.db.redis.io`) does not resolve (NXDOMAIN on 8.8.8.8 and 1.1.1.1); its credentials are in the local `.env` files only. Its password was shared in chat and should be rotated.

## Decisions log
Confirmed by the user on 2026-12-04:
- **D1/D2/D4:** the ledger stays **inside the transaction service** (no separate Ledger service). It keeps stored balances and does one local Mongo transaction per posting. The account service stops reading the ledger.
- **D3:** amounts move to integer paise. A one-off migration with dry-run and reconciliation is approved.
- **D7:** JWT moves from HS256 to RS256. A one-time logout of all users is accepted.
- **D5:** new services are **notification** and **user/KYC**. Employee, audit and reports stay in admin. *(The user also chose "as recommended" for services, which listed a ledger service; the explicit D1 answer takes precedence.)*
- **Pacing:** do Phase A, then pause for review.
- **Phase A detail:** while the shared HS256 secret still exists, the admin consumer mints a short-lived token per async task instead of carrying the user's bearer token in the message. This is replaced by service credentials in D7.
- **Phase B detail:** the envelope middleware adds `success`/`correlationId`/`error` to legacy bodies but does not copy them into `data` (no payload doubling); endpoints move to `data` with their frontend in Phase F.
- **Phase B detail:** admin events and tasks use the outbox even without a local state change, so they survive broker outages; decision-async now returns 202 while the broker is down.
- **Phase A detail:** `DNS_SERVERS` env var. Unset keeps the previous public resolvers, so the local Atlas SRV lookup keeps working. `system` disables the override (used in k8s).

## Open issues carried forward
- The local `.env` files contain live Atlas/CloudAMQP credentials and JWT secrets. They should be rotated before any shared deployment.
- The uncommitted working-tree changes (Dockerfile CMD edits, `k8s/`) predate this work and were left as found.
