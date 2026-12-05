import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import express from "express";
import { z } from "zod";
import { getCorrelationId } from "../../src/context.ts";
import { AppError, ConflictError } from "../../src/errors.ts";
import { createServiceApp, finalizeServiceApp } from "../../src/http/app.ts";
import { sendData } from "../../src/http/envelope.ts";
import { healthState } from "../../src/http/health.ts";
import { validate } from "../../src/http/validate.ts";
import { listen, memoryLogger } from "./helpers.ts";

describe("service app pipeline", () => {
  const { logger, lines } = memoryLogger();
  let server: Awaited<ReturnType<typeof listen>>;
  let brokerUp = true;

  before(async () => {
    const app = createServiceApp({
      service: "test",
      logger,
      checks: [
        { name: "db", check: () => undefined },
        {
          name: "broker",
          critical: false,
          check: () => {
            if (!brokerUp) throw new Error("down");
          },
        },
      ],
    });
    app.use(express.json({ limit: "1kb" }));
    app.get("/legacy", (_req, res) => {
      res.json({ message: "ok", balance: 10 });
    });
    app.get("/legacy-fail", (_req, res) => {
      res.status(400).json({ message: "Insufficient balance", success: false });
    });
    app.get("/data", (_req, res) => {
      sendData(res, { id: 1 }, 201);
    });
    app.get("/context", (_req, res) => {
      res.json({ seen: getCorrelationId() });
    });
    app.get("/conflict", () => {
      throw new ConflictError("Already decided", { status: "ACTIVE" });
    });
    app.get("/boom", async () => {
      throw new Error("database password is hunter2");
    });
    app.get("/hidden", () => {
      throw new AppError(500, "LEDGER_DRIFT", "internal detail");
    });
    app.get("/items/:id", (_req, res) => {
      res.json({ ok: true });
    });
    app.post(
      "/validated",
      validate({
        body: z.object({ amount: z.number().positive() }),
        query: z.object({ page: z.coerce.number().int().min(1).default(1) }),
      }),
      (req, res) => {
        res.json({ body: req.body, page: (req.query as unknown as { page: number }).page });
      }
    );
    finalizeServiceApp(app, logger);
    server = await listen(app);
  });

  after(async () => {
    await server.close();
  });

  it("generates a correlation id and echoes a valid incoming one", async () => {
    const generated = await fetch(`${server.url}/legacy`);
    assert.match(generated.headers.get("x-correlation-id") ?? "", /^[0-9a-f-]{36}$/);

    const echoed = await fetch(`${server.url}/context`, { headers: { "x-correlation-id": "abc-123" } });
    assert.equal(echoed.headers.get("x-correlation-id"), "abc-123");
    assert.equal((await echoed.json()).seen, "abc-123");

    const invalid = await fetch(`${server.url}/legacy`, { headers: { "x-correlation-id": "bad id with spaces" } });
    assert.notEqual(invalid.headers.get("x-correlation-id"), "bad id with spaces");
  });

  it("keeps legacy fields and adds success + correlationId", async () => {
    const res = await fetch(`${server.url}/legacy`, { headers: { "x-correlation-id": "c1" } });
    assert.deepEqual(await res.json(), { message: "ok", balance: 10, success: true, correlationId: "c1" });
  });

  it("adds an error object to legacy failure bodies", async () => {
    const res = await fetch(`${server.url}/legacy-fail`);
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.message, "Insufficient balance");
    assert.deepEqual(body.error, { code: "BAD_REQUEST", message: "Insufficient balance" });
  });

  it("sendData produces the new envelope", async () => {
    const res = await fetch(`${server.url}/data`);
    const body = await res.json();
    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.deepEqual(body.data, { id: 1 });
  });

  it("maps AppError to its status, code and details", async () => {
    const res = await fetch(`${server.url}/conflict`);
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.deepEqual(body.error, { code: "CONFLICT", message: "Already decided", details: { status: "ACTIVE" } });
    assert.equal(body.message, "Already decided");
  });

  it("never leaks unexpected error messages, but logs them", async () => {
    const res = await fetch(`${server.url}/boom`);
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error.code, "INTERNAL_ERROR");
    assert.ok(!JSON.stringify(body).includes("hunter2"));
    assert.ok(lines.some((line) => line.message === "Unhandled request error"));

    const hidden = await (await fetch(`${server.url}/hidden`)).json();
    assert.equal(hidden.error.code, "LEDGER_DRIFT");
    assert.equal(hidden.error.message, "Internal server error");
  });

  it("rejects malformed and oversized JSON with 400/413", async () => {
    const malformed = await fetch(`${server.url}/validated`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).error.code, "MALFORMED_JSON");

    const large = await fetch(`${server.url}/validated`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amount: 1, pad: "x".repeat(2048) }),
    });
    assert.equal(large.status, 413);
  });

  it("validates and coerces body and query", async () => {
    const ok = await fetch(`${server.url}/validated?page=3`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amount: 5, extra: "stripped" }),
    });
    assert.deepEqual(await ok.json(), { body: { amount: 5 }, page: 3, success: true, correlationId: ok.headers.get("x-correlation-id") });

    const bad = await fetch(`${server.url}/validated?page=0`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amount: -1 }),
    });
    const body = await bad.json();
    assert.equal(bad.status, 400);
    assert.equal(body.error.code, "VALIDATION_ERROR");
    const paths = body.error.details.map((d: { path: string }) => d.path).sort();
    assert.deepEqual(paths, ["body.amount", "query.page"]);
  });

  it("returns a JSON 404 for unknown routes", async () => {
    const res = await fetch(`${server.url}/nope`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, "NOT_FOUND");
  });

  it("reports liveness and readiness; non-critical failures do not fail readiness", async () => {
    assert.equal((await fetch(`${server.url}/health/live`)).status, 200);
    assert.equal((await fetch(`${server.url}/health/ready`)).status, 200);

    brokerUp = false;
    const degraded = await fetch(`${server.url}/health/ready`);
    assert.equal(degraded.status, 200);
    const checks = (await degraded.json()).checks;
    assert.equal(checks.find((c: { name: string }) => c.name === "broker").status, "down");
    brokerUp = true;

    healthState.shuttingDown = true;
    assert.equal((await fetch(`${server.url}/health/ready`)).status, 503);
    assert.equal((await fetch(`${server.url}/health/live`)).status, 200);
    healthState.shuttingDown = false;
  });

  it("exposes Prometheus metrics labelled by route pattern, not raw URL", async () => {
    await fetch(`${server.url}/items/abc123`);
    const text = await (await fetch(`${server.url}/metrics`)).text();
    assert.match(text, /http_request_duration_seconds_bucket\{[^}]*route="\/items\/:id"/);
    assert.ok(!text.includes("abc123"));
    assert.match(text, /http_request_errors_total\{[^}]*class="5xx"/);
    assert.match(text, /service="test"/);
  });
});
