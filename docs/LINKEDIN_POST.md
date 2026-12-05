# LinkedIn project announcement

I’ve been building Nexus Bank, a full-stack banking platform focused on the engineering challenges behind reliable money movement and distributed services.

The project is organized as TypeScript/Node.js microservices behind an API gateway, with dedicated services for authentication, accounts, transactions, and administration. React portals provide separate customer and employee experiences.

Some of the engineering work I explored:

- MongoDB transaction boundaries with immutable double-entry ledger entries for transfers and cash deposits.
- Idempotency keys and concurrency checks so a retried request does not intentionally create a second transaction.
- RabbitMQ versioned events with a transactional outbox, publisher confirms, retries, dead-letter queues, and inbox deduplication for audit processing.
- Redis cache-aside reads, namespace-based invalidation, display-balance caching, login-failure tracking, and shared gateway rate limiting.
- JWT access/refresh sessions, bcrypt password hashing, role-based authorization, validation, secure headers, CSRF-origin checks, and redacted correlation-aware logs.
- Docker and Kubernetes deployment assets with health probes, HPAs, ingress routing, network policies, and non-root pod hardening.

The most valuable lesson was understanding where guarantees actually end: a transfer can be atomic within its MongoDB transaction, while RabbitMQ delivery remains at-least-once and cross-service HTTP calls are not one distributed transaction. I also learned to treat scalability as something to measure; this repository includes scaling configuration, but not evidence of 10,000 concurrent users.

The project still has deliberate next steps, including a production-grade withdrawal/reversal workflow, stronger service identity, HA infrastructure, and a reproducible k6/Artillery benchmark suite.

#NodeJS #TypeScript #Microservices #MongoDB #RabbitMQ #Redis #Docker #Kubernetes #BackendEngineering #SoftwareArchitecture
