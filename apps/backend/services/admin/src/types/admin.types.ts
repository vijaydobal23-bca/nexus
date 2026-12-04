import type { Document } from "mongoose";

export const UserRole = {
  USER: "user",
  EMPLOYEE: "employee",
  MANAGER: "manager",
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export interface TokenPayload {
  id: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      rawAccessToken?: string;
    }
  }
}

export interface AdminEventMessage {
  event: string;
  actorId: string;
  actorRole: UserRole;
  targetId?: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export type AdminTaskType =
  | "CREATE_EMPLOYEE"
  | "APPROVE_ACCOUNT"
  | "REJECT_ACCOUNT";

export interface AdminTaskMessage {
  taskType: AdminTaskType;
  actorId: string;
  actorRole: UserRole;
  accessToken: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface IAuditLog {
  event: string;
  actorId: string;
  actorRole: string;
  targetId?: string;
  payload: Record<string, unknown>;
  source: "rabbitmq" | "http";
}

export interface IAuditLogDocument extends IAuditLog, Document {}
