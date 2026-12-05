# API documentation

Status: Phase B (2026-12-04). This file grows as later phases change the APIs; it documents what is
implemented, not what is planned.

## Conventions for every backend service

### Correlation id

Every response carries `x-correlation-id`. Send your own (1–128 characters of `A-Z a-z 0-9 . _ : -`)
to trace a request; otherwise one is generated. `x-request-id` is accepted as a fallback. The id is
forwarded to downstream services, written on every log line and copied into events.

### Response envelope (transition period)

New and migrated endpoints respond with:

```json
{ "success": true, "data": { }, "correlationId": "…" }
```

```json
{
  "success": false,
  "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed", "details": [ ] },
  "message": "Request validation failed",
  "correlationId": "…"
}
```

Existing endpoints keep their **legacy top-level fields unchanged** (e.g. `message`, `balance`,
`transaction`, `accounts`), so the current frontends keep working. On top of them every JSON object
response now also has `success`, `correlationId` and, for errors, `error: { code, message }`. Legacy
bodies are not copied into `data` (that would double every payload); an endpoint moves its payload
into `data` when it is migrated together with its frontend caller (Phase F), at which point its
legacy fields are removed.

### Error codes

| Status | `error.code` |
|---|---|
| 400 | `BAD_REQUEST`, `VALIDATION_ERROR` (with `details: [{ path, message, code }]`), `MALFORMED_JSON` |
| 401 | `UNAUTHENTICATED` (messages unchanged: "Access token missing", "Invalid or expired access token") |
| 403 | `FORBIDDEN` ("Forbidden: insufficient role") |
| 404 | `NOT_FOUND` (also for unknown routes, which used to return an HTML page) |
| 409 | `CONFLICT` |
| 413 | `PAYLOAD_TOO_LARGE` (JSON bodies are limited to 100 kB) |
| 429 | `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR`; internal details are never returned, only logged |
| 502 / 504 | `BAD_GATEWAY` / `GATEWAY_TIMEOUT` (gateway: upstream unreachable or slow) |
| 503 | `SERVICE_UNAVAILABLE` |

### Operational endpoints (not exposed through the ingress)

| Path | Purpose |
|---|---|
| `GET /health/live` | 200 while the process runs. No dependency checks. Kubernetes liveness and startup probe. |
| `GET /health/ready` | 200 when critical dependencies (MongoDB) respond; 503 otherwise and during shutdown. Non-critical checks (RabbitMQ) are reported but do not fail readiness, because events wait in the outbox. |
| `GET /metrics` | Prometheus metrics: `http_request_duration_seconds{method,route,status_code}`, `http_request_errors_total{…,class}`, messaging and outbox metrics, Node.js runtime metrics. All carry a `service` label. |

### Authentication

Unchanged for clients: the `accessToken` cookie or `Authorization: Bearer <token>`. Verification now
lives in `@nexus/common` and pins the algorithm (HS256 today). Setting `JWT_PUBLIC_KEY` (or
`JWT_PUBLIC_KEY_FILE`) switches verification to RS256 (plan D7); `JWT_ISSUER` / `JWT_AUDIENCE` are
checked when set.

## Changes to specific endpoints in Phase B

| Endpoint | Change |
|---|---|
| `POST /api/admin/account-requests/:id/decision-async` | The task is stored in the outbox, so it returns 202 even while RabbitMQ is briefly down (previously 503). Returns 400 for an id that is not an ObjectId. 503 now means the task could not be stored. |
| `GET /api/admin/employees` | Query parameters (`page`, `limit`, `status`) are forwarded to the auth service. |
| Admin endpoints returning `eventQueued` | `eventQueued: true` now means the audit event was durably stored in the outbox (it is published shortly after). |
| Admin audit events | No longer include the employee email or the assigned account number (personal data). The audit log row still records actor, target id and action. |
