import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request } from "express";
import mongoose from "mongoose";
import { cache, redisHealthCheck } from "../../src/cache/redis.ts";
import { AppError } from "../../src/errors.ts";
import {
  afterCursor,
  cursorPage,
  decodeCursor,
  encodeCursor,
  offsetPagination,
  parseLimit,
  parseOffsetPagination,
} from "../../src/http/pagination.ts";
import { memoryLogger } from "./helpers.ts";

const req = (query: Record<string, string>) => ({ query }) as unknown as Request;

describe("pagination", () => {
  it("clamps limit and page", () => {
    assert.equal(parseLimit(req({})), 20);
    assert.equal(parseLimit(req({ limit: "500" })), 100);
    assert.equal(parseLimit(req({ limit: "0" })), 1);
    assert.equal(parseLimit(req({ limit: "abc" }), 50), 50);
    assert.deepEqual(parseOffsetPagination(req({ page: "3", limit: "10" })), { page: 3, limit: 10, skip: 20 });
    assert.deepEqual(parseOffsetPagination(req({ page: "-2" })), { page: 1, limit: 20, skip: 0 });
  });

  it("reports totals for offset pages", () => {
    assert.deepEqual(offsetPagination({ page: 2, limit: 10, skip: 10 }, 25), {
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasMore: true,
    });
    assert.equal(offsetPagination({ page: 1, limit: 10, skip: 0 }, 0).totalPages, 1);
  });

  it("round-trips an _id cursor and rejects garbage", () => {
    const id = new mongoose.Types.ObjectId();
    const decoded = decodeCursor(encodeCursor({ _id: id }));
    assert.equal(String(decoded), String(id));
    assert.deepEqual(afterCursor(decoded), { _id: { $lt: decoded } });
    assert.equal(decodeCursor(undefined), null);
    assert.deepEqual(afterCursor(null), {});
    assert.throws(() => decodeCursor("not-a-cursor"), (e: unknown) => e instanceof AppError && e.status === 400);
  });

  it("uses the extra row only to signal another page", () => {
    const rows = [1, 2, 3].map(() => ({ _id: new mongoose.Types.ObjectId() }));
    const full = cursorPage(rows, 2);
    assert.equal(full.items.length, 2);
    assert.equal(full.pagination.hasMore, true);
    assert.equal(String(decodeCursor(full.pagination.nextCursor)), String(rows[1]!._id));

    const last = cursorPage(rows.slice(0, 2), 2);
    assert.equal(last.pagination.hasMore, false);
    assert.equal(last.pagination.nextCursor, null);
  });
});

describe("cache without Redis (fail open)", () => {
  it("passes every call through to the loader and never throws", async () => {
    const saved = { url: process.env.REDIS_URL, host: process.env.REDIS_HOST };
    delete process.env.REDIS_URL;
    delete process.env.REDIS_HOST;
    try {
      cache.init(memoryLogger().logger);
      assert.equal(cache.enabled, false);

      let calls = 0;
      const loader = async () => ({ n: ++calls });
      assert.deepEqual(await cache.wrap("t", "k", 60, loader), { n: 1 });
      assert.deepEqual(await cache.wrap("t", "k", 60, loader), { n: 2 });
      assert.deepEqual(await cache.wrapVersioned("t", ["ns"], "k", 60, loader), { n: 3 });

      assert.equal(await cache.get("k"), undefined);
      await cache.set("k", 1, 60);
      await cache.del("k");
      await cache.bump("ns");
      assert.deepEqual(await cache.versions(["a", "b"]), [0, 0]);
      // Rate limiting is skipped (null = allow) rather than blocking traffic.
      assert.equal(await cache.rateLimit("ip", 1, 1000), null);

      await assert.rejects(Promise.resolve().then(redisHealthCheck().check));
      assert.equal(redisHealthCheck().critical, false);
    } finally {
      if (saved.url !== undefined) process.env.REDIS_URL = saved.url;
      if (saved.host !== undefined) process.env.REDIS_HOST = saved.host;
      await cache.close();
    }
  });
});
