import cookieParser from "cookie-parser";
import expressProxy from "express-http-proxy";
import {
  AppError,
  createServiceApp,
  finalizeServiceApp,
  redisHealthCheck,
  requireJsonBody,
} from "@nexus/common";
import { blockSuspiciousClients, checkOrigin, edgeAuth } from "./edgeSecurity.js";
import { SERVICE_NAME, logger } from "./platform.js";
import { rateLimit } from "./rateLimit.js";

/**
 * Edge pipeline (in order): secure headers + safe query parsing (common) ->
 * scanner block -> rate limit / slow-down -> CSRF origin check -> JSON-only
 * bodies -> authentication + coarse role check -> proxy (body size capped).
 * Upstream responses are passed through untouched.
 */
const app = createServiceApp({
  service: SERVICE_NAME,
  logger,
  envelope: false,
  compress: true,
  checks: [redisHealthCheck()],
});

// Banking data must never be stored by browsers or shared proxies (set first,
// so it also covers 401/403/429 responses from the edge checks).
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

app.use(blockSuspiciousClients());
app.use(rateLimit());
app.use(checkOrigin());
app.use("/api", requireJsonBody());
app.use(cookieParser());
app.use(edgeAuth());

app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "api-gateway" });
});

const MAX_BODY = process.env.MAX_REQUEST_BODY || "200kb";

const services = [
  { prefix: "/api/auth", target: process.env.AUTH_SERVICE_URL || "http://localhost:3001" },
  { prefix: "/api/account", target: process.env.ACCOUNT_SERVICE_URL || "http://localhost:3002" },
  { prefix: "/api/transaction", target: process.env.TRANSACTION_SERVICE_URL || "http://localhost:3003" },
  { prefix: "/api/admin", target: process.env.ADMIN_SERVICE_URL || "http://localhost:3005" },
];

for (const { prefix, target } of services) {
  app.use(
    prefix,
    expressProxy(target, {
      proxyReqPathResolver: (req) => `${prefix}${req.url}`,
      // Bodies above the cap are rejected (413) before reaching a service.
      limit: MAX_BODY,
      // The gateway compresses for the client; ask upstreams for plain bodies.
      proxyReqOptDecorator: (opts) => {
        if (opts.headers) delete opts.headers["accept-encoding"];
        return opts;
      },
      timeout: Number(process.env.UPSTREAM_TIMEOUT_MS) || 15_000,
      // Unreachable or timed-out upstream: a JSON 502/504 instead of a hang or HTML page.
      proxyErrorHandler: (err, _res, next) => {
        const timedOut = err?.code === "ECONNRESET" || err?.code === "ETIMEDOUT" || err?.message?.includes("timeout");
        logger.warn({ upstream: prefix, code: err?.code }, "Upstream request failed");
        next(
          timedOut
            ? new AppError(504, "GATEWAY_TIMEOUT", "Upstream service timed out", { expose: true })
            : new AppError(502, "BAD_GATEWAY", "Upstream service unavailable", { expose: true })
        );
      },
    })
  );
}

finalizeServiceApp(app, logger);

export default app;
