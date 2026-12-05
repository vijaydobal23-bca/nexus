import { Redis, type RedisOptions } from "ioredis";
import client from "@prometheus-io/client";
import type { HealthCheck } from "../http/health.js";
import { registry } from "../http/metrics.js";
import type { Logger } from "../logger.js";

/**
 * Shared Redis cache for all services.
 *
 * Design rules:
 *  - Fail open. Redis is an optimisation, never a dependency: when it is not
 *    configured, unreachable or slow, every call falls through to the loader
 *    (MongoDB) instead of failing the request. Commands time out quickly and
 *    are not queued while disconnected, so an outage costs milliseconds.
 *  - Never cache anything used for a money decision. Balance checks inside a
 *    posting transaction always read MongoDB; cached balances are display-only
 *    and are deleted right after every posting commits.
 *  - Invalidate by version. List caches (pages, filters) live under a namespace
 *    whose version number is part of the key; a write bumps the version, which
 *    orphans every cached page at once (they expire by TTL). No KEYS/SCAN.
 *  - Keys that hold per-user data always contain the user id, and callers
 *    authorise the request before reading the cache.
 *
 * Configuration (all optional):
 *   REDIS_URL                      redis[s]://user:pass@host:port/db, or
 *   REDIS_HOST, REDIS_PORT, REDIS_USERNAME, REDIS_PASSWORD (or REDIS_PASS)
 *   REDIS_TLS=true                 use TLS (implied by a rediss:// URL)
 *   REDIS_KEY_PREFIX               default "nexus:"
 *   CACHE_ENABLED=false            turn caching off without removing the config
 *   REDIS_COMMAND_TIMEOUT_MS       default 500
 */

const cacheOperations = new client.Counter({
  name: "cache_operations_total",
  help: "Cache lookups by cache name and outcome (hit, miss, error, bypass)",
  labelNames: ["cache", "outcome"] as const,
  registers: [registry],
});

const VERSION_NS = "ver:";
const RATE_NS = "rl:";

// INCR the window counter and set its expiry on first use, atomically.
const RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('PTTL', KEYS[1])}
`;

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetMs: number;
}

class Cache {
  private redis: Redis | null = null;
  private logger: Logger | null = null;
  private readonly inflight = new Map<string, Promise<unknown>>();
  private prefix = "nexus:";

  /** Connects when Redis is configured; otherwise caching stays disabled. Never throws. */
  init(logger: Logger): void {
    if (this.redis) return;
    this.logger = logger;
    this.prefix = process.env.REDIS_KEY_PREFIX ?? "nexus:";

    const enabled = (process.env.CACHE_ENABLED ?? "true").toLowerCase() !== "false";
    const url = process.env.REDIS_URL?.trim();
    const host = process.env.REDIS_HOST?.trim();
    if (!enabled || (!url && !host)) {
      logger.info("Redis cache disabled (REDIS_URL/REDIS_HOST not set or CACHE_ENABLED=false)");
      return;
    }

    const useTls = (process.env.REDIS_TLS ?? "").toLowerCase() === "true";
    const options: RedisOptions = {
      lazyConnect: false,
      connectTimeout: 5_000,
      commandTimeout: Number(process.env.REDIS_COMMAND_TIMEOUT_MS) || 500,
      // Fail fast while disconnected instead of queueing requests behind a dead socket.
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      retryStrategy: (attempt) => Math.min(attempt * 500, 10_000),
      ...(useTls ? { tls: {} } : {}),
    };

    this.redis = url
      ? new Redis(url, options)
      : new Redis({
          ...options,
          host,
          port: Number(process.env.REDIS_PORT) || 6379,
          username: process.env.REDIS_USERNAME || undefined,
          password: process.env.REDIS_PASSWORD || process.env.REDIS_PASS || undefined,
        });

    let warned = false;
    this.redis.on("ready", () => {
      warned = false;
      logger.info("Redis cache connected");
    });
    this.redis.on("error", (error) => {
      // Reconnects run every few seconds: log the first failure, not every retry.
      if (!warned) logger.warn({ err: error }, "Redis unavailable, serving without cache");
      warned = true;
    });
  }

  get enabled(): boolean {
    return this.redis?.status === "ready";
  }

  private key(key: string): string {
    return this.prefix + key;
  }

  async get<T>(key: string): Promise<T | undefined> {
    if (!this.enabled) return undefined;
    try {
      const raw = await this.redis!.get(this.key(key));
      return raw === null ? undefined : (JSON.parse(raw) as T);
    } catch (error) {
      this.logger?.debug({ err: error, key }, "Cache get failed");
      return undefined;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.enabled || value === undefined) return;
    try {
      await this.redis!.set(this.key(key), JSON.stringify(value), "EX", Math.max(1, Math.round(ttlSeconds)));
    } catch (error) {
      this.logger?.debug({ err: error, key }, "Cache set failed");
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.enabled || keys.length === 0) return;
    try {
      await this.redis!.del(...keys.map((k) => this.key(k)));
    } catch (error) {
      this.logger?.warn({ err: error, keys }, "Cache delete failed");
    }
  }

  /**
   * Read-through cache. Concurrent misses for the same key in this process share
   * one loader call (no stampede on MongoDB when a hot key expires).
   */
  async wrap<T>(name: string, key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    if (!this.enabled) {
      cacheOperations.inc({ cache: name, outcome: "bypass" });
      return loader();
    }

    const cached = await this.get<T>(key);
    if (cached !== undefined) {
      cacheOperations.inc({ cache: name, outcome: "hit" });
      return cached;
    }
    cacheOperations.inc({ cache: name, outcome: "miss" });

    const pending = this.inflight.get(key) as Promise<T> | undefined;
    if (pending) return pending;

    const load = (async () => {
      try {
        const value = await loader();
        await this.set(key, value, ttlSeconds);
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, load);
    return load;
  }

  /** Current versions of the given namespaces (0 when never bumped or Redis is down). */
  async versions(namespaces: string[]): Promise<number[]> {
    if (!this.enabled || namespaces.length === 0) return namespaces.map(() => 0);
    try {
      const values = await this.redis!.mget(...namespaces.map((ns) => this.key(VERSION_NS + ns)));
      return values.map((v) => Number(v) || 0);
    } catch {
      return namespaces.map(() => 0);
    }
  }

  /**
   * Read-through cache for data that belongs to one or more namespaces (for
   * example a page of one user's transactions). Bumping any of the namespaces
   * invalidates the entry.
   */
  async wrapVersioned<T>(
    name: string,
    namespaces: string[],
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>
  ): Promise<T> {
    if (!this.enabled) {
      cacheOperations.inc({ cache: name, outcome: "bypass" });
      return loader();
    }
    const versions = await this.versions(namespaces);
    return this.wrap(name, `${key}@${versions.join(".")}`, ttlSeconds, loader);
  }

  /** Invalidates every versioned entry in the namespaces. */
  async bump(...namespaces: string[]): Promise<void> {
    if (!this.enabled || namespaces.length === 0) return;
    try {
      const pipeline = this.redis!.pipeline();
      for (const ns of namespaces) {
        const versionKey = this.key(VERSION_NS + ns);
        pipeline.incr(versionKey);
        // Versions only need to outlive the entries they guard.
        pipeline.expire(versionKey, 7 * 24 * 3600);
      }
      await pipeline.exec();
    } catch (error) {
      this.logger?.warn({ err: error, namespaces }, "Cache invalidation failed");
    }
  }

  /**
   * Increments a counter that expires ttlSeconds after its first increment.
   * Returns null when Redis is unavailable (callers fail open).
   */
  async increment(key: string, ttlSeconds: number): Promise<number | null> {
    if (!this.enabled) return null;
    try {
      const [count] = (await this.redis!.eval(
        RATE_LIMIT_SCRIPT,
        1,
        this.key(key),
        String(ttlSeconds * 1000)
      )) as [number, number];
      return count;
    } catch {
      return null;
    }
  }

  /** Reads a counter written by increment(); 0 when absent or Redis is down. */
  async count(key: string): Promise<number> {
    if (!this.enabled) return 0;
    try {
      return Number(await this.redis!.get(this.key(key))) || 0;
    } catch {
      return 0;
    }
  }

  /**
   * Fixed-window rate limit shared by every replica. Returns null when Redis is
   * unavailable: callers must then allow the request (fail open).
   */
  async rateLimit(bucket: string, limit: number, windowMs: number): Promise<RateLimitResult | null> {
    if (!this.enabled) return null;
    try {
      const window = Math.floor(Date.now() / windowMs);
      const [count, ttl] = (await this.redis!.eval(
        RATE_LIMIT_SCRIPT,
        1,
        this.key(`${RATE_NS}${bucket}:${window}`),
        String(windowMs)
      )) as [number, number];
      return {
        allowed: count <= limit,
        limit,
        remaining: Math.max(0, limit - count),
        resetMs: ttl > 0 ? ttl : windowMs,
      };
    } catch {
      return null;
    }
  }

  async close(): Promise<void> {
    const redis = this.redis;
    this.redis = null;
    if (!redis) return;
    try {
      await redis.quit();
    } catch {
      redis.disconnect();
    }
  }
}

/** Process-wide cache. Call cache.init(logger) once at startup. */
export const cache = new Cache();

/** Reported on /health/ready but never makes a service unready: the cache fails open. */
export function redisHealthCheck(): HealthCheck {
  return {
    name: "redis",
    critical: false,
    check() {
      if (!cache.enabled) throw new Error("not connected (serving without cache)");
    },
  };
}
