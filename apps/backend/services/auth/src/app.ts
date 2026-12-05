import express from "express";
import cookieParser from "cookie-parser";
import { createServiceApp, finalizeServiceApp, mongoHealthCheck } from "@nexus/common";
import { SERVICE_NAME, logger } from "./platform.js";
import authRouter from "./routes/auth.routes.js";
import adminRouter from "./routes/admin.routes.js";

const app = createServiceApp({ service: SERVICE_NAME, logger, checks: [mongoHealthCheck()] });

app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "auth" });
});

app.use("/api/auth/admin", adminRouter);
app.use("/api/auth", authRouter);

finalizeServiceApp(app, logger);

export default app;
