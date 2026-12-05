import express from "express";
import cookieParser from "cookie-parser";
import { createServiceApp, finalizeServiceApp, mongoHealthCheck } from "@nexus/common";
import { SERVICE_NAME, logger } from "./platform.js";
import accountRouter from "./routes/account.routes.js";
import adminRouter from "./routes/admin.routes.js";

const app = createServiceApp({ service: SERVICE_NAME, logger, checks: [mongoHealthCheck()] });

app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

app.get("/", (_req, res) => {
  res.send("Account Service Running");
});

app.use("/api/account/admin", adminRouter);
app.use("/api/account", accountRouter);

finalizeServiceApp(app, logger);

export default app;
