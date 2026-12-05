import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runWithContext } from "../../src/context.ts";
import { AdminTaskApproveAccountV1, TransactionCompletedV1 } from "../../src/events/index.ts";
import { createEvent, decodeEvent, parseEnvelope, validateIfKnown } from "../../src/messaging/envelope.ts";
import { NonRetryableError } from "../../src/messaging/errors.ts";

const validTxn = {
  transactionId: "65a1b2c3d4e5f6a7b8c9d0e1",
  reference: "TXN-1-ABC",
  kind: "TRANSFER" as const,
  fromAccountId: "65a1b2c3d4e5f6a7b8c9d0e2",
  toAccountId: "65a1b2c3d4e5f6a7b8c9d0e3",
  amountMinor: 12_345,
  currency: "INR" as const,
  initiatedBy: "65a1b2c3d4e5f6a7b8c9d0e4",
};

describe("event envelope", () => {
  it("creates a valid, versioned envelope", () => {
    const event = createEvent(TransactionCompletedV1, validTxn, {
      producer: "transaction",
      subject: validTxn.transactionId,
      actor: { id: validTxn.initiatedBy, role: "user" },
    });
    assert.equal(event.type, "transaction.completed");
    assert.equal(event.version, 1);
    assert.match(event.id, /^[0-9a-f-]{36}$/);
    assert.ok(!Number.isNaN(Date.parse(event.occurredAt)));
    assert.deepEqual(parseEnvelope(JSON.parse(JSON.stringify(event))).data, validTxn);
  });

  it("refuses to create an event whose data breaks the contract", () => {
    assert.throws(() =>
      createEvent(TransactionCompletedV1, { ...validTxn, amountMinor: 10.5 }, { producer: "transaction" })
    );
    assert.throws(() =>
      createEvent(TransactionCompletedV1, { ...validTxn, fromAccountId: "nope" }, { producer: "transaction" })
    );
  });

  it("takes the correlation id from the current context", () => {
    const event = runWithContext({ correlationId: "req-42" }, () =>
      createEvent(AdminTaskApproveAccountV1, { accountId: validTxn.toAccountId }, { producer: "admin" })
    );
    assert.equal(event.correlationId, "req-42");
  });

  it("rejects malformed envelopes as non-retryable", () => {
    assert.throws(() => parseEnvelope({ type: "x" }), NonRetryableError);
    assert.throws(() => parseEnvelope(null), NonRetryableError);
  });

  it("decodeEvent checks type, version and data", () => {
    const event = createEvent(TransactionCompletedV1, validTxn, { producer: "transaction" });
    assert.equal(decodeEvent(TransactionCompletedV1, event).data.amountMinor, 12_345);
    assert.throws(() => decodeEvent(TransactionCompletedV1, { ...event, version: 2 }), NonRetryableError);
    assert.throws(
      () => decodeEvent(TransactionCompletedV1, { ...event, data: { ...validTxn, currency: "USD" } }),
      NonRetryableError
    );
  });

  it("validateIfKnown validates registered events and passes unknown ones", () => {
    const event = createEvent(TransactionCompletedV1, validTxn, { producer: "transaction" });
    assert.equal(validateIfKnown(event), true);
    assert.equal(validateIfKnown({ ...event, type: "something.else" }), false);
    assert.throws(() => validateIfKnown({ ...event, data: {} }), NonRetryableError);
  });
});
