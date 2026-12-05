# Security audit

This is a code/configuration review, not a penetration test or compliance certification.

## Implemented controls

| Area | Evidence |
|---|---|
| Password storage | bcrypt cost 10, password field excluded by default, JSON transform removes password |
| JWT verification | Access/refresh secrets separated; verifier validates role claims, expiry, and pins supported algorithm family |
| Refresh sessions | Refresh token stored as SHA-256 hash, rotated on refresh, reuse revokes session |
| Authentication | Gateway pre-check plus service-level authentication/authorization |
| RBAC | user/employee/manager role guards and ownership checks |
| Input validation | Zod schemas for route bodies, params, and queries |
| NoSQL injection | Dangerous `$`, dotted, prototype, constructor, and prototype keys removed from queries/bodies |
| HTTP hardening | Helmet, CSP, HSTS, frame deny, no-sniff, no-referrer, no x-powered-by |
| CSRF | SameSite Strict cookies plus gateway origin/referer check for state changes |
| Abuse controls | Redis-backed gateway limits, login lockout, progressive slowdown, ingress limits, scanner user-agent block |
| Sensitive logging | Pino redaction for passwords/tokens/cookies/authorization/idempotency keys and account-number masking |
| Container hardening | Non-root, read-only root FS, dropped capabilities, no privilege escalation, RuntimeDefault seccomp, no service-account token |
| Network segmentation | Kubernetes default-deny ingress plus explicit gateway/admin/backend/Redis/RabbitMQ paths |
| Event data minimization | Events carry IDs and metadata; account numbers/emails/passwords are not event payloads |

## Partially implemented controls

- JWT signing currently uses the shared-secret default path; RS256 verification support exists but an end-to-end asymmetric signing/key distribution flow is not wired.
- `COOKIE_SECURE` is environment-controlled and is enabled in the AWS overlay, but plain local/Kubernetes base manifests do not set it.
- Rate limiting fails open when Redis is unavailable, preserving availability but removing the control.
- Access tokens are not revoked immediately on logout or employee disable.
- Kubernetes network policies depend on a CNI that enforces them; the AWS cluster enables VPC CNI network policy support, but local cluster enforcement is environment-dependent.
- Ingress has rate limits, but no TLS is present in the base ingress; the AWS overlay adds cert-manager/HTTPS.

## Missing controls found

- No MFA, email verification, password reset, device/session management, or account lockout notification workflow.
- No application circuit breaker, service identity separate from user JWT, or mTLS between services.
- No withdrawal/reversal API, fraud/risk screening, transaction limits by customer, or approval workflow for withdrawals.
- No repository-provided vulnerability scanning/SAST/secret scanning workflow was found in `.github/workflows`.
- No backup/restore, key rotation, audit-log immutability/WORM policy, or compliance retention policy is configured in the repository.
- RabbitMQ deployment uses one replica and does not define an explicit non-default authenticated user/secret in the shown manifest.
- The local ignored auth `.env` was observed to contain database/Redis/JWT credentials. Treat any credentials ever stored or shared there as compromised and rotate them.

## XSS and frontend security

The nginx security snippets provide CSP, frame denial, nosniff, referrer, Permissions-Policy, COOP, and HSTS. React escapes rendered values by default. The repository does not show a CSP report-only/violation pipeline. Beneficiaries are browser-local state, not a backend trust boundary.

## Recommendations by priority

1. Rotate exposed/local credentials and remove credentials from developer machines and chat history; use managed secret injection.
2. Enable TLS everywhere, set `COOKIE_SECURE=true`, and verify forwarded-host/origin handling at the ingress boundary.
3. Move access-token signing to RS256/ES256 with a managed key lifecycle and separate service credentials for async workers.
4. Add MFA, recovery, device sessions, audit review, and risk controls before treating this as a production banking system.
5. Add SAST, dependency scanning, secret scanning, image signing/scanning, and CI deployment policy checks.
6. Deploy HA RabbitMQ/Redis and document MongoDB backup/restore drills.
