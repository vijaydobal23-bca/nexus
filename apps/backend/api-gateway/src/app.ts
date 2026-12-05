import expressProxy from "express-http-proxy";
import { AppError, createServiceApp, finalizeServiceApp, redisHealthCheck } from "@nexus/common";
import { SERVICE_NAME, logger } from "./platform.js";
import { rateLimit } from "./rateLimit.js";

/**
 * Responses are proxied untouched (no envelope rewriting). The correlation
 * middleware sets x-correlation-id on the incoming request, so it is forwarded
 * to every upstream service. Auth, rate limiting and validation at the edge
 * arrive in Phase E.
 */
const app = createServiceApp({
  service: SERVICE_NAME,
  logger,
  envelope: false,
  compress: true,
  checks: [redisHealthCheck()],
});

app.use(rateLimit());

// Banking data must never be stored by browsers or shared proxies.
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "api-gateway" });
});

const services = [
  { prefix: "/api/auth", target: process.env.AUTH_SERVICE_URL || "http://localhost:3001" },
  { prefix: "/api/account", target: process.env.ACCOUNT_SERVICE_URL || "http://localhost:3002" },
  { prefix: "/api/transaction", target: process.env.TRANSACTION_SERVICE_URL || "http://localhost:3003" },
  { prefix: "/api/ledger", target: process.env.LEDGER_SERVICE_URL || "http://localhost:3004" },
  { prefix: "/api/admin", target: process.env.ADMIN_SERVICE_URL || "http://localhost:3005" },
];

for (const { prefix, target } of services) {
  app.use(
    prefix,
    expressProxy(target, {
      proxyReqPathResolver: (req) => `${prefix}${req.url}`,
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
