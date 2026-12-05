# Kubernetes architecture

## Resources

The base `k8s/kustomization.yaml` installs the `nexus` namespace, ConfigMap, RabbitMQ, Redis, seven application Deployments, seven ClusterIP Services, ingress, network policies, and pod-hardening patches. The services expose only internal ClusterIP endpoints; ingress routes public `/api` to the gateway and `/` to the customer or employee frontend by host.

## Probes and self-healing

Backend Deployments use `/health/live` for startup/liveness and `/health/ready` for readiness. Liveness intentionally excludes dependencies; readiness checks Mongo critically and Redis/RabbitMQ non-critically where configured. During graceful shutdown readiness returns 503 before the HTTP server drains. Kubernetes can restart failed pods and remove unready pods from service endpoints.

## HPA and resources

Every application Deployment has CPU/memory requests and limits and an autoscaler based on 70% CPU or 80% memory. The base service limits are 500m/384Mi for most backend services, 500m/256Mi for gateway, and 150m/128Mi for frontends. The exact replica/max table is in [SCALABILITY.md](SCALABILITY.md).

## Ingress and load balancing

`nexus-ingress` uses ingress-nginx. `nexus.local` serves the customer UI; `employee.nexus.local` serves the staff UI; an unhosted rule falls back to customer UI. `/api` routes to the gateway. Ingress limits are 30 RPS/IP with burst multiplier 5, 50 concurrent connections/IP, and 60-second proxy read/send timeouts. Base ingress has no TLS; the AWS overlay adds Let's Encrypt TLS and redirect.

## Network policy

The default policy denies inbound traffic. Explicit policies allow ingress-nginx to gateway/frontends, frontend pods to gateway, gateway/admin to backend services, gateway to admin, backend pods to Redis, and transaction/admin to RabbitMQ. Egress is intentionally not restricted because services need DNS and external MongoDB/managed dependencies. Enforcement must be verified on the chosen CNI.

## Pod hardening

Backend and frontend patches disable service-account token mounting, run as non-root, set RuntimeDefault seccomp, drop all Linux capabilities, disable privilege escalation, and make the root filesystem read-only. Only an in-memory temporary mount is writable. Redis receives equivalent hardening with its data mount path.

## Deployment caveats

- RabbitMQ and Redis are single replicas in base manifests.
- The Redis manifest deliberately disables persistence because Redis is cache-only.
- RabbitMQ has no PVC in the supplied manifest.
- Base image references use `:latest`; use the AWS overlay or an image-promotion policy for reproducible releases.
- `LEDGER_SERVICE_URL` is configured but no ledger service Deployment/Service exists.
