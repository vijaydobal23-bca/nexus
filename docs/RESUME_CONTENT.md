# Resume Content

## PROFESSIONAL SUMMARY

MERN Stack Engineer and Generative AI Developer pursuing a Bachelor of Computer Applications (BCA) with a CGPA of 8.55/10. Hands-on experience building full-stack, distributed, real-time, and AI-powered web applications using React.js, Node.js, Express.js, MongoDB, REST APIs, Redis, RabbitMQ, JWT authentication, Docker, and Kubernetes. Experienced in designing microservices architectures, secure authentication and authorization workflows, transactional banking systems, caching strategies, API validation, asynchronous communication, and performance-focused backend services. Familiar with LangChain, RAG, AI agents, and LLM integration, supported by a strong foundation in Data Structures and Algorithms.

## TECHNICAL SKILLS

Frontend: HTML5, CSS3, JavaScript, React.js, Vite, Tailwind CSS, SCSS, React Router, TanStack Query, Axios, API Integration

Backend: Node.js, Express.js, TypeScript, MongoDB, Mongoose, REST APIs, Microservices Architecture, MVC Architecture, Middleware, Authentication, Authorization, JWT, bcrypt, Zod, RabbitMQ, Redis, Caching, Rate Limiting

Security: RBAC, HTTP-only Cookies, Refresh Token Rotation, CSRF Protection, Helmet, CORS, NoSQL Injection Prevention, XSS Mitigation, Secure Headers, Input Validation, Secret Management

DevOps and Cloud: Docker, Kubernetes, Kubernetes HPA, Ingress, Network Policies, AWS EKS, AWS ECR, cert-manager, nginx, Git, GitHub, CI/CD Concepts

Observability and Testing: Prometheus Metrics, OpenTelemetry, Structured Logging, Correlation IDs, Postman, Node.js Test Runner, Unit Testing, Integration Testing

Generative AI: LangChain, LangGraph, RAG, AI Agents, LLM Integration, Gemini, Mistral, Pinecone

AI Tools: Claude Code, GitHub Copilot, Codex, Antigravity, Google Stitch

DSA: 100+ DSA Problems Solved | 200+ Programming Problems Solved

## PROJECTS

### Nexus Bank — Banking Microservices Platform

TypeScript, Node.js, Express.js, React.js, MongoDB, Mongoose, Redis, RabbitMQ, JWT, bcrypt, Docker, Kubernetes, AWS EKS, Prometheus, OpenTelemetry

- Architected a banking platform using an API Gateway and dedicated authentication, account, transaction, and admin microservices with separate domain responsibilities and MongoDB data ownership.
- Implemented secure registration, login, refresh-token rotation, logout, bcrypt password hashing, HTTP-only cookies, JWT verification, role-based authorization, ownership checks, and manager/employee access controls.
- Built ledger-backed money transfers and cash deposits using MongoDB transactions, immutable double-entry debit/credit records, balance validation, idempotency keys, duplicate-request handling, and concurrent-write conflict detection.
- Integrated RabbitMQ using versioned event contracts, transactional outbox persistence, publisher confirms, durable topic queues, retry queues, dead-letter queues, automatic reconnect, and inbox-based duplicate processing protection.
- Added Redis cache-aside reads and versioned invalidation for display balances, account lists, transaction history, staff lists, and audit data, along with shared gateway rate limiting and login-failure tracking.
- Applied Zod request validation, NoSQL injection and prototype-pollution prevention, secure headers, CSRF origin checks, redacted structured logs, correlation IDs, Prometheus metrics, and optional OpenTelemetry tracing.
- Containerized backend and frontend applications with Docker and configured Kubernetes Deployments, Services, Ingress, health probes, Horizontal Pod Autoscaling, NetworkPolicies, non-root containers, and read-only filesystems.

Note: No numerical performance or concurrent-user achievement is claimed because the repository does not contain load-testing evidence. The backend currently implements transfers and deposits; withdrawal/reversal functionality is not implemented.

### E-Commerce Platform — Full-Stack MERN Application

React.js, Vite, Tailwind CSS, JavaScript, Node.js, Express.js, MongoDB, Mongoose, JWT, bcrypt, REST APIs, GSAP

- Built a full-stack e-commerce platform with product listing, search, filtering, sorting, cart, wishlist, and checkout workflows.
- Developed REST APIs for products, users, carts, and orders using MVC architecture and reusable React components.
- Implemented JWT authentication and authorization with HTTP-only cookies, bcrypt password hashing, validation, and protected routes.
- Improved backend performance using pagination, indexing, aggregation pipelines, query optimization, caching, and rate limiting.
- Applied Helmet, CORS configuration, and XSS protection while building a responsive interface with GSAP animations.

### Zarvice AI — Full-Stack AI Assistant

React.js, Node.js, Express.js, MongoDB, LangChain, AI Agents, Gemini, Mistral

- Built a full-stack AI assistant using MERN technologies with LangChain and AI-agent workflows.
- Integrated Gemini and Mistral LLMs with conversation history for contextual multi-turn interactions.
- Implemented secure email-based authentication and session management for protected user access.
- Developed a responsive frontend and scalable backend for AI-powered application workflows.

## EXPERIENCE-

### MERN Stack Intern — Aarsh AI Technologies
 
45-Day Internship

- Developed frontend and backend features for an Online Voting System using the MERN stack.
- Built and integrated REST APIs, authentication, and database operations for protected workflows.
- Applied middleware, input validation, pagination, caching, and database optimization.
- Debugged application issues and implemented API security practices.

## EDUCATION

Bachelor of Computer Applications (BCA) — Amrapali University

CGPA: 8.55/10 | 2024–2027 (Expected)

## CERTIFICATIONS & TRAINING

- MERN Stack Internship Certification — Aarsh AI Technologies, 45 Days
- MERN Stack Development Training — Sheryians Coding School

## ATS-FRIENDLY PROJECT BULLETS

- Designed a TypeScript banking microservices platform with API Gateway, authentication, account, transaction, and administration services.
- Implemented MongoDB transactional money movement with immutable double-entry ledger records, idempotency protection, and concurrency conflict handling.
- Integrated RabbitMQ asynchronous communication with transactional outbox, publisher confirms, retry queues, dead-letter queues, and inbox deduplication.
- Added Redis caching, namespace-based cache invalidation, login-failure tracking, and distributed gateway rate limiting.
- Secured APIs with JWT, bcrypt, HTTP-only cookies, RBAC, Zod validation, CSRF checks, secure headers, and NoSQL injection prevention.
- Deployed containerized services with Docker and Kubernetes using HPA, Ingress, health probes, NetworkPolicies, and hardened non-root pods.

## INTERVIEW DISCUSSION POINTS

Explain that Nexus Bank uses local MongoDB transaction atomicity for ledger posting and outbox persistence, while RabbitMQ provides at-least-once delivery with consumer deduplication. Redis is fail-open and display-only for balances. The project has scaling configuration but no measured evidence for 10,000 concurrent users, and withdrawal/reversal workflows remain future work. 
