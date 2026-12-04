import express from "express";
import expressProxy from "express-http-proxy";

const app = express();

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
    })
  );
}

export default app;
