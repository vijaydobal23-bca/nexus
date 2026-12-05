# System design

## Design goals reflected in the code

The implementation prioritizes service isolation, safe money posting, defense-in-depth, observability, and graceful degradation of optional infrastructure. A transfer is not a distributed Saga: it is a local transaction over the transaction service's MongoDB data and its outbox record.

## Core state transitions

```mermaid
stateDiagram-v2
  [*] --> PENDING: customer account request
  PENDING --> ACTIVE: manager approval + unique account number
  PENDING --> REJECTED: manager rejection
  ACTIVE --> FROZEN: status value supported by schema
  ACTIVE --> CLOSED: status value supported by schema
  ACTIVE --> ACTIVE: transfer/deposit ledger posting
```

The source contains status values `PENDING`, `ACTIVE`, `FROZEN`, `CLOSED`, and `REJECTED`. There is no API in the reviewed route set that changes an account to `FROZEN` or `CLOSED`; those values are modeled and validated but not exposed by a controller.

## Consistency model

Money decisions use a fresh ledger aggregation inside a MongoDB session. Redis balances are explicitly display-only. The transfer transaction writes:

1. a sender-account write intended to serialize concurrent senders;
2. a debit ledger row;
3. a credit ledger row;
4. a `COMPLETED` transaction row;
5. a `transaction.completed` outbox row;
6. a commit.

If any step fails, the session is aborted. Failed attempts are recorded separately outside that aborted transaction when possible. A duplicate idempotency key returns the existing transaction rather than posting a second one.

## Ownership and authorization

The gateway applies coarse roles, then each service verifies the token and performs domain checks. Account identifiers may be a Mongo ObjectId, user ID, or assigned bank account number. Customer account and transaction history handlers check ownership; staff roles can inspect customer accounts; manager-only operations are enforced in service controllers.

## Dependency behavior

- MongoDB is critical for auth, account, transaction, and admin readiness.
- Redis is non-critical and fail-open.
- RabbitMQ is non-critical for transaction and admin services because the outbox buffers events. The admin service starts its broker consumer in the background.
- Admin HTTP orchestration uses 10-second Axios timeouts and returns upstream status bodies where available; an unreachable upstream becomes HTTP 503.
- Gateway upstream proxying defaults to 15 seconds and maps errors to 502/504.

## Data flow boundaries

```mermaid
flowchart TB
  UI[React UI] -->|cookies / JSON| EDGE[Gateway checks]
  EDGE -->|HTTP + correlation ID| AUTH[Auth]
  EDGE -->|HTTP + correlation ID| ACCOUNT[Account]
  EDGE -->|HTTP + correlation ID| TXN[Transaction]
  EDGE -->|HTTP + correlation ID| ADMIN[Admin]
  ADMIN -->|Axios + forwarded access token| AUTH
  ADMIN -->|Axios + forwarded access token| ACCOUNT
  ADMIN -->|Axios + forwarded access token| TXN
  TXN -->|Mongo session| TXDB[(Transactions + ledger + outbox)]
  ACCOUNT --> ADB[(Accounts)]
  AUTH --> UDB[(Users)]
  ADMIN --> LDB[(Audit logs + inbox)]
  TXN -. event relay .-> RMQ[RabbitMQ]
  ADMIN -. audit/task relay .-> RMQ
  RMQ -. consumer .-> ADMIN
```

## What the design does not guarantee

The code does not establish global atomicity across auth/account/admin/transaction databases. It also does not guarantee event order, exactly-once delivery at the broker, durable Redis state, or a proven capacity level. The inbox gives exactly-once effects only for the transactional MongoDB handler path when the consumer writes the inbox record and domain write in the same transaction.
