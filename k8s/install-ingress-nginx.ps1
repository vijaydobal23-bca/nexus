$ErrorActionPreference = "Stop"

Write-Host "Checking Kubernetes cluster connectivity..."
kubectl cluster-info | Out-Null

$IngressManifestUrl = "https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.12.1/deploy/static/provider/cloud/deploy.yaml"

Write-Host "Installing ingress-nginx controller from $IngressManifestUrl ..."
kubectl apply -f $IngressManifestUrl

Write-Host "Waiting for ingress-nginx-controller pod to be ready..."
kubectl wait --namespace ingress-nginx `
  --for=condition=ready pod `
  --selector=app.kubernetes.io/component=controller `
  --timeout=180s

Write-Host "NGINX Ingress Controller status:"
kubectl get pods,svc -n ingress-nginx
