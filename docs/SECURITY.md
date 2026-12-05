# Security model

Defence in depth: every request passes several independent layers, and each
service still protects itself if it is reached directly inside the cluster.

```
Internet ─► ingress-nginx ─► api-gateway ─► service (auth | account | transaction | admin)
            body 1 MB          headers        headers, safe query parsing
            30 rps/IP          scanner block  sanitised JSON body (100 KB)
            50 conn/IP         rate limit +   authenticate (JWT)
                               slow-down      authorize (role) per route
                               CSRF origin    zod validation per route
                               JSON only      ownership checks in controllers
                               JWT + role
                               body 200 KB
```

## 1. Authentication
- Access token: JWT, HS256 today (RS256 when `JWT_PUBLIC_KEY` is set), algorithm pinned on verify (no `alg: none` / alg confusion), claims validated with zod, 15 min lifetime.
- `ACCESS_TOKEN_SECRET_KEY` must be at least 32 characters, or the service refuses to start.
- Tokens live only in `httpOnly`, `SameSite=Strict` cookies. Login and refresh no longer return the token in the JSON body (page scripts cannot read it, so XSS cannot steal it). `Authorization: Bearer` is still accepted for API clients.
- `COOKIE_SECURE=true` adds the `Secure` flag; turn it on wherever TLS terminates (it must stay off for plain-HTTP local runs).
- Refresh tokens: stored hashed, rotated on every use, reuse revokes the session; refresh cookie is scoped to `/api/auth`.
- Login: per-account lockout after 5 failures for 15 minutes (`LOGIN_MAX_FAILURES`, `LOGIN_LOCK_SECONDS`, Redis), per-IP limit of 20 auth requests per minute at the gateway, identical timing for unknown emails and wrong passwords (no user enumeration by timing).
- Passwords: bcrypt; new passwords (register, staff creation) must be 8-72 characters with a letter and a number (bcrypt ignores bytes after 72).

## 2. Authorization
Checked twice: coarsely at the gateway, exactly in each service.

| Route | Gateway | Service |
|---|---|---|
| `POST /api/auth/login\|register\|refresh\|logout` | public | validated body |
| `GET /api/auth/me` | token | token |
| `/api/auth/admin/*`, `POST /api/auth/create-employee` | manager | manager |
| `POST /api/account`, `/api/account/request` | user | user |
| `GET /api/account[/my-accounts]` | token | token, scoped to `req.user` |
| `GET /api/account/:identifier[/balance]` | token | owner or staff |
| `GET /api/account/admin/requests[/stats]` | staff | staff |
| `PATCH /api/account/admin/requests/:id/*`, `POST .../system-account` | staff | manager |
| `POST /api/transaction[/transfer]` | user | user, owns the source account |
| `POST /api/transaction/deposit`, `/system/initial-funds` | staff | staff, cash confirmed |
| `GET /api/transaction[/my-transactions]` | token | own accounts only |
| `GET /api/transaction/:id` | token | participant or staff |
| `/api/admin/employee/*` | staff | staff |
| `/api/admin/*` (everything else) | manager | manager |

Staff = manager or employee. Every route is declared with its guard
middleware in the route file (`router.use(authenticate)` / `authorize(...)`).

## 3. Input handling
- Every write route and every route parameter has a zod schema (`src/validation/*.schemas.ts`), applied as route middleware. Invalid input returns `400 VALIDATION_ERROR` before the controller runs.
- JSON bodies: 100 KB per service, 200 KB at the gateway (`MAX_REQUEST_BODY`), 1 MB at the ingress; non-JSON bodies are refused with 415 at the gateway.
- Bodies are sanitised: keys starting with `$`, containing `.`, or named `__proto__`/`constructor`/`prototype` are removed at any depth (NoSQL operator injection, prototype pollution).
- Query strings use a pollution-safe parser: repeated parameters keep the last value (never an array), operator-like keys are dropped, values are capped at 512 characters (replaces `hpp`, which cannot work on Express 5).
- Account pictures must be `https:` URLs or inline PNG/JPEG/WebP images.
- Amounts: positive, at most 2 decimals, at most ₹100 crore per transaction.

## 4. Abuse protection
- ingress-nginx: 30 requests/s per IP (burst ×5), 50 concurrent connections per IP.
- Gateway (Redis, shared by all replicas): 300 requests/min per IP, 20/min for login/register/refresh; past 60 % of the budget each request is delayed (100 ms per extra request, max 2 s) before the hard 429. Fails open if Redis is down.
- Requests without a `User-Agent` or from known scanners (sqlmap, nikto, nmap, masscan, …) get 403.
- CSRF: state-changing requests whose `Origin`/`Referer` is another site get 403 (`ALLOWED_ORIGINS` adds trusted origins); plus `SameSite=Strict` cookies.

## 5. Response headers
- APIs (helmet): `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, HSTS, `Cross-Origin-Resource-Policy: same-site`, no `X-Powered-By`; `Cache-Control: no-store` on every `/api` response.
- Web apps (nginx): strict CSP (scripts only from the app itself), `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, HSTS, `server_tokens off`, dotfiles and source maps not served.
- 5xx errors never expose internal messages; logs redact secrets and mask account numbers.

## 6. Platform (Kubernetes)
- Pods run as non-root with a read-only root filesystem, no privilege escalation, all capabilities dropped, the default seccomp profile and no service-account token (`k8s/security/*.yml`). Web apps use the unprivileged nginx image (port 8080).
- NetworkPolicies (`k8s/network-policies.yml`): deny all inbound traffic by default; only ingress-nginx reaches the gateway and web apps, only the gateway (and admin) reach the services, only the backend reaches Redis, only producers reach RabbitMQ.
- Secrets come from the `nexus-secrets` Secret, never from images or the repository (`.env` files are git-ignored).

## Not covered yet / to do before production
- TLS: terminate HTTPS at the ingress (cert-manager), then set `COOKIE_SECURE=true`.
- RS256 key pair (plan D7) so services hold only the public key.
- Rotate the credentials that were shared in chat or stored in local `.env` files (Atlas, CloudAMQP, Redis Cloud, JWT secrets).
- RabbitMQ still uses the image's default user inside the cluster.
- NetworkPolicies need a CNI that enforces them; check with your cluster (Docker Desktop's kind CNI may ignore them).
# Legacy documentation pointer

Use [SECURITY_AUDIT.md](SECURITY_AUDIT.md) for the current security audit, including implemented controls, partial controls, missing controls, and recommendations.
