import type { Document, Types } from "mongoose";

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
    }
  }
}

export type TransactionStatus = "PENDING" | "COMPLETED" | "FAILED" | "REVERSED";
export type TransactionType = "TRANSFER" | "DEPOSIT";

export interface ITransaction {
  fromAccount: Types.ObjectId;
  toAccount: Types.ObjectId;
  status: TransactionStatus;
  amount: number;
  idempotencyKey: string;
  transactionId?: string;
  type: TransactionType;
  initiatedBy?: Types.ObjectId;
  targetUser?: Types.ObjectId;
  cashConfirmed: boolean;
  note?: string;
  failureReason?: string;
}

export interface ITransactionDocument extends ITransaction, Document {}
