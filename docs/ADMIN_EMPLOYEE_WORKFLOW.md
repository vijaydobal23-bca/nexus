# Admin and employee workflows

## Manager login

The employee app uses the same auth login endpoint. The frontend rejects a successful login response unless the returned role is `employee` or `manager`. Backend route middleware independently enforces the role, so UI filtering is not the security boundary.

## Employee creation

The manager calls the admin service, which synchronously calls auth-service with the manager access token forwarded as both Bearer and cookie credentials. Auth creates a new user, validates the staff role, hashes the password through the user pre-save hook, and refuses to overwrite an existing email. Admin then enqueues `admin.employee.created` for audit. `/employees/async` is retained as a compatibility endpoint but aliases the synchronous handler; it does not enqueue a credential-bearing task.

## Employee management

Managers can list staff/users with page/limit filters, role/search filters for users, and soft-disable staff by ID. Disabling sets `DISABLED`, records who/when, unsets the refresh hash, bumps the user-list cache, and prevents future login/refresh. Existing access tokens are not blacklisted immediately.

## Account approval and rejection

The admin service offers synchronous proxy endpoints and an async decision endpoint. Synchronous calls wait for account-service and then emit an audit event. Async calls store a credential-free command with account ID, decision, optional reason, and actor metadata in the outbox; the admin consumer later mints a 60-second actor token and calls the guarded account endpoint.

The task consumer treats most 4xx responses as non-retryable and dead-letters them. An already-applied target state is treated as successful, which makes the guarded state transition safe under redelivery. Network/5xx errors are retried.

## Cash deposit

Employees and managers can look up an account/balance and call the deposit proxy. The admin service forwards the access token to transaction-service. Transaction-service performs the local double-entry posting and returns the transaction/balance. Admin emits a staff-action audit event. There is no withdrawal implementation in the backend route set.

## Audit monitoring

The admin audit queue binds to `#` and writes one audit row per versioned event. Known contracts are validated; unknown events are still accepted for audit. The inbox transaction records `(consumer,eventId)` and the audit write together, so duplicate delivery does not create a second audit row. Audit logs are manager-only, cursor-paginated, and cached for 15 seconds.
