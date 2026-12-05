# Docker architecture

## Backend images

Each backend Dockerfile builds from the repository root because the service imports the `@nexus/common` workspace. The image uses `node:22-alpine`, copies root/workspace manifests, runs `npm ci` for that workspace with dev dependencies, copies common/service TypeScript, switches to `USER node`, sets `NODE_ENV=production`, exposes its service port, and starts `tsx server.ts`.

Images are built by `deploy/aws/deploy.sh` as `api-gateway`, `auth-service`, `account-service`, `transaction-service`, and `admin-service`. The Docker comments identify bundled production output as future work; current containers execute TypeScript through `tsx`.

## Frontend images

Each frontend uses a two-stage build: Node 22 Alpine runs `npm ci` and `npm run build`; `nginxinc/nginx-unprivileged:alpine` serves the Vite output on port 8080. Nginx proxies `/api` to `api-gateway:3000`, serves immutable hashed assets, does not serve dotfiles/source maps, and applies security headers.

## Networking

Docker Compose is not present in the tracked repository. Local frontend Vite proxies target `http://localhost:3000`; backend services default to localhost service URLs where configured. Kubernetes provides the actual ClusterIP service DNS names and network policies.

## Configuration

Runtime configuration is injected via environment variables. Local service `.env` files are ignored by git. Kubernetes uses `nexus-config` for non-secret values and `nexus-secrets` for Mongo URIs, JWT secrets, and Redis password. Do not bake secret values into images or build output.

## Container security

The Dockerfiles set non-root `node` for backend images and use nginx-unprivileged for frontends. Kubernetes patches add read-only root filesystems, no privilege escalation, dropped capabilities, RuntimeDefault seccomp, no service-account token, and memory-backed temporary directories. Image tags in base manifests are `latest`; the AWS deployment replaces them with immutable commit/timestamp tags in ECR.

## Build lifecycle

1. Resolve commit/tag.
2. Authenticate to ECR and ensure repositories with scan-on-push/immutable tags.
3. Build five backend images from the root context and two frontend images from app contexts.
4. Push images.
5. Render the AWS kustomization overlay with registry/tag/host substitutions.
6. Apply the overlay and wait for Deployments to roll out.
