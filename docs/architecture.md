banking-system/
│
├── apps/
│   ├── frontend/
│   │   ├── customer-app/
│   │   │   ├── public/
│   │   │   ├── src/
│   │   │   │   ├── assets/
│   │   │   │   ├── components/
│   │   │   │   ├── features/
│   │   │   │   │   ├── authentication/
│   │   │   │   │   ├── dashboard/
│   │   │   │   │   ├── accounts/
│   │   │   │   │   ├── payments/
│   │   │   │   │   ├── transactions/
│   │   │   │   │   └── beneficiaries/
│   │   │   │   ├── layouts/
│   │   │   │   ├── pages/
│   │   │   │   ├── routes/
│   │   │   │   ├── services/
│   │   │   │   │   ├── api-client.ts
│   │   │   │   │   ├── auth.api.ts
│   │   │   │   │   ├── account.api.ts
│   │   │   │   │   └── payment.api.ts
│   │   │   │   ├── hooks/
│   │   │   │   ├── store/
│   │   │   │   ├── utils/
│   │   │   │   ├── types/
│   │   │   │   ├── App.tsx
│   │   │   │   └── main.tsx
│   │   │   ├── Dockerfile
│   │   │   ├── nginx.conf
│   │   │   ├── index.html
│   │   │   ├── package.json
│   │   │   ├── tsconfig.json
│   │   │   └── vite.config.ts
│   │   │
│   │   └── employee-app/
│   │       ├── public/
│   │       ├── src/
│   │       │   ├── assets/
│   │       │   ├── components/
│   │       │   ├── features/
│   │       │   │   ├── authentication/
│   │       │   │   ├── dashboard/
│   │       │   │   ├── customer-management/
│   │       │   │   ├── account-management/
│   │       │   │   ├── deposits/
│   │       │   │   ├── withdrawals/
│   │       │   │   └── transactions/
│   │       │   ├── layouts/
│   │       │   ├── pages/
│   │       │   ├── routes/
│   │       │   ├── services/
│   │       │   ├── hooks/
│   │       │   ├── store/
│   │       │   ├── utils/
│   │       │   ├── types/
│   │       │   ├── App.tsx
│   │       │   └── main.tsx
│   │       ├── Dockerfile
│   │       ├── nginx.conf
│   │       ├── index.html
│   │       ├── package.json
│   │       ├── tsconfig.json
│   │       └── vite.config.ts
│   │
│   └── backend/
│       ├── api-gateway/
│       │   ├── src/
│       │   │   ├── config/
│       │   │   ├── routes/
│       │   │   ├── middlewares/
│       │   │   ├── utils/
│       │   │   ├── app.ts
│       │   │   └── server.ts
│       │   ├── tests/
│       │   ├── Dockerfile
│       │   ├── package.json
│       │   └── tsconfig.json
│       │
│       └── services/
│           ├── auth-service/          # login, JWT, roles (customer/employee)
│           ├── account-service/       # customers + accounts + balances
│           ├── transaction-service/   # transfers, deposits, withdrawals, idempotency
│           └── ledger-service/        # immutable double-entry records
│
├── packages/
│   ├── shared-types/
│   │   ├── src/
│   │   │   ├── user.types.ts
│   │   │   ├── account.types.ts
│   │   │   ├── transaction.types.ts
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   └── event-contracts/
│       ├── src/
│       │   ├── transaction.events.ts
│       │   ├── account.events.ts
│       │   └── index.ts
│       └── package.json
│
├── infrastructure/
│   ├── docker/
│   │   ├── docker-compose.yml
│   │   ├── mongodb/
│   │   ├── redis/
│   │   └── rabbitmq/
│   └── scripts/
│       ├── deploy.sh
│       └── health-check.sh
│
├── .github/
│   └── workflows/
│       ├── frontend.yml
│       └── backend.yml
│
├── docs/
│   ├── architecture.md
│   └── api-documentation.md
│
├── .env.example
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── README.md