import type { Document, Types } from "mongoose";
import { UserRole, type AuthUser } from "@nexus/common";

export { UserRole };

/** Access-token claims; Express.Request.user is declared by @nexus/common. */
export type TokenPayload = AuthUser;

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
