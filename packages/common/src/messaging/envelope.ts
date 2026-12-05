import { randomUUID } from "node:crypto";
import { z, type ZodType } from "zod";
import { getCorrelationId } from "../context.js";
import { NonRetryableError } from "./errors.js";

/**
 * Versioned event envelope shared by every producer and consumer.
 *
 * - id:            unique per event; consumers de-duplicate on it (inbox).
 * - type:          dot-separated, lower case, e.g. "transaction.completed". It is
 *                  also the routing key on the nexus.events exchange.
 * - version:       data schema version. A breaking change to `data` ships as a
 *                  new version of the same type; consumers check it.
 * - subject:       id of the entity the event is about (account, employee...).
 * - actor:         who caused it, when a person did.
 */
export const eventEnvelopeSchema = z.object({
  id: z.uuid(),
  type: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, "type must look like domain.entity.action"),
  version: z.number().int().positive(),
  occurredAt: z.iso.datetime({ offset: true }),
  producer: z.string().min(1).max(64),
  correlationId: z.string().min(1).max(128).optional(),
  subject: z.string().min(1).max(128).optional(),
  actor: z
    .object({
      id: z.string().min(1).max(128),
      role: z.string().min(1).max(32),
    })
    .optional(),
  data: z.unknown(),
});

export type EventEnvelope<TData = unknown> = Omit<z.infer<typeof eventEnvelopeSchema>, "data"> & {
  data: TData;
};

export interface EventContract<TSchema extends ZodType = ZodType> {
  readonly type: string;
  readonly version: number;
  readonly schema: TSchema;
}

export type EventDataOf<C extends EventContract> = z.infer<C["schema"]>;

const registry = new Map<string, EventContract>();

function registryKey(type: string, version: number): string {
  return `${type}@${version}`;
}

/** Declares (and registers) the schema of one version of one event type. */
export function defineEvent<TSchema extends ZodType>(
  type: string,
  version: number,
  schema: TSchema
): EventContract<TSchema> {
  const contract = { type, version, schema } as const;
  registry.set(registryKey(type, version), contract);
  return contract;
}

export function findContract(type: string, version: number): EventContract | undefined {
  return registry.get(registryKey(type, version));
}

export interface CreateEventOptions {
  producer: string;
  subject?: string;
  actor?: { id: string; role: string };
  /** Defaults to the correlation id of the current request or message. */
  correlationId?: string;
  occurredAt?: Date;
}

/**
 * Builds an envelope after validating `data` against the contract. A failure
 * here is a producer bug and throws, so an invalid event is never stored or sent.
 */
export function createEvent<C extends EventContract>(
  contract: C,
  data: EventDataOf<C>,
  options: CreateEventOptions
): EventEnvelope<EventDataOf<C>> {
  const parsed = contract.schema.parse(data) as EventDataOf<C>;
  const correlationId = options.correlationId ?? getCorrelationId();
  const envelope: EventEnvelope<EventDataOf<C>> = {
    id: randomUUID(),
    type: contract.type,
    version: contract.version,
    occurredAt: (options.occurredAt ?? new Date()).toISOString(),
    producer: options.producer,
    data: parsed,
  };
  if (correlationId) envelope.correlationId = correlationId;
  if (options.subject) envelope.subject = options.subject;
  if (options.actor) envelope.actor = { id: options.actor.id, role: options.actor.role };
  // Validates the envelope fields too (e.g. the type format).
  eventEnvelopeSchema.parse(envelope);
  return envelope;
}

/** Validates the envelope only. Throws NonRetryableError (poison message) on failure. */
export function parseEnvelope(raw: unknown): EventEnvelope {
  const result = eventEnvelopeSchema.safeParse(raw);
  if (!result.success) {
    throw new NonRetryableError(`Invalid event envelope: ${result.error.issues[0]?.message ?? "unknown"}`);
  }
  return result.data as EventEnvelope;
}

/**
 * Validates `data` against a specific contract. Throws NonRetryableError when
 * the type/version does not match or the data is invalid: retrying cannot fix it.
 */
export function decodeEvent<C extends EventContract>(
  contract: C,
  envelope: EventEnvelope
): EventEnvelope<EventDataOf<C>> {
  if (envelope.type !== contract.type || envelope.version !== contract.version) {
    throw new NonRetryableError(
      `Expected ${contract.type} v${contract.version}, got ${envelope.type} v${envelope.version}`
    );
  }
  const result = contract.schema.safeParse(envelope.data);
  if (!result.success) {
    throw new NonRetryableError(
      `Invalid data for ${contract.type} v${contract.version}: ${result.error.issues[0]?.message ?? "unknown"}`
    );
  }
  return { ...envelope, data: result.data as EventDataOf<C> };
}

/**
 * Validates `data` when the type/version is registered. Returns false for
 * unknown events (a consumer such as the audit log may still accept them).
 */
export function validateIfKnown(envelope: EventEnvelope): boolean {
  const contract = findContract(envelope.type, envelope.version);
  if (!contract) return false;
  decodeEvent(contract, envelope);
  return true;
}
