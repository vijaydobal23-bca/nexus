# Transaction workflow

## Transfer lifecycle

```mermaid
sequenceDiagram
  participant U as Customer
  participant G as API gateway
  participant T as transaction-service
  participant M as MongoDB transaction DB
  participant R as Redis
  participant Q as RabbitMQ
  U->>G: POST /api/transaction/transfer + idempotencyKey
  G->>T: Authenticated JSON request
  T->>M: Resolve owned sender and active receiver
  T->>M: Find existing idempotency key
  alt duplicate
    T-->>U: Existing transaction / duplicate=true
  else new intent
    T->>M: Start session and write-lock sender
    T->>M: Aggregate fresh sender ledger balance
    alt insufficient
      T->>M: Abort session; record FAILED attempt
      T-->>U: 400 insufficient balance
    else sufficient
      T->>M: Debit ledger + credit ledger
      T->>M: COMPLETED transaction + outbox event
      T->>M: Commit
      T->>R: Delete display balances, bump history versions
      T->>Q: Relay outbox asynchronously
      T-->>U: 200 completed + balance
    end
  end
```

## Validation and account checks

The customer must supply `toAccount`, a positive amount with at most two decimals, and an 8–100-character idempotency key. The sender may be selected by account ObjectId or defaults to the user's first non-system, non-rejected account. The controller verifies sender ownership and `ACTIVE` status, resolves the receiver by ObjectId/user ID/assigned number, verifies receiver status, and rejects self-transfers.

## Atomic posting

Inside one MongoDB session, the controller increments the sender's version field as a write-lock signal, reads the sender ledger balance using the same session, creates the transaction and two immutable ledger entries, marks the transaction `COMPLETED`, and creates `transaction.completed` in `outbox_events` using the same session. Commit makes all of those records visible together. Abort rolls them back together.

This is local atomicity, not a distributed transaction. The transaction service's account model points at account documents in its own MongoDB database; there is no HTTP call to account-service during the posting itself.

## Double-spend and concurrency controls

- Account write-locking and MongoDB write-conflict detection serialize competing writes to a sender account.
- The fresh balance aggregation is inside the session, so a cached display balance cannot authorize a transfer.
- A unique `idempotencyKey` index prevents a concurrent duplicate intent from creating two completed transactions; duplicate-key handling returns the winning transaction.
- A transfer conflict is aborted, a failed attempt may be recorded, and HTTP 409 asks the caller to retry. The code does not loop and retry the MongoDB transaction automatically.

## Deposits

Staff use `/api/transaction/deposit` or `/system/initial-funds`. The controller requires manager/employee role, `cashConfirmed: true`, an active customer account, and an initialized system vault. It writes a DEPOSIT transaction, a debit from the vault, a credit to the customer, and a transaction-completed outbox event in one session. The admin service separately records `employee.deposit.completed` as an audit event.

## Failed operations

Insufficient balance aborts the session and records a `FAILED` transfer with the original idempotency key. Other transfer exceptions abort and record a failed attempt with a suffixed key to avoid collision with the original intent. Duplicate requests return `COMPLETED`, `PENDING`, `FAILED`, or `REVERSED` responses according to the stored status. No controller currently creates `REVERSED` records or implements a reversal endpoint.

## History and visibility

History resolves the user's non-system accounts, queries transactions where the user is sender or receiver, and uses cursor pagination with `{fromAccount,_id}` and `{toAccount,_id}` indexes. The `direction` field is derived from the user's account set. Transaction lookup returns only participant-visible rows or staff-visible rows; the exact controller uses role/participant checks.

## Consistency conclusion

The code supports atomic local debit/credit plus outbox commit, idempotent retries, immutable ledger entries, and conflict detection. It does not implement a Saga, cross-database compensation, withdrawal/reversal, or a distributed lock service.
