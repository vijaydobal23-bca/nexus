import type { Document } from "mongoose";
import { UserRole, type AuthUser } from "@nexus/common";

export { UserRole };

/** Access-token claims; Express.Request.user is declared by @nexus/common. */
export type TokenPayload = AuthUser;

/**
 * Message shapes of the pre-envelope queues (admin.audit, admin.tasks). Only
 * read while draining those queues; new messages use the versioned event
 * envelope from @nexus/common.
 */
export interface LegacyAdminEventMessage {
  event: string;
  actorId: string;
  actorRole: UserRole;
  targetId?: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export interface AdminTaskMessage {
  taskType: "APPROVE_ACCOUNT" | "REJECT_ACCOUNT";
  actorId: string;
  actorRole: UserRole;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface IAuditLog {
  event: string;
  /** Envelope id; unique, absent on rows written before Phase B. */
  eventId?: string;
  eventVersion?: number;
  producer?: string;
  correlationId?: string;
  occurredAt?: Date;
  actorId: string;
  actorRole: string;
  targetId?: string;
  payload: Record<string, unknown>;
  source: "rabbitmq" | "http";
}

export interface IAuditLogDocument extends IAuditLog, Document {}
