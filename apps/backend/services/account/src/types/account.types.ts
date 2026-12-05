import type { ClientSession, Document, Model, Types } from "mongoose";
import { UserRole, type AuthUser } from "@nexus/common";

export { UserRole };

/** Access-token claims; Express.Request.user is declared by @nexus/common. */
export type TokenPayload = AuthUser;

export type AccountType = "SAVINGS" | "CURRENT";
export type AccountStatus = "PENDING" | "ACTIVE" | "FROZEN" | "CLOSED" | "REJECTED";

export interface IAccount {
  user: Types.ObjectId;
  picture: string;
  assignedAccountNumber?: string;
  accountType: AccountType;
  branch: string;
  ifscCode: string;
  status: AccountStatus;
  systemAccount: boolean;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  rejectedBy?: Types.ObjectId;
  rejectedAt?: Date;
  rejectionReason?: string;
  currency: string;
}

export interface IAccountDocument extends IAccount, Document {
  getBalance(session?: ClientSession | null): Promise<number>;
}

export interface IAccountModel extends Model<IAccountDocument> {
  findNonSystemByIdentifier(identifier: string): Promise<IAccountDocument | null>;
}
