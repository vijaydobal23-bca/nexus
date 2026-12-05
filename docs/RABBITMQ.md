# RabbitMQ and queue architecture

## Purpose

RabbitMQ decouples money-posting/audit publication from the request path and provides asynchronous admin decisions. It is not the source of truth for balances. MongoDB outbox records are the durable handoff from a local state change to the broker.

## Topology

The shared `RabbitClient` declares one durable topic exchange, `nexus.events`. Event type is the routing key. Admin declares two durable consumer queues:

| Queue | Owner | Binding | Prefetch | Attempts | Retry delay |
|---|---|---|---:|---:|---:|
| `nexus.admin.audit` | admin-service | `#` | default 10 | 5 | 10 seconds |
| `nexus.admin.tasks` | admin-service | `admin.task.#` | 5 | 5 | 10 seconds |

Each has a `<queue>.retry` classic TTL queue and `<queue>.dlq`. Main/DLQ queue type defaults to quorum and can be switched to classic by `RABBITMQ_QUEUE_TYPE=classic`. Legacy `admin.audit` and `admin.tasks` queues are drained only if they still exist; the old audit catch-all binding is removed.

```mermaid
flowchart LR
  P[transaction/admin producers] --> O[(Mongo outbox_events)]
  O -->|confirmed persistent publish| X[nexus.events topic exchange]
  X -->|#| AQ[nexus.admin.audit]
  X -->|admin.task.#| TQ[nexus.admin.tasks]
  AQ -->|handler failure, attempts left| AR[nexus.admin.audit.retry]
  TQ -->|handler failure, attempts left| TR[nexus.admin.tasks.retry]
  AR -->|TTL 10s| AQ
  TR -->|TTL 10s| TQ
  AQ -->|poison/exhausted| AD[nexus.admin.audit.dlq]
  TQ -->|poison/exhausted| TD[nexus.admin.tasks.dlq]
  AQ --> AL[(Admin audit log + inbox)]
  TQ --> AC[Account service via HTTP]
```

## Event contracts

Implemented contracts in `packages/common/src/events/index.ts` include `transaction.completed`, `admin.employee.created`, `admin.employee.deleted`, `admin.system_account.initialized`, `admin.account.approved`, `admin.account.rejected`, `employee.deposit.completed`, `admin.task.approve_account`, and `admin.task.reject_account`. All are version 1. Amounts in the transaction event are integer INR paise; the employee-deposit audit event carries a number in rupees.

## Reliability mechanisms

- **Publisher confirms:** publish resolves only after broker confirmation; payloads are persistent.
- **Transactional outbox:** transaction state and `transaction.completed` are committed together. Admin audit/task events are stored durably even when RabbitMQ is unavailable, although admin actions do not share a business-state transaction with the event.
- **At-least-once delivery:** a relay crash after broker confirmation can republish.
- **Inbox deduplication:** admin audit writes use `processOnceTransactional`, with a unique `(consumer,eventId)` key and 30-day TTL. Task HTTP side effects use `processOnce`; the account endpoint's guarded state change makes a redelivery of an already applied decision harmless, but a crash between the HTTP side effect and inbox write can replay the call.
- **Retries:** retry publishing preserves the message and adds attempt/error headers. Non-retryable errors skip retries.
- **Dead letters:** malformed envelopes, unsupported task types, exhausted retries, and non-retryable failures go to the queue DLQ. Legacy queues have no DLQ and failed messages are dropped.
- **Reconnect:** the client reconnects with exponential backoff and jitter, then re-subscribes consumers.
- **Shutdown:** consumers are cancelled, in-flight handlers drain up to 10 seconds, and the connection closes.

## Ordering and duplication

Ordering is not guaranteed across relays, replicas, queues, or reconnects. Consumers must rely on entity state guards and idempotent effects. Duplicate broker delivery is expected behavior, not an exceptional condition.

## Operational gaps

RabbitMQ is one replica in Kubernetes and has no PVC in the supplied manifest. The default management image/user setup should be hardened before production. Alerting rules are not provisioned; the useful gauges are `outbox_pending_events`, `outbox_oldest_pending_age_seconds`, `messaging_published_total`, `messaging_consumed_total`, and `messaging_handler_duration_seconds`.
