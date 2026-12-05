import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createServiceApp, finalizeServiceApp } from "../../src/http/app.ts";
import {
  bodyParsers,
  isStrongPassword,
  requireJsonBody,
  safeQueryParser,
  sanitizeValue,
} from "../../src/http/security.ts";
import { listen, memoryLogger } from "./helpers.ts";

describe("security helpers", () => {
  it("collapses repeated query parameters and drops operator keys", () => {
    const q = safeQueryParser("status=PENDING&status=ALL&$where=1&a.b=2&__proto__=x&limit=5");
    assert.deepEqual({ ...q }, { status: "ALL", limit: "5" });
    assert.equal(safeQueryParser(`x=${"a".repeat(2000)}`).x?.length, 512);
  });

  it("strips MongoDB operators and prototype keys from bodies at any depth", () => {
    const dirty = JSON.parse(
      '{"email":{"$gt":""},"profile":{"$where":"sleep(1)","name":"ok","a.b":1},"list":[{"$ne":1,"v":2}],"__proto__":{"admin":true}}'
    );
    const clean = sanitizeValue(dirty);
    assert.deepEqual(clean, { email: {}, profile: { name: "ok" }, list: [{ v: 2 }] });
    assert.equal(({} as any).admin, undefined);
  });

  it("enforces the password policy", () => {
    assert.equal(isStrongPassword("short1"), false);
    assert.equal(isStrongPassword("allletters"), false);
    assert.equal(isStrongPassword("12345678"), false);
    assert.equal(isStrongPassword("Passw0rdOK"), true);
    assert.equal(isStrongPassword("a1".repeat(40)), false, "over bcrypt's 72-byte limit");
    assert.equal(isStrongPassword(undefined), false);
  });
});

describe("service app security", () => {
  const { logger } = memoryLogger();
  let server: Awaited<ReturnType<typeof listen>>;

  before(async () => {
    const app = createServiceApp({ service: "test", logger });
    app.use(requireJsonBody());
    app.use(...bodyParsers("1kb"));
    app.get("/echo-query", (req, res) => res.json({ query: req.query }));
    app.post("/echo-body", (req, res) => res.json({ body: req.body }));
    finalizeServiceApp(app, logger);
    server = await listen(app);
  });
  after(() => server.close());

  it("sends secure headers and hides the framework", async () => {
    const res = await fetch(`${server.url}/health/live`);
    assert.equal(res.headers.get("x-powered-by"), null);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.match(res.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.match(res.headers.get("strict-transport-security") ?? "", /max-age=31536000/);
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  });

  it("parses queries without pollution", async () => {
    const res = await fetch(`${server.url}/echo-query?status=A&status=B&$gt=1`);
    assert.deepEqual((await res.json()).query, { status: "B" });
  });

  it("sanitises JSON bodies", async () => {
    const res = await fetch(`${server.url}/echo-body`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: { $ne: null }, password: "x" }),
    });
    assert.deepEqual((await res.json()).body, { email: {}, password: "x" });
  });

  it("rejects non-JSON bodies (415) and oversized bodies (413)", async () => {
    const form = await fetch(`${server.url}/echo-body`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "email=x",
    });
    assert.equal(form.status, 415);

    const big = await fetch(`${server.url}/echo-body`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ x: "a".repeat(5000) }),
    });
    assert.equal(big.status, 413);
  });
});
