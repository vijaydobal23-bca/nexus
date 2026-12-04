export type UserRole = "user" | "employee" | "manager";

export interface User {
  id: string;
  _id?: string;
  name: string;
  email: string;
  role: UserRole;
}

export type AccountType = "SAVINGS" | "CURRENT";
export type AccountStatus = "PENDING" | "ACTIVE" | "FROZEN" | "CLOSED" | "REJECTED";

export interface BankAccount {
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
  balance?: number;
  createdAt?: string;
}

export type TransactionStatus = "PENDING" | "COMPLETED" | "FAILED" | "REVERSED";
export type TransactionType = "TRANSFER" | "DEPOSIT";

export interface TransactionAccountRef {
  _id: string;
  assignedAccountNumber?: string;
  branch?: string;
  systemAccount?: boolean;
  user?: string;
}

export interface BankTransaction {
  _id: string;
  fromAccount: string | TransactionAccountRef;
  toAccount: string | TransactionAccountRef;
  status: TransactionStatus;
  amount: number;
  idempotencyKey: string;
  transactionId?: string;
  type: TransactionType;
  direction?: "CREDIT" | "DEBIT";
  note?: string;
  failureReason?: string;
  createdAt: string;
}

export interface Beneficiary {
  id: string;
  name: string;
  accountIdentifier: string;
  bankLabel?: string;
}
