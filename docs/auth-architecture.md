auth-service/
├── src/
│   ├── config/
│   │   ├── env.ts                  # validated env vars (JWT secrets, DB, Redis)
│   │   ├── database.ts             # MongoDB connection
│   │   ├── redis.ts                # Redis connection
│   │   └── index.ts
│   │
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── auth.controller.ts  # register, login, logout, refresh
│   │   │   ├── auth.service.ts     # business logic
│   │   │   ├── auth.routes.ts
│   │   │   ├── auth.schema.ts      # request validation (zod/joi)
│   │   │   └── auth.types.ts
│   │   │
│   │   ├── user/
│   │   │   ├── user.model.ts       # email, passwordHash, role, status
│   │   │   ├── user.repository.ts  # DB access only
│   │   │   └── user.types.ts
│   │   │
│   │   └── token/
│   │       ├── token.service.ts    # sign/verify access + refresh tokens
│   │       ├── refresh-token.model.ts
│   │       └── token.types.ts
│   │
│   ├── middlewares/
│   │   ├── authenticate.ts         # verifies JWT
│   │   ├── authorize.ts            # role check (customer / employee / admin)
│   │   ├── rate-limiter.ts         # Redis-backed, protects login
│   │   ├── validate.ts             # runs schema validation
│   │   └── error-handler.ts
│   │
│   ├── utils/
│   │   ├── password.ts             # bcrypt/argon2 hash + compare
│   │   ├── errors.ts               # custom error classes
│   │   └── logger.ts
│   │
│   ├── constants/
│   │   └── roles.ts
│   │
│   ├── types/
│   │   └── express.d.ts            # extends Request with user
│   │
│   ├── app.ts                      # Express setup, middleware, routes
│   └── server.ts                   # starts the server
│
├── tests/
│   ├── unit/
│   │   ├── auth.service.test.ts
│   │   └── token.service.test.ts
│   └── integration/
│       └── auth.routes.test.ts
│
├── .env.example
├── Dockerfile
├── package.json
└── tsconfig.json
# Legacy documentation pointer

The repository was reorganized after this file was written. Use [AUTHENTICATION.md](AUTHENTICATION.md) for the verified authentication and authorization analysis and [MICROSERVICES.md](MICROSERVICES.md) for the current repository map.
