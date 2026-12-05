# Deployment guide

## Local development

Install Node 22 or newer, install dependencies from the repository root, provide per-service environment values, and run each backend with its workspace `dev` script. Run customer frontend on Vite port 5173 and employee frontend on 5174; both proxy `/api` to gateway port 3000. MongoDB must support replica-set transactions for transfer tests. Redis/RabbitMQ are optional for core HTTP startup, but RabbitMQ is needed to publish/consume events.

## Kubernetes lifecycle

1. Build service/frontend images with names matching the manifests.
2. Create namespace and secrets from `k8s/secret.example.yml` using a secret manager or `kubectl`; never commit `k8s/secret.yml`.
3. Apply `kubectl apply -k k8s`.
4. Wait for pods, readiness, and HPA metrics.
5. Configure ingress DNS/hosts and TLS before enabling secure cookies.
6. Verify gateway health, service readiness, Mongo connectivity, Redis password, RabbitMQ connectivity, and `/metrics`.
7. Perform a smoke test for registration/login/account approval/transfer/history and check outbox/DLQ metrics.

## AWS EKS lifecycle

`deploy/aws/cluster.yaml` creates a minimal EKS cluster in `ap-south-1` with public/private API access, one m7i-flex.large managed node, VPC-CNI network policy support, CoreDNS, and kube-proxy. `deploy/aws/deploy.sh` creates/pushes immutable ECR images, creates the cluster if absent, installs ingress-nginx and cert-manager, opens node ports 80/443, reads ignored per-service `.env` values into the `nexus-secrets` Secret, renders the overlay, applies it, waits for rollouts, and waits for the `nexus-tls` certificate.

The AWS path intentionally uses one replica per Deployment and HPA max 2 to minimize cost. MongoDB Atlas must allow the node public IP. Node replacement changes the IP/`nip.io` host and requires redeployment. This is suitable as a low-cost demonstration environment, not a highly available banking production topology.

## Rollout and rollback

The base Deployments have no custom rolling-update policy in the reviewed manifests. Kubernetes defaults apply unless the AWS ingress controller patch changes its own strategy. Use immutable image tags, inspect rollout status, and roll back with a previous image tag through a controlled kustomize change. Do not rely on `latest` for rollback.

## Secret handling

The script reads credentials from ignored service `.env` files. Before using it, rotate any credentials that have been exposed, use a secret manager, and verify command logs do not print values. `AUTH_JWT_SECRET` is optional in the shown deployment although auth config declares it; verify production startup/config validation before depending on it.
