#!/usr/bin/env bash
# Deletes everything deploy.sh created, so nothing keeps charging:
# the EKS cluster (nodes, VPC, IAM roles) and the ECR images.
# The budget alert is kept (it is free).
#
#   bash deploy/aws/destroy.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REGION="${AWS_REGION:-ap-south-1}"
CLUSTER="nexus"
IMAGES=(api-gateway auth-service account-service transaction-service admin-service customer-app employee-app)

if eksctl get cluster --name "$CLUSTER" --region "$REGION" >/dev/null 2>&1; then
  aws eks update-kubeconfig --name "$CLUSTER" --region "$REGION" >/dev/null
  # Delete the LoadBalancer Service first: otherwise the NLB (created by
  # Kubernetes, not by eksctl) is left behind and blocks the VPC deletion.
  echo "==> Removing ingress-nginx and the app"
  kubectl delete namespace ingress-nginx --ignore-not-found --wait=true --timeout=300s || true
  kubectl delete namespace nexus --ignore-not-found --wait=true --timeout=300s || true

  echo "==> Deleting the EKS cluster (10-15 minutes)"
  eksctl delete cluster -f "$ROOT/deploy/aws/cluster.yaml" --wait
fi

echo "==> Deleting ECR repositories"
for image in "${IMAGES[@]}"; do
  aws ecr delete-repository --repository-name "nexus/$image" --region "$REGION" --force >/dev/null 2>&1 || true
done

rm -f "$ROOT/deploy/aws/overlay/kustomization.yaml"
echo "==> Done. Check Billing -> Bills in a day to confirm nothing is still running."
