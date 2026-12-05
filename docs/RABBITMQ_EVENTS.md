# RabbitMQ events

Status: Phase B (2026-12-04). Code: `packages/common/src/messaging`, contracts in `packages/common/src/events/index.ts`.

## Topology

```
producers ──(outbox → relay, publisher confirms)──► nexus.events (topic, durable)
                                                        │ routing key = event type
                                                        ▼
                         <queue> (quorum, DLX → <queue>.dlq)
                           │ handler fails, attempts left          │ handler fails, no attempts left,
                           ▼                                       │ non-retryable, or invalid message
                         <queue>.retry (classic, TTL = retry delay) ▼
                           └──TTL expires──► <queue>            <queue>.dlq (quorum)
```

| Queue | Owner | Bindings | Attempts | Retry delay |
|---|---|---|---|---|
| `nexus.admin.audit` | admin | `#` (every event) | 5 | 10 s |
| `nexus.admin.tasks` | admin | `admin.task.#` | 5 | 10 s |

Each consumer queue has `<queue>.retry` and `<queue>.dlq`. The retry delay is the retry queue's
`x-message-ttl`: to change it for an existing queue, delete `<queue>.retry` first (RabbitMQ refuses
to redeclare a queue with different arguments).

Main and DLQ queues are quorum queues (`RABBITMQ_QUEUE_TYPE=classic` switches to classic, e.g. for
a broker that does not support quorum queues).

## Delivery guarantees

| Concern | Mechanism |
|---|---|
| Event lost if the service crashes after the DB commit | **Transactional outbox**: the event is written to `outbox_events` in the same MongoDB transaction as the state change. The relay publishes it later. |
| Event published for a change that rolled back | Impossible: outbox rows only exist for committed transactions. |
| Broker down | Events wait in the outbox (`outbox_pending_events` gauge); the relay retries with backoff (1 s … 60 s) and flushes on reconnect. The service stays ready. |
| Broker accepted the message? | Publisher confirms: a row is marked `PUBLISHED` only after the broker confirms. |
| Duplicates (relay crash after confirm, consumer crash before ack) | At-least-once delivery. **Inbox** (`inbox_messages`, unique `consumer:eventId`) skips events already processed. |
| Transient handler failure | Retried via `<queue>.retry` up to the attempt limit. |
| Permanent failure / poison message | Dead-lettered to `<queue>.dlq` with headers `x-error`, `x-attempts`, `x-failed-at`, `x-original-routing-key`. |
| Connection loss | Automatic reconnect with exponential backoff and jitter (1 s … 30 s); consumers are re-subscribed. |
| Shutdown | Consumers are cancelled, in-flight handlers finish (up to 10 s), then the connection closes. |
| Several replicas | Each relay instance claims an outbox row with an atomic lease (`lockedUntil`) before publishing. |
| Ordering | **Not guaranteed.** Consumers must not depend on event order. |

Retention: published outbox rows are deleted after 7 days, inbox rows after 30 days (TTL indexes).
MongoDB transactions require a replica set (Atlas, or a single-node replica set locally).

## Envelope (version 1)

```json
{
  "id": "0b6f0e5c-6f34-4c43-9d2e-2f3d2b7b8a11",
  "type": "transaction.completed",
  "version": 1,
  "occurredAt": "2026-12-04T10:15:30.123Z",
  "producer": "transaction-service",
  "correlationId": "5d1c…",
  "subject": "65a1b2c3d4e5f6a7b8c9d0e1",
  "actor": { "id": "65a1…", "role": "user" },
  "data": { }
}
```

- `id` is a UUID, also sent as the AMQP `message-id`; consumers de-duplicate on it.
- `type` is the routing key. `version` is also sent as the `x-event-version` header.
- `correlationId` is the HTTP request's `x-correlation-id`, so one id joins logs across services.
- `subject` is the entity the event is about; `actor` is the person who caused it (absent for system events).
- Producers validate `data` against the contract before storing it; consumers validate on receipt.
  An invalid known event is dead-lettered, not retried.

### Versioning rules

- Adding an **optional** field to `data` is allowed within a version.
- Removing or renaming a field, or changing its type or meaning, requires a **new version** of the
  same type. Producers publish both versions until every consumer handles the new one.
- Events carry ids, not personal data (no account numbers, emails or names).

## Events

| Type | v | Producer | Subject | Data |
|---|---|---|---|---|
| `transaction.completed` | 1 | transaction | transaction id | `transactionId`, `reference`, `kind` (TRANSFER/DEPOSIT), `fromAccountId`, `toAccountId`, `amountMinor` (integer paise), `currency` ("INR"), `initiatedBy`, `targetUserId?` |
| `admin.employee.created` | 1 | admin | employee id | `employeeId?`, `role?`, `mode` |
| `admin.employee.deleted` | 1 | admin | employee id | `employeeId`, `mode` (the employee is soft-disabled) |
| `admin.system_account.initialized` | 1 | admin | account id | `accountId?`, `mode` |
| `admin.account.approved` | 1 | admin | account id | `accountId`, `status?`, `mode` |
| `admin.account.rejected` | 1 | admin | account id | `accountId`, `status?`, `reason?`, `mode` |
| `employee.deposit.completed` | 1 | admin | account id | `transactionReference?`, `toAccountId?`, `amount` (rupees), `mode` |
| `admin.task.approve_account` | 1 | admin | account id | `accountId` (command for `nexus.admin.tasks`) |
| `admin.task.reject_account` | 1 | admin | account id | `accountId`, `reason?` (command) |

`mode` is `sync` (direct API call) or `async` (executed by the task consumer).

Task messages carry no credentials. The task consumer re-checks that the actor is an admin and
calls the account service with a 60-second token minted for that actor (interim, until service
credentials replace the shared HS256 secret in plan D7).

## Migration from the pre-envelope queues

Versions before Phase B used `admin.audit` (bound to `#`) and `admin.tasks` with an unversioned JSON
format. On startup the admin service, if those queues exist:

1. removes the `#` binding from `admin.audit`, so it stops receiving new events;
2. drains both queues with the old message formats (audit rows are written; approve/reject tasks
   are executed; old `CREATE_EMPLOYEE` tasks, which carried a plaintext password, are discarded
   without logging their content). A legacy message that fails is dropped and logged: these queues
   have no DLQ.

Once both show 0 messages in the management UI, delete them.

## Operations

- **Inspect a dead letter**: management UI → queue `<queue>.dlq` → Get messages. Headers say why.
- **Replay**: after fixing the cause, move messages from `<queue>.dlq` back to `<queue>` with the
  shovel plugin or "Move messages" in the UI. Replays are safe: the inbox skips events already
  processed.
- **Metrics** (`/metrics` on each service): `messaging_published_total{outcome}`,
  `messaging_consumed_total{queue,outcome}` (ack, retry, dead_letter, duplicate, dropped),
  `messaging_handler_duration_seconds`, `outbox_pending_events`, `outbox_oldest_pending_age_seconds`.
  Alert on DLQ depth > 0 and on the oldest pending outbox event older than a few minutes (Phase I).
# Legacy documentation pointer

Use [RABBITMQ.md](RABBITMQ.md) for the current RabbitMQ topology, contracts, retry/DLQ behavior, outbox, inbox, and migration notes.
