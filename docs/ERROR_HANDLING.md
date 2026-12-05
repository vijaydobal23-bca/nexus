# Error handling

## Common pipeline

`@nexus/common` provides typed `AppError` classes, Zod validation errors, a not-found handler, and a central error handler. Response envelopes preserve legacy fields while adding `success`, `error.code`, and `correlationId`. Unexpected 5xx responses expose a generic message and log the underlying error.

## Status mapping

| Status | Typical code | Source behavior |
|---:|---|---|
| 400 | `BAD_REQUEST` / `VALIDATION_ERROR` | Invalid body/query/params, inactive account, insufficient balance |
| 401 | `UNAUTHENTICATED` | Missing/invalid access or refresh token |
| 403 | `FORBIDDEN` | Role, ownership, origin, or scanner denial |
| 404 | `NOT_FOUND` | Unknown route/account/transaction |
| 409 | `CONFLICT` | Concurrent transfer conflict or duplicate business state |
| 413 | `PAYLOAD_TOO_LARGE` | Body cap exceeded |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Non-JSON body at gateway |
| 429 | `RATE_LIMITED` | Gateway or login lockout limit |
| 502 | `BAD_GATEWAY` | Gateway upstream unavailable |
| 503 | `SERVICE_UNAVAILABLE` | Admin upstream unavailable or queue could not be stored |
| 504 | `GATEWAY_TIMEOUT` | Gateway upstream timeout |

## Service-specific handling

Controllers commonly catch errors and return `{ message }` JSON directly; the common envelope normalizes it. Duplicate Mongo keys are translated to duplicate email/account-number/idempotency outcomes where explicitly handled. Axios preserves upstream status/data when the admin service receives a response and returns 503 only when no response exists.

## Transaction errors

Transfers abort a Mongo session on error, detect duplicate-key races, detect write conflicts/transient labels, record a failed attempt where possible, and return 409 or 500. The controller does not retry the transaction itself. Deposits follow the same rollback/failed-record pattern but return 500 for posting failures.

## Error handling gaps

There is no common retry policy for internal HTTP, no circuit breaker, no global error taxonomy across legacy handlers, and no guaranteed failed-attempt record when the failure-record insert itself fails. Recommendations are to standardize error codes, add bounded idempotent retries only for safe transient calls, and alert on recurring 5xx/conflict/dead-letter rates.
