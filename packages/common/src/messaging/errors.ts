/**
 * Thrown by a message handler when retrying cannot succeed (invalid message,
 * a 4xx from a downstream service...). The message goes straight to the
 * dead-letter queue instead of being retried.
 */
export class NonRetryableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "NonRetryableError";
  }
}

/** The broker connection is down; the operation can be retried later. */
export class BrokerUnavailableError extends Error {
  constructor(message = "RabbitMQ is not connected") {
    super(message);
    this.name = "BrokerUnavailableError";
  }
}
