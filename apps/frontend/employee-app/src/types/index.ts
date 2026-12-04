export type UserRole = "user" | "employee" | "manager";

export interface StaffUser {
  id: string;
  _id?: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
}

export type AccountType = "SAVINGS" | "CURRENT";
export type AccountStatus = "PENDING" | "ACTIVE" | "FROZEN" | "CLOSED" | "REJECTED";

export interface AccountRecord {
  _id: string;
  user: string;
  picture: string;
  assignedAccountNumber?: string;
  accountType: AccountType;
  branch: string;
  ifscCode: string;
  status: AccountStatus;
  systemAccount?: boolean;
  rejectionReason?: string;
  currency: string;
  createdAt?: string;
}

export interface AuditLogEntry {
  _id: string;
  event: string;
  actorId: string;
  actorRole: string;
  targetId?: string;
  payload: Record<string, unknown>;
  source: string;
  createdAt: string;
}

export interface StaffTransaction {
  _id: string;
  transactionId?: string;
  amount: number;
  status: string;
  type: "TRANSFER" | "DEPOSIT";
  cashConfirmed?: boolean;
  note?: string;
  createdAt: string;
}
