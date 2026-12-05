# Redis and caching

## Role

Redis is an optimization and shared edge-control store, never the source of truth for money. The common cache initializes only when `REDIS_URL` or `REDIS_HOST` is configured and remains fail-open when disabled, disconnected, timed out, or unavailable. Commands use a 500 ms default timeout, no offline queue, and at most one retry per request.

## Cached data and TTLs

| Cache | Key/namespace | TTL | Invalidation |
|---|---|---:|---|
| Display balance | `balance:<accountId>` | 60s | Delete after every posting |
| User account list | `accounts:user:<userId>` | 120s | Delete on request/approval/rejection/system-account change |
| User transaction history | `tx:user:<userId>` versioned | 120s | Bump affected user namespace after posting |
| Account request pages/stats | `account-requests` versioned | 60s | Bump after account request/decision |
| Staff/user lists | `users` versioned | 120s | Bump after registration/employee create/disable |
| Audit logs | cursor/filter key | 15s | TTL only; new rows arrive asynchronously |
| Login failure counter | hashed email key | configurable, 15m default | Expiry or successful login delete |
| Gateway rate-limit windows | `rl:<bucket>:<window>` | 60s | Natural expiry |

## Pattern used

`cache.wrap` implements read-through/cache-aside behavior: read Redis, invoke the loader on miss, then set with TTL. An in-process `inflight` map coalesces concurrent misses within one process. `wrapVersioned` embeds namespace versions in keys; a write increments a version instead of scanning/deleting all pages. There is no write-through or read-through Redis database integration beyond these loaders.

## Consistency

Balance invalidation happens after the MongoDB posting commits. A Redis failure may leave stale cache entries until TTL, so the service deliberately never uses `cachedBalance` for authorization or money decisions. Version bumps can also be missed during a Redis outage; TTL bounds the resulting staleness. Per-user keys include a user ID, and controllers authorize before retrieving scoped data.

## Rate limiting

The gateway shares fixed-window counters through Redis across replicas: 300 general API requests/minute/IP by default and 20 login/register/refresh requests/minute/IP. Requests past 60% of the allowance incur a progressive delay capped at two seconds; the hard limit returns 429 with `Retry-After`. If Redis is unavailable, the limiter fails open. Kubernetes ingress adds a separate 30 requests/second/IP and 50 concurrent-connection limit.

## Redis deployment

The Kubernetes Redis is one replica, password-protected, capped at 128 MB, configured with `allkeys-lru`, no RDB snapshot, and no AOF. That matches the cache-only role but loses all keys on pod loss and is a single rate-limit coordination point.

## Cache lifecycle

```mermaid
flowchart TD
  W[Domain write commits] --> I[Delete key or bump namespace]
  RQ[Read request] --> E{Redis ready?}
  E -- no --> DB[Load MongoDB directly]
  E -- yes --> H{Key hit?}
  H -- yes --> RESP[Return cached value]
  H -- no --> LOAD[Load MongoDB]
  LOAD --> SET[Set JSON value with TTL]
  SET --> RESP
  I --> NEXT[Next read uses new version / misses]
  RP[Redis outage] --> DB
```

## Recommendations

- Use a managed Redis or Redis Sentinel/Cluster for multi-node production rate-limit coordination.
- Add dashboards/alerts for `cache_operations_total{outcome}` and compare hit/miss rates by cache name.
- Consider a short stale-while-revalidate policy for non-financial lists only; retain strict post-write invalidation for balances/history.
- Avoid treating Redis availability as proof of freshness; the existing code's display-only balance boundary should remain.
