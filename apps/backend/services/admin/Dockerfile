# Build from the REPOSITORY ROOT (the service depends on the @nexus/common workspace):
#   docker build -f apps/backend/services/admin/Dockerfile -t nexus/admin-service .
FROM node:22-alpine

WORKDIR /repo

# Manifests first, so the dependency layer is cached until a lockfile changes.
# npm ci needs every workspace manifest to validate the root lockfile.
COPY package.json package-lock.json ./
COPY packages/common/package.json packages/common/
COPY apps/backend/api-gateway/package.json apps/backend/api-gateway/
COPY apps/backend/services/auth/package.json apps/backend/services/auth/
COPY apps/backend/services/account/package.json apps/backend/services/account/
COPY apps/backend/services/transaction/package.json apps/backend/services/transaction/
COPY apps/backend/services/admin/package.json apps/backend/services/admin/

# Only this service's dependency tree (plus @nexus/common). Dev dependencies
# are kept because tsx runs the TypeScript sources; Phase G replaces this with
# an esbuild bundle on a production-only runtime image.
RUN npm ci --workspace=apps/backend/services/admin --include=dev --ignore-scripts --no-audit --no-fund   && npm cache clean --force

COPY --chown=node:node packages/common/tsconfig.json packages/common/
COPY --chown=node:node packages/common/src packages/common/src
COPY --chown=node:node apps/backend/services/admin/tsconfig.json apps/backend/services/admin/server.ts apps/backend/services/admin/
COPY --chown=node:node apps/backend/services/admin/src apps/backend/services/admin/src

WORKDIR /repo/apps/backend/services/admin
USER node
ENV NODE_ENV=production
ENV PORT=3005

EXPOSE 3005

CMD ["/repo/node_modules/.bin/tsx", "server.ts"]
