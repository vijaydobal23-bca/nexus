# Runtime architecture

## High-level view

Requests enter through ingress or a local frontend proxy, reach the API gateway, and are forwarded to one of four backend services. The services share libraries and JWT verification rules, but each service owns its MongoDB connection and domain collections.

```mermaid
flowchart LR
  C[Customer browser] --> CA[customer-app nginx]
  E[Employee browser] --> EA[employee-app nginx]
  CA -->|/api| G[api-gateway :3000]
  EA -->|/api| G
  I[ingress-nginx] --> CA
  I --> EA
  I --> G
  G --> A[auth-service :3001]
  G --> AC[account-service :3002]
  G --> T[transaction-service :3003]
  G --> AD[admin-service :3005]
  AD --> A
  AD --> AC
  AD --> T
  A --> MA[(Auth MongoDB)]
  AC --> MC[(Account MongoDB)]
  T --> MT[(Transaction MongoDB)]
  AD --> MD[(Admin MongoDB)]
  G -. optional .-> R[(Redis)]
  A -. optional .-> R
  AC -. optional .-> R
  T -. optional .-> R
  AD -. optional .-> R
  T -->|outbox events| Q[(RabbitMQ nexus.events)]
  AD -->|audit/task events| Q
  Q --> AD
```

## Service boundaries

- `api-gateway` is an edge component, not a business-data owner. It applies scanner blocking, Redis-backed fixed-window rate limiting, origin checks, JSON-only enforcement, cookie parsing, coarse JWT/role checks, body limits, and upstream timeouts before proxying.
- `auth-service` owns the `User` collection and is the only service that creates or changes passwords and refresh-token hashes. Other services verify access tokens using the configured shared secret or public key.
- `account-service` owns account lifecycle records. It calculates balances from the ledger collection only for display; it does not post money.
- `transaction-service` owns transaction records and immutable ledger rows. It reads account records through its own MongoDB connection/model, so the deployment must provide the account documents in the transaction database or otherwise align the data model. No cross-service account API is used during posting.
- `admin-service` owns audit logs and orchestrates HTTP calls to auth/account/transaction. It does not own customer accounts or credentials.
- `@nexus/common` centralizes cross-cutting mechanisms, but it does not create a shared database.

## Synchronous and asynchronous paths

Synchronous HTTP is used for client requests, gateway proxying, admin orchestration, and the account-decision task consumer's call to `account-service`. RabbitMQ is used for `transaction.completed`, administrative audit events, employee deposit audit events, and asynchronous account approval/rejection commands. The event path is decoupled with an outbox; the money path does not wait for RabbitMQ to confirm before returning after the local MongoDB transaction commits.

## Request pipeline

The common app pipeline is correlation ID, metrics, request logging, response envelope, health endpoints, and metrics. Service apps add cookie parsing, JSON/urlencoded parsers, recursive body sanitization, routes, 404 handling, and central error handling. The gateway uses the same base pipeline with the response envelope disabled so proxied upstream bodies pass through.

## Key architectural trade-offs

| Decision | Benefit | Limitation |
|---|---|---|
| Gateway plus defense-in-depth service auth | One external API and protection if a service is reached directly | JWT verification occurs at multiple hops |
| Separate Mongo databases/ownership | Domain isolation and independent service scaling | Cross-service joins and reporting need orchestration/events |
| Local MongoDB transaction for a transfer | Atomic debit/credit/transaction/outbox write | Requires a replica set and does not make arbitrary cross-service calls atomic |
| Redis fail-open | Cache/rate-limit outage does not block core requests | Rate limiting disappears during Redis outage and reads become more expensive |
| RabbitMQ outbox/inbox | Durable events and duplicate-safe consumers | Delivery is at-least-once and ordering is not guaranteed |
