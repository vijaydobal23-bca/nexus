#!/usr/bin/env bash
# Deploys Nexus to the minimal EKS cluster (deploy/aws/cluster.yaml).
# Idempotent: re-run it to ship new code (new image tag, rolling update).
#
#   bash deploy/aws/deploy.sh                  # build, push, deploy
#   BUDGET_EMAIL=you@example.com bash deploy/aws/deploy.sh   # also create cost alerts
#
# Needs: aws (configured), eksctl, kubectl, docker. Run from any directory.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REGION="${AWS_REGION:-ap-south-1}"
CLUSTER="nexus"
INGRESS_URL="https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.12.1/deploy/static/provider/aws/deploy.yaml"
CERT_MANAGER_URL="https://github.com/cert-manager/cert-manager/releases/download/v1.16.2/cert-manager.yaml"
IMAGES=(api-gateway auth-service account-service transaction-service admin-service customer-app employee-app)

log() { printf '\n==> %s\n' "$*"; }

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
REGISTRY="${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com"
# TAG: reuse a pushed tag with TAG=... SKIP_IMAGES=1; ONLY_IMAGES=1 pushes and stops.
TAG="${TAG:-$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo manual)-$(date +%Y%m%d%H%M%S)}"

# ------------------------------------------------------------------ budget
if [[ -n "${BUDGET_EMAIL:-}" ]]; then
  log "Cost alerts at \$50 and \$90 (actual spend) -> ${BUDGET_EMAIL}"
  if ! aws budgets describe-budget --account-id "$ACCOUNT" --budget-name nexus-monthly >/dev/null 2>&1; then
    aws budgets create-budget --account-id "$ACCOUNT" \
      --budget "BudgetName=nexus-monthly,BudgetLimit={Amount=100,Unit=USD},TimeUnit=MONTHLY,BudgetType=COST" \
      --notifications-with-subscribers \
        "Notification={NotificationType=ACTUAL,ComparisonOperator=GREATER_THAN,Threshold=50,ThresholdType=PERCENTAGE},Subscribers=[{SubscriptionType=EMAIL,Address=${BUDGET_EMAIL}}]" \
        "Notification={NotificationType=ACTUAL,ComparisonOperator=GREATER_THAN,Threshold=90,ThresholdType=PERCENTAGE},Subscribers=[{SubscriptionType=EMAIL,Address=${BUDGET_EMAIL}}]"
  fi
fi

if [[ -z "${SKIP_IMAGES:-}" ]]; then
# ------------------------------------------------------------------ images
log "Pushing images to ECR as :$TAG"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"
for image in "${IMAGES[@]}"; do
  repo="nexus/$image"
  if ! aws ecr describe-repositories --repository-names "$repo" --region "$REGION" >/dev/null 2>&1; then
    aws ecr create-repository --repository-name "$repo" --region "$REGION" \
      --image-scanning-configuration scanOnPush=true --image-tag-mutability IMMUTABLE >/dev/null
    # Keep the 5 newest images only (storage costs).
    aws ecr put-lifecycle-policy --repository-name "$repo" --region "$REGION" --lifecycle-policy-text \
      '{"rules":[{"rulePriority":1,"description":"keep 5","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":5},"action":{"type":"expire"}}]}' >/dev/null
  fi
done

docker build -q -f "$ROOT/apps/backend/api-gateway/Dockerfile" -t "$REGISTRY/nexus/api-gateway:$TAG" "$ROOT"
for svc in auth account transaction admin; do
  docker build -q -f "$ROOT/apps/backend/services/$svc/Dockerfile" -t "$REGISTRY/nexus/$svc-service:$TAG" "$ROOT"
done
for app in customer-app employee-app; do
  docker build -q -t "$REGISTRY/nexus/$app:$TAG" "$ROOT/apps/frontend/$app"
done
for image in "${IMAGES[@]}"; do
  docker push -q "$REGISTRY/nexus/$image:$TAG"
done
fi
[[ -n "${ONLY_IMAGES:-}" ]] && { log "Images pushed as :$TAG"; exit 0; }

# ----------------------------------------------------------------- cluster
if ! eksctl get cluster --name "$CLUSTER" --region "$REGION" >/dev/null 2>&1; then
  log "Creating EKS cluster '$CLUSTER' (15-20 minutes)"
  eksctl create cluster -f "$ROOT/deploy/aws/cluster.yaml"
fi
aws eks update-kubeconfig --name "$CLUSTER" --region "$REGION" >/dev/null
kubectl get nodes


# ----------------------------------------------------------------- ingress
# ingress-nginx listens on the node's own port 80 (hostNetwork), with no AWS
# load balancer: new/free-plan accounts may not create load balancers at all
# ("This AWS account currently does not support creating load balancers"),
# and it saves ~$16/month. The site is served at <node-public-ip>.nip.io.
log "Installing ingress-nginx on the node's ports 80 and 443"
kubectl apply -f "$INGRESS_URL" >/dev/null
kubectl patch svc ingress-nginx-controller -n ingress-nginx --type merge \
  -p '{"spec":{"type":"NodePort","externalTrafficPolicy":null}}' >/dev/null
kubectl patch deploy ingress-nginx-controller -n ingress-nginx --type merge \
  -p '{"spec":{"strategy":{"type":"Recreate","rollingUpdate":null},"template":{"spec":{"hostNetwork":true,"dnsPolicy":"ClusterFirstWithHostNet"}}}}' >/dev/null
kubectl rollout status deploy/ingress-nginx-controller -n ingress-nginx --timeout=300s

# Open ports 80 and 443 on the node security group (no-op if already open).
for sg in $(aws ec2 describe-instances --region "$REGION" \
    --filters "Name=tag:eks:cluster-name,Values=$CLUSTER" Name=instance-state-name,Values=running \
    --query "Reservations[].Instances[].SecurityGroups[].GroupId" --output text | tr '\t' '\n' | sort -u); do
  aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$sg" \
    --protocol tcp --port 80 --cidr 0.0.0.0/0 >/dev/null 2>&1 || true
  aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$sg" \
    --protocol tcp --port 443 --cidr 0.0.0.0/0 >/dev/null 2>&1 || true
done

NODE_IP="$(kubectl get pods -n ingress-nginx -l app.kubernetes.io/component=controller \
  -o jsonpath='{.items[0].spec.nodeName}' | xargs -I{} kubectl get node {} \
  -o jsonpath='{.status.addresses[?(@.type=="ExternalIP")].address}')"
[[ -n "$NODE_IP" ]] || { echo "The node has no public IP"; exit 1; }
HOST="${NODE_IP}.nip.io"

# ------------------------------------------------------------ cert-manager
# Issues and renews the Let's Encrypt certificate for $HOST (HTTPS).
log "Installing cert-manager"
kubectl apply -f "$CERT_MANAGER_URL" >/dev/null
for d in cert-manager cert-manager-cainjector cert-manager-webhook; do
  kubectl rollout status "deploy/$d" -n cert-manager --timeout=300s
done

# ----------------------------------------------------------------- secrets
log "Namespace and secrets"
kubectl apply -f "$ROOT/k8s/namespace.yml" >/dev/null
env_get() { # env_get <service> <key>: value from the service's git-ignored .env
  grep -E "^[[:space:]]*$2[[:space:]]*=" "$ROOT/apps/backend/services/$1/.env" | head -1 \
    | sed -E 's/^[^=]*=[[:space:]]*//; s/[[:space:]\r]*$//; s/^"(.*)"$/\1/'
}
REDIS_PASSWORD="$(kubectl get secret nexus-secrets -n nexus -o jsonpath='{.data.REDIS_PASSWORD}' 2>/dev/null | base64 -d 2>/dev/null || true)"
[[ -n "$REDIS_PASSWORD" ]] || REDIS_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=')"
kubectl create secret generic nexus-secrets -n nexus \
  --from-literal=AUTH_MONGO_URI="$(env_get auth AUTH_MONGO_URI)" \
  --from-literal=ACCOUNT_MONGO_URI="$(env_get account ACCOUNT_MONGO_URI)" \
  --from-literal=TRANSACTION_MONGO_URI="$(env_get transaction TRANSACTION_MONGO_URI)" \
  --from-literal=ADMIN_MONGO_URI="$(env_get admin ADMIN_MONGO_URI)" \
  --from-literal=ACCESS_TOKEN_SECRET_KEY="$(env_get auth ACCESS_TOKEN_SECRET_KEY)" \
  --from-literal=REFRESH_TOKEN_SECRET_KEY="$(env_get auth REFRESH_TOKEN_SECRET_KEY)" \
  --from-literal=REDIS_PASSWORD="$REDIS_PASSWORD" \
  --dry-run=client -o yaml | kubectl apply -f - >/dev/null

# ------------------------------------------------------------------ deploy
log "Deploying Nexus ($TAG) to https://$HOST"
sed -e "s#__REGISTRY__#$REGISTRY#g" -e "s#__TAG__#$TAG#g" -e "s#__HOST__#$HOST#g" \
  "$ROOT/deploy/aws/overlay/kustomization.template.yaml" > "$ROOT/deploy/aws/overlay/kustomization.yaml"
kubectl apply -k "$ROOT/deploy/aws/overlay"

for d in redis rabbitmq auth-service account-service transaction-service admin-service api-gateway customer-app employee-app; do
  kubectl rollout status "deploy/$d" -n nexus --timeout=300s
done

log "Waiting for the Let's Encrypt certificate (usually under 2 minutes)"
kubectl wait certificate/nexus-tls -n nexus --for=condition=Ready --timeout=300s \
  || echo "Certificate not ready yet: kubectl describe certificate nexus-tls -n nexus"

NODE_IPS="$(kubectl get nodes -o jsonpath='{range .items[*]}{.status.addresses[?(@.type=="ExternalIP")].address}{" "}{end}')"
cat <<EOF

==> Done
  Customer app : https://$HOST/
  Staff portal : https://employee.$HOST/
  API          : https://$HOST/api/...

  MongoDB Atlas must allow the node public IP(s): $NODE_IPS
  (Atlas -> Network Access). If AWS replaces the node, its IP and therefore
  the links change: re-run this script to update them.

  Tear everything down (stops all charges): bash deploy/aws/destroy.sh
EOF
