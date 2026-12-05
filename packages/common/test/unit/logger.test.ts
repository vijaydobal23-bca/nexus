import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runWithContext } from "../../src/context.ts";
import { maskAccountNumber } from "../../src/logger.ts";
import { memoryLogger } from "./helpers.ts";

describe("logger", () => {
  it("removes secrets and masks account numbers", () => {
    const { logger, lines } = memoryLogger();
    logger.info(
      {
        password: "hunter2",
        body: { password: "hunter2", refreshToken: "rt", idempotencyKey: "k" },
        headers: { authorization: "Bearer abc", cookie: "accessToken=abc" },
        account: { assignedAccountNumber: "NXBK1234567890" },
        accountNumber: "NXBK1234567890",
      },
      "hello"
    );
    const line = lines[0]!;
    const text = JSON.stringify(line);
    assert.ok(!text.includes("hunter2"));
    assert.ok(!text.includes("Bearer abc"));
    assert.ok(!text.includes("accessToken=abc"));
    assert.ok(!text.includes("NXBK1234567890"));
    assert.equal(line.password, "[REDACTED]");
    assert.equal(line.body.refreshToken, "[REDACTED]");
    assert.equal(line.account.assignedAccountNumber, "********7890");
    assert.equal(line.accountNumber, "********7890");
    assert.equal(line.service, "test");
    assert.equal(line.message, "hello");
  });

  it("adds the correlation id from the current context", () => {
    const { logger, lines } = memoryLogger();
    runWithContext({ correlationId: "abc-123" }, () => logger.info("inside"));
    logger.info("outside");
    assert.equal(lines[0]!.correlationId, "abc-123");
    assert.equal(lines[1]!.correlationId, undefined);
  });

  it("masks short values completely", () => {
    assert.equal(maskAccountNumber("123"), "****");
    assert.equal(maskAccountNumber("ABCDEFGH"), "****EFGH");
  });
});
