import express from "express";
import expressProxy from "express-http-proxy";

const app = express();

const services = [
  { prefix: "/api/auth", target: "http://localhost:3001" },
  { prefix: "/api/account", target: "http://localhost:3002" },
  { prefix: "/api/transaction", target: "http://localhost:3003" },
  { prefix: "/api/ledger", target: "http://localhost:3004" },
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
