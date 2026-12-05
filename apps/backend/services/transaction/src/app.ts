import express from "express";
import cookieParser from "cookie-parser";
import { createServiceApp, finalizeServiceApp, mongoHealthCheck } from "@nexus/common";
import { broker } from "./messaging/events.js";
import { SERVICE_NAME, logger } from "./platform.js";
import transactionRouter from "./routes/transaction.routes.js";

const app = createServiceApp({
  service: SERVICE_NAME,
  logger,
  // The broker is not critical: postings keep working and events wait in the outbox.
  checks: [mongoHealthCheck(), ...(broker ? [broker.healthCheck(false)] : [])],
});

app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

app.get("/", (_req, res) => {
  res.send("Transaction Service Running");
});

app.use("/api/transaction", transactionRouter);

finalizeServiceApp(app, logger);

export default app;
