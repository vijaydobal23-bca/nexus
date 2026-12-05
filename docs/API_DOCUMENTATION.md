# API documentation

All public paths below are reached through the gateway at `/api`. The service route prefixes are included in the effective path. Bodies are JSON; the gateway rejects non-JSON request bodies with 415 and defaults to a 200 KB proxy body cap. Backend services apply a 100 KB parser cap and route-level Zod validation.

## Authentication

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Create a customer user |
| POST | `/api/auth/login` | Public | Issue access and refresh cookies |
| POST | `/api/auth/refresh` | Public with refresh cookie | Rotate refresh/access cookies |
| POST | `/api/auth/logout` | Public | Revoke the presented refresh session |
| GET | `/api/auth/me` | Authenticated | Return the current user |
| POST | `/api/auth/create-employee` | Manager | Compatibility path for staff creation |
| POST | `/api/auth/admin/create-employee` | Manager | Create staff credential |
| POST | `/api/auth/admin/employees` | Manager | Alias for staff creation |
| GET | `/api/auth/admin/employees` | Manager | Paginated staff list |
| GET | `/api/auth/admin/users` | Manager | Paginated user list |
| DELETE | `/api/auth/admin/employees/:id` | Manager | Soft-disable staff account |

Registration and staff creation require a password of 8–72 UTF-8 bytes containing a letter and a number. Login validates only presence/length so old accounts are not rejected by a new policy.

## Account management

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/account` | Customer | Request an account |
| POST | `/api/account/request` | Customer | Alias for account request |
| GET | `/api/account` | Authenticated | List own accounts and display balances |
| GET | `/api/account/my-accounts` | Authenticated | Alias for own accounts |
| GET | `/api/account/:identifier` | Owner or staff | Account by ObjectId, user ID, or assigned number |
| GET | `/api/account/:identifier/balance` | Owner or staff | Display ledger balance |
| GET | `/api/account/admin/requests` | Employee/manager | Paginated account request queue |
| GET | `/api/account/admin/requests/stats` | Employee/manager | Counts by account status |
| POST | `/api/account/admin/system-account` | Manager | Initialize system vault |
| PATCH | `/api/account/admin/requests/:id/approve` | Manager | Guarded pending-to-active approval |
| PATCH | `/api/account/admin/requests/:id/reject` | Manager | Guarded pending-to-rejected decision |

Account request body: `picture` is required; `accountType` defaults to `SAVINGS` and may be `SAVINGS` or `CURRENT`; `branch` and `currency` are optional. The account model defaults currency to INR, branch to Main Branch, and IFSC to `NXBK0000101`.

## Transactions

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/transaction` | Customer | Transfer alias |
| POST | `/api/transaction/transfer` | Customer | Transfer between active non-system accounts |
| POST | `/api/transaction/deposit` | Employee/manager | Staff cash deposit |
| POST | `/api/transaction/system/initial-funds` | Employee/manager | Deposit alias |
| GET | `/api/transaction` | Authenticated | Own transaction history |
| GET | `/api/transaction/my-transactions` | Authenticated | History alias with cursor pagination |
| GET | `/api/transaction/:id` | Authenticated | Participant/staff transaction lookup |

Transfer body: `toAccount`, `amount`, `idempotencyKey`, optional `fromAccount`, optional `note`. Amounts are normalized to two decimal places and must be at least 0.01; the schema caps them at 1,000,000,000. Deposit body additionally requires `cashConfirmed: true`.

History supports `limit`, an opaque base64url cursor, and `direction=ALL|CREDIT|DEBIT`. The service uses keyset pagination over Mongo ObjectId order.

## Admin/employee orchestration

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/admin/create-employee` | Manager | Create staff through auth service |
| POST | `/api/admin/employees` | Manager | Staff creation alias |
| POST | `/api/admin/employees/async` | Manager | Compatibility path; currently synchronous |
| GET | `/api/admin/employees` | Manager | Staff list via auth service |
| GET | `/api/admin/users` | Manager | User list via auth service |
| DELETE | `/api/admin/employees/:id` | Manager | Soft-disable via auth service |
| POST | `/api/admin/system-account` | Manager | Initialize vault through account service |
| GET | `/api/admin/account-requests` | Manager | Account queue via account service |
| GET | `/api/admin/account-requests/stats` | Manager | Queue counts |
| PATCH | `/api/admin/account-requests/:id/approve` | Manager | Synchronous approval |
| PATCH | `/api/admin/account-requests/:id/reject` | Manager | Synchronous rejection |
| POST | `/api/admin/account-requests/:id/decision-async` | Manager | Queue approval/rejection command; returns 202 |
| GET | `/api/admin/audit-logs` | Manager | Cursor-paginated audit log |
| GET | `/api/admin/employee/account-requests` | Staff | Employee queue view |
| GET | `/api/admin/employee/account-requests/stats` | Staff | Queue counts |
| GET | `/api/admin/employee/accounts/:identifier` | Staff | Customer account lookup |
| GET | `/api/admin/employee/accounts/:identifier/balance` | Staff | Customer balance lookup |
| POST | `/api/admin/employee/deposit` | Staff | Deposit proxy |

## Response and error behavior

The common service middleware adds `success` and `correlationId`, and adds an `error` object to failure bodies while preserving legacy top-level fields. The gateway disables this wrapping and passes upstream responses through. The common error handler hides unexpected 5xx messages; several legacy controllers still construct their own `{ message }` bodies, which are then normalized by the envelope middleware.

Common status classes are 400 validation/bad request, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict, 429 rate limited, 502 bad gateway, 503 unavailable, and 504 gateway timeout.

## Not an API

The employee UI's withdrawal screen is not backed by a route in the reviewed source. There is no customer withdrawal endpoint either. This is a missing feature, not a documented capability.
