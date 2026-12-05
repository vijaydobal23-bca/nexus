import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync } from "node:crypto";
import { after, before, describe, it } from "node:test";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { createAuthMiddleware, createJwtVerifier } from "../../src/auth/jwt.ts";
import { createServiceApp, finalizeServiceApp } from "../../src/http/app.ts";
import { UserRole } from "../../src/types.ts";
import { listen, memoryLogger } from "./helpers.ts";

const SECRET = "test-secret-value-that-is-long-enough-32";
const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

describe("JWT verifier", () => {
  it("verifies HS256 tokens and strips unknown claims", () => {
    const verifier = createJwtVerifier({ secret: SECRET });
    const token = jwt.sign({ id: "u1", role: "user", extra: "x" }, SECRET, { expiresIn: 60 });
    assert.deepEqual(verifier.verify(token), { id: "u1", role: "user" });
    assert.equal(verifier.algorithm, "HS256");
  });

  it("verifies RS256 tokens with issuer and audience", () => {
    const verifier = createJwtVerifier({ publicKey, issuer: "nexus-auth", audience: "nexus" });
    const token = jwt.sign({ id: "e1", role: "employee", permissions: ["cash.deposit"] }, privateKey, {
      algorithm: "RS256",
      issuer: "nexus-auth",
      audience: "nexus",
      expiresIn: 60,
    });
    assert.deepEqual(verifier.verify(token), { id: "e1", role: "employee", permissions: ["cash.deposit"] });

    const wrongAudience = jwt.sign({ id: "e1", role: "employee" }, privateKey, {
      algorithm: "RS256",
      issuer: "nexus-auth",
      audience: "other",
    });
    assert.throws(() => verifier.verify(wrongAudience));
  });

  it("rejects algorithm confusion: an HS256 token signed with the public key", () => {
    const verifier = createJwtVerifier({ publicKey });
    // jsonwebtoken refuses to sign HS256 with a PEM key, so build the token by hand.
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ id: "x", role: "manager" })).toString("base64url");
    const signature = createHmac("sha256", publicKey).update(`${header}.${payload}`).digest("base64url");
    assert.throws(() => verifier.verify(`${header}.${payload}.${signature}`));
  });

  it("rejects expired tokens, bad roles and unsigned tokens", () => {
    const verifier = createJwtVerifier({ secret: SECRET });
    const expired = jwt.sign({ id: "u1", role: "user", exp: Math.floor(Date.now() / 1000) - 60 }, SECRET);
    assert.throws(() => verifier.verify(expired));
    assert.throws(() => verifier.verify(jwt.sign({ id: "u1", role: "root" }, SECRET)));
    assert.throws(() => verifier.verify(jwt.sign({ id: "u1", role: "user" }, "", { algorithm: "none" })));
  });

  it("requires a key", () => {
    assert.throws(() => createJwtVerifier({}));
  });
});

describe("auth middleware", () => {
  const { logger } = memoryLogger();
  let server: Awaited<ReturnType<typeof listen>>;
  const sign = (payload: object) => jwt.sign(payload, SECRET, { expiresIn: 60 });

  before(async () => {
    const auth = createAuthMiddleware(createJwtVerifier({ secret: SECRET }));
    const app = createServiceApp({ service: "auth-test", logger });
    app.use(cookieParser());
    app.get("/me", auth.authenticate, (req, res) => {
      res.json({ user: req.user, hasToken: Boolean(req.accessToken) });
    });
    app.get("/admin", auth.authorize(UserRole.MANAGER), (_req, res) => {
      res.json({ ok: true });
    });
    app.get("/deposit", auth.requirePermission("cash.deposit"), (_req, res) => {
      res.json({ ok: true });
    });
    finalizeServiceApp(app, logger);
    server = await listen(app);
  });

  after(async () => {
    await server.close();
  });

  it("keeps the previous 401 messages", async () => {
    const missing = await fetch(`${server.url}/me`);
    assert.equal(missing.status, 401);
    assert.equal((await missing.json()).message, "Access token missing");

    const invalid = await fetch(`${server.url}/me`, { headers: { authorization: "Bearer nope" } });
    assert.equal(invalid.status, 401);
    assert.equal((await invalid.json()).message, "Invalid or expired access token");
  });

  it("accepts the token from the cookie or the Bearer header", async () => {
    const token = sign({ id: "u1", role: "user" });
    const viaHeader = await (await fetch(`${server.url}/me`, { headers: { authorization: `Bearer ${token}` } })).json();
    assert.deepEqual(viaHeader.user, { id: "u1", role: "user" });
    assert.equal(viaHeader.hasToken, true);

    const viaCookie = await (await fetch(`${server.url}/me`, { headers: { cookie: `accessToken=${token}` } })).json();
    assert.deepEqual(viaCookie.user, { id: "u1", role: "user" });
  });

  it("enforces roles with the previous 403 message", async () => {
    const user = sign({ id: "u1", role: "user" });
    const forbidden = await fetch(`${server.url}/admin`, { headers: { authorization: `Bearer ${user}` } });
    assert.equal(forbidden.status, 403);
    assert.equal((await forbidden.json()).message, "Forbidden: insufficient role");

    const manager = sign({ id: "m1", role: "manager" });
    assert.equal((await fetch(`${server.url}/admin`, { headers: { authorization: `Bearer ${manager}` } })).status, 200);
  });

  it("enforces permissions: managers implicitly, employees explicitly, customers never", async () => {
    const call = (payload: object) =>
      fetch(`${server.url}/deposit`, { headers: { authorization: `Bearer ${sign(payload)}` } }).then((r) => r.status);
    assert.equal(await call({ id: "m1", role: "manager" }), 200);
    assert.equal(await call({ id: "e1", role: "employee", permissions: ["cash.deposit"] }), 200);
    assert.equal(await call({ id: "e2", role: "employee" }), 403);
    assert.equal(await call({ id: "u1", role: "user", permissions: ["cash.deposit"] }), 403);
  });
});
