import type { RequestHandler } from "express";
import { cache } from "@nexus/common";

/**
 * Edge rate limiting + slow-down, shared by all gateway replicas through Redis.
 * Fails open: when Redis is unavailable, requests are not limited.
 *
 *   RATE_LIMIT_PER_MIN       general API budget per client IP (default 300)
 *   AUTH_RATE_LIMIT_PER_MIN  login/register/refresh budget per IP (default 20)
 */
const WINDOW_MS = 60_000;
const generalLimit = Number(process.env.RATE_LIMIT_PER_MIN) || 300;
const authLimit = Number(process.env.AUTH_RATE_LIMIT_PER_MIN) || 20;

const SENSITIVE_AUTH = /^\/api\/auth\/(login|register|refresh)\b/;

export function rateLimit(): RequestHandler {
  return async (req, res, next) => {
    if (!req.path.startsWith("/api/")) return next();

    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const sensitive = req.method === "POST" && SENSITIVE_AUTH.test(req.path);
    const [bucket, limit] = sensitive ? [`auth:${ip}`, authLimit] : [`api:${ip}`, generalLimit];

    const result = await cache.rateLimit(bucket, limit, WINDOW_MS);
    if (!result) return next();

    res.setHeader("RateLimit-Limit", String(result.limit));
    res.setHeader("RateLimit-Remaining", String(result.remaining));
    res.setHeader("RateLimit-Reset", String(Math.ceil(result.resetMs / 1000)));

    if (!result.allowed) {
      res.setHeader("Retry-After", String(Math.ceil(result.resetMs / 1000)));
      return res.status(429).json({
        success: false,
        message: "Too many requests, please slow down",
        error: { code: "RATE_LIMITED", message: "Too many requests, please slow down" },
      });
    }
    // Speed bump: past 60% of the budget, each request waits a little longer
    // (100 ms per extra request, max 2 s). Slows scripted abuse well before the
    // hard limit while normal users never notice.
    const used = result.limit - result.remaining;
    const delayAfter = Math.floor(result.limit * 0.6);
    if (used > delayAfter) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(2000, (used - delayAfter) * 100)));
    }
    return next();
  };
}
