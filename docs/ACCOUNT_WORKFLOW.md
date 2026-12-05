# Account workflow

## Customer request

1. The customer frontend posts `POST /api/account` (or `/request`) with a required picture and optional type/branch/currency.
2. Gateway and account service authenticate the customer and validate the body.
3. `requestAccount` rejects an existing `PENDING` or `ACTIVE` account of the same type for the user.
4. `account-service` creates an account with `PENDING` status. Account number is not assigned yet.
5. `invalidateAccountChange` drops the user's account-list cache and bumps the staff request namespace.

## Staff queue

Employees and managers can list the request queue and status counts. The account service uses offset pagination and Redis versioned caching. Default status is `PENDING`; `ALL`, `ACTIVE`, `FROZEN`, `CLOSED`, and `REJECTED` are supported by the controller.

## Approval

Only managers can approve. The update predicate includes `_id`, `status: PENDING`, and `systemAccount != true`. It atomically sets `ACTIVE`, generates a random 10-digit suffix under `NXBK`, and stores approver/timestamp metadata. A unique sparse index on `assignedAccountNumber` prevents a collision; the controller retries up to five times on a duplicate number. If another manager already decided the request, the guarded update matches nothing and the service returns the current state rather than issuing another number.

Approval is a local account-database update. The admin service's synchronous path records a separate audit event after the account call. The asynchronous path records a command in the admin outbox; its consumer calls the account service, then records an async audit event.

## Rejection

Only managers can reject. The same pending-state guard prevents a second decision. The controller stores `REJECTED`, reason (default `Rejected by admin`), rejecting manager, and timestamp, then invalidates account/request caches.

## System vault

The manager-only system-account endpoint creates one active current account with `systemAccount: true`, or returns the existing one. The transaction service uses this account as the source side of a staff cash deposit. The source account is never exposed as a customer account through `findNonSystemByIdentifier`.

## Balance behavior

The account service's `cachedBalance` reads the ledger collection through an aggregation: credits minus debits, rounded to two decimals. The Redis entry has a 60-second TTL and is deleted after postings. Transaction decisions never use this cache; transfer balance checks aggregate inside the write transaction.

## Status management boundary

The schema accepts `FROZEN` and `CLOSED`, but no reviewed controller exposes a freeze/close endpoint. Account status transitions that are present in code are request creation, approval, and rejection.
