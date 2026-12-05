# Authentication and authorization

## Registration and password storage

`auth-service` validates registration with a normalized lowercase email and the shared strong-password rule. The `User` Mongoose pre-save hook generates a bcrypt salt with cost 10 and replaces the plaintext password before persistence. JSON serialization removes `password` and `refreshToken`.

## Login

1. The gateway allows `POST /api/auth/login` without an access token.
2. Zod normalizes the email and validates password shape.
3. Auth checks a Redis-backed per-email failure counter. Five failures lock the account key for 15 minutes by default; `LOGIN_MAX_FAILURES` and `LOGIN_LOCK_SECONDS` can change this.
4. The service loads the user with the password projection. For an unknown email it compares against a random bcrypt dummy hash to reduce timing-based enumeration.
5. Disabled users are denied.
6. The service signs a 15-minute access token and a 7-day refresh token, stores only the SHA-256 hash of the refresh token, and sets both tokens as HTTP-only cookies.

## Token transport and verification

The common JWT middleware checks the `accessToken` cookie first, then `Authorization: Bearer`. `jwtVerifierFromEnv()` supports HS256 with `ACCESS_TOKEN_SECRET_KEY` or RS256 when `JWT_PUBLIC_KEY`/`JWT_PUBLIC_KEY_FILE` is supplied; the verifier pins the algorithm family, validates claims with Zod, and optionally enforces `JWT_ISSUER` and `JWT_AUDIENCE`. The repository's auth token signer currently calls `jsonwebtoken.sign` with shared secrets and no explicit algorithm, so the current default is HS256.

Access token claims are `{ id, role }`; the shared type also supports optional `permissions`. Roles are `user`, `employee`, and `manager` (the UI displays manager as Admin).

## Refresh-token rotation

`POST /api/auth/refresh` reads only the refresh cookie, verifies it with the refresh secret, loads the user, and compares the presented token's SHA-256 hash to the stored hash. It signs and stores a replacement pair. If the stored hash is absent or different, the service clears both cookies and removes the stored refresh hash, treating it as token reuse/revocation. The refresh cookie is path-scoped to `/api/auth`; the access cookie is path-scoped to `/`.

## Logout

Logout unsets the matching hashed refresh token when one is supplied, then clears both cookies. It does not maintain a separate access-token blacklist; an already-issued access token remains cryptographically valid until its 15-minute expiry unless downstream authorization also checks the user status (current middleware does not look up the user record).

## RBAC

The gateway applies coarse route roles and the services apply exact middleware and controller checks:

| Role | Implemented access |
|---|---|
| `user` | Own account request/list/read and own transfers/history |
| `employee` | Staff account queue/read and cash deposit; no manager-only approval or user directory |
| `manager` | All staff actions, approval/rejection, system account, employee management, audit logs |

Permission middleware exists in `@nexus/common`: managers implicitly have all permissions, employees require every listed permission, and customers are rejected. The reviewed application routes use role middleware rather than fine-grained permissions, so permissions are available infrastructure but not the primary route policy.

## Cookie/CSRF controls

Cookies are `httpOnly` and `SameSite=Strict`; `COOKIE_SECURE=true` adds `Secure`. The gateway checks `Origin` or `Referer` for state-changing `/api` requests and permits same-host or `ALLOWED_ORIGINS` origins. Requests without either header are allowed because they still require a token where the route is protected. HTTPS plus `COOKIE_SECURE=true` is applied by the AWS overlay.

## Authentication gaps and recommendations

- **Partial:** access-token revocation on logout/disable is expiry-based; add a short-lived token version/session check if immediate revocation is required.
- **Partial:** services can share an HS256 secret. Move service verification to asymmetric public keys and use service credentials for worker-to-service calls.
- **Missing:** MFA, account recovery, email verification, and refresh-session-per-device management.
- **Recommendation:** require explicit production secret validation at startup for every service and rotate any credentials that have existed in local `.env` files.
