import type { Document } from "mongoose";
import { UserRole, type AuthUser } from "@nexus/common";

export { UserRole };

/** Access-token claims; Express.Request.user is declared by @nexus/common. */
export type TokenPayload = AuthUser;


/** Documents created before this field existed have no status and are treated as ACTIVE. */
export const UserStatus = {
  ACTIVE: "ACTIVE",
  DISABLED: "DISABLED",
} as const;

export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

export interface IUser {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  status?: UserStatus;
  disabledAt?: Date;
  disabledBy?: string;
  createdBy?: string;
  refreshToken?: string;
}

export interface IUserDocument extends IUser, Document {
  comparePassword(candidatePassword: string): Promise<boolean>;
}

