import express from "express";
import cookieParser from "cookie-parser";
import { createServiceApp, finalizeServiceApp, mongoHealthCheck } from "@nexus/common";
import { broker } from "./messaging/rabbitmq.js";
import { SERVICE_NAME, logger } from "./platform.js";
import adminRouter from "./routes/admin.routes.js";
import employeeRouter from "./routes/employee.routes.js";

const app = createServiceApp({
  service: SERVICE_NAME,
  logger,
  // The broker is not critical: synchronous admin APIs keep working and events wait in the outbox.
  checks: [mongoHealthCheck(), broker.healthCheck(false)],
});

app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

app.get("/", (_req, res) => {
  res.send("Admin & Employee Service Running");
});

app.use("/api/admin/employee", employeeRouter);
app.use("/api/admin", adminRouter);

finalizeServiceApp(app, logger);

export default app;
