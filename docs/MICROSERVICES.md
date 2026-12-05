# Microservices and repository structure

## Repository map

```text
apps/
  backend/
    api-gateway/
    services/auth/
    services/account/
    services/transaction/
    services/admin/
  frontend/
    customer-app/
    employee-app/
packages/common/
k8s/
deploy/aws/
docs/
```

## Backend services

### API gateway

`apps/backend/api-gateway/src/app.ts` declares four proxy targets: `/api/auth`, `/api/account`, `/api/transaction`, and `/api/admin`. It uses `express-http-proxy`, a configurable body cap (`MAX_REQUEST_BODY`, default `200kb`), a configurable upstream timeout (`UPSTREAM_TIMEOUT_MS`, default 15 seconds), compression for external clients, and JSON 502/504 errors.

### Auth service

`auth.controller.ts` implements register, login, refresh, logout, and `me`. `admin.controller.ts` implements staff creation, staff/user lists, and soft disable. `user.model.ts` stores bcrypt-hashed passwords, role/status fields, and a hashed refresh token. Default roles are `user`, `employee`, and `manager`.

### Account service

`account.controller.ts` handles customer account requests and customer reads. `admin.controller.ts` handles staff queues, counts, manager decisions, and system-vault initialization. `account.model.ts` owns account metadata and display-only ledger balance helpers.

### Transaction service

`transaction.controller.ts` handles transfers, deposits, cursor-paginated history, and transaction lookup. `transaction.model.ts` owns transaction records; `ledger.model.ts` owns immutable debit/credit rows. `messaging/events.ts` owns the transaction outbox relay.

### Admin service

`admin.controller.ts` is an orchestration layer. It forwards employee, account, system-account, and deposit actions to other services and records audit events. `admin.consumer.ts` consumes all versioned events for audit logs and `admin.task.*` commands for async account decisions. `auditLog.model.ts` owns the admin database's audit collection.

## Frontend applications

Both frontends are Vite/React applications served by unprivileged nginx. They use Axios with `withCredentials: true`, a shared refresh-on-401 interceptor, and TanStack Query for client caching. The customer application exposes authentication, account requests, balances, transfers, history, and browser-local beneficiaries. The employee application exposes staff login, account requests, customer lookup, deposits, employee management, audit logs, and a withdrawals route; the backend withdrawal API is absent.

## Shared package

The common package provides:

- `createServiceApp` and lifecycle helpers;
- safe query parsing, body limits, body sanitization, Zod validation, error handling;
- correlation context, Pino redaction, Prometheus metrics, and optional OpenTelemetry;
- Mongo connection/health helpers;
- Redis cache/rate-limit helpers;
- JWT verification and role/permission middleware;
- RabbitMQ client, event envelopes, event contracts, outbox relay, inbox processing, and messaging errors.

## Service package status

Each backend service has `dev`, `start`, and `typecheck` scripts. Service `test` scripts are placeholders that exit with “no test specified”; the actual automated tests are in `packages/common/test`.
