# Inter-service communication

## Synchronous HTTP

The gateway is the public entry point. `admin-service` also acts as an internal orchestration client using Axios clients for auth, account, and transaction services. It forwards the verified access token as `Authorization: Bearer` and `Cookie: accessToken=...`, and forwards the current correlation ID through an Axios interceptor.

| Caller | Callee | Implemented calls |
|---|---|---|
| Gateway | Auth | All `/api/auth` routes |
| Gateway | Account | All `/api/account` routes |
| Gateway | Transaction | All `/api/transaction` routes |
| Gateway | Admin | All `/api/admin` routes |
| Admin | Auth | Create/list/disable staff and list users |
| Admin | Account | List/stats/approve/reject account requests; initialize vault; account lookup |
| Admin | Transaction | Cash deposit |
| Admin consumer | Account | Async approve/reject decision |

The gateway uses a default 15-second upstream timeout and maps unavailable/timed-out proxies to 502/504. Admin Axios clients use a 10-second timeout and map unavailable upstreams to 503. No circuit breaker or automatic HTTP retry is implemented.

## Asynchronous messaging

Transaction and admin services write versioned events to MongoDB outboxes and relay them to RabbitMQ. Admin consumes every event for audit and consumes `admin.task.#` commands for asynchronous account decisions. Event payloads carry IDs and metadata rather than credentials or account numbers.

## Correlation and context

The common correlation middleware accepts `x-correlation-id` or `x-request-id`, normalizes unsafe values to a UUID, echoes it, and stores it in AsyncLocalStorage. Logs, Axios calls, and event envelopes use that value. RabbitMQ consumers restore the event correlation ID while invoking handlers.

## Service isolation observations

Each service has a separate `connectMongo` startup call and environment-specific URI (`AUTH_MONGO_URI`, `ACCOUNT_MONGO_URI`, `TRANSACTION_MONGO_URI`, `ADMIN_MONGO_URI`). However, `transaction-service` resolves account documents through its own Mongoose model instead of calling account-service. Operationally, the deployed transaction database must contain compatible account data; this is a design dependency worth documenting and testing.

## Failure semantics

- A failed internal HTTP call returns an error to the caller; no distributed rollback is attempted.
- A failed transaction commit rolls back ledger/transaction/outbox state locally.
- A failed event publish leaves the outbox row pending.
- An audit consumer failure retries through RabbitMQ; permanent failures go to its DLQ.
- A failed async account task is retried for transient failures and dead-lettered for non-retryable validation/authorization errors.
