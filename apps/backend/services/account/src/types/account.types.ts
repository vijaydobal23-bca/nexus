import type { ClientSession, Document, Model, Types } from "mongoose";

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
  rejectionReason?: string;
  currency: string;
}

export interface IAccountDocument extends IAccount, Document {
  getBalance(session?: ClientSession | null): Promise<number>;
}

export interface IAccountModel extends Model<IAccountDocument> {
  findNonSystemByIdentifier(identifier: string): Promise<IAccountDocument | null>;
}
