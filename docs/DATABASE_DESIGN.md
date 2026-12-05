# Database design

## Ownership

| Database URI | Service | Main collections/models |
|---|---|---|
| `AUTH_MONGO_URI` | auth | `User` |
| `ACCOUNT_MONGO_URI` | account | `Account` |
| `TRANSACTION_MONGO_URI` | transaction | `Account`, `transaction`, `leger`, `OutboxEvent` |
| `ADMIN_MONGO_URI` | admin | `AuditLog`, `OutboxEvent`, `InboxMessage` |

MongoDB connections use a configurable server-selection timeout (15 seconds default), max pool size 20, connection/reconnection logging, and a critical readiness check. MongoDB transactions require a replica set; Atlas satisfies this, and local development needs a replica-set-capable deployment.

## User model

`User` stores email (unique, lowercased), name, bcrypt password (select false), role, status, disabled metadata, creator ID, hashed refresh token (select false), and timestamps. Indexes support staff/user list filters and newest-first pagination: `(role,status,createdAt)`, `(role,createdAt)`, and `createdAt`.

## Account model

`Account` stores user reference, picture, optional unique sparse assigned account number, type, branch, IFSC, status, system-account flag, approval/rejection metadata, currency, and timestamps. Indexes support user/status lookup, status/newest request queues, and all-request newest-first listing. Assigned numbers are generated only on approval.

## Transaction and ledger model

The transaction record links `fromAccount` and `toAccount`, status (`PENDING`, `COMPLETED`, `FAILED`, `REVERSED`), amount, idempotency key, reference, type (`TRANSFER`/`DEPOSIT`), initiator/target user, cash confirmation, note, and failure reason. Its idempotency key is unique. History indexes are `(fromAccount,_id desc)` and `(toAccount,_id desc)`.

`leger` (the model and collection name use the source spelling) stores immutable account/transaction/type/amount rows. The `(account,type,amount)` covering index supports balance aggregation. Middleware rejects update/delete/replace operations. A transfer writes one DEBIT and one CREDIT row; a deposit debits the system vault and credits the customer.

## Messaging collections

- `outbox_events`: pending/published event payload, routing key, attempt count, next attempt, lease, and error. Pending-claim index supports relays; published rows expire after seven days.
- `inbox_messages`: unique consumer/event ID, type, processed timestamp. TTL removes rows after 30 days.
- `AuditLog`: event metadata, actor, target, payload, source, and timestamps. Sparse unique `eventId` and indexes on event/correlation/actor/target/createdAt support audit queries.

## Query and pagination strategy

Admin queues use bounded offset pagination, max 100 per page, because totals and page counts are useful. Transactions and audit logs use cursor pagination based on ObjectId order and `limit + 1`, avoiding deep `skip` scans. Inputs are validated and cursors are base64url-wrapped ObjectIds.

## Data integrity observations

The money write path uses MongoDB sessions for ledger/transaction/outbox consistency. Account approval uses a guarded state update and unique account number. There is no foreign-key enforcement across service databases, no database migration framework, and no backup/restore manifest in this repository. Backup, retention, encryption-at-rest, and operational index monitoring remain deployment responsibilities.
