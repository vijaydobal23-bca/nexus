import apiClient from "./api-client";
import { AccountRecord, AuditLogEntry, StaffTransaction, StaffUser, UserRole } from "../types";

export interface UpsertEmployeePayload {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface CashDepositPayload {
  toAccount: string;
  amount: number;
  idempotencyKey: string;
  cashConfirmed: boolean;
  note?: string;
}

export const adminApi = {
  async getAccountRequests(status = "PENDING"): Promise<AccountRecord[]> {
    const { data } = await apiClient.get("/admin/employee/account-requests", {
      params: { status },
    });
    return data.requests || [];
  },

  async approveAccountRequest(id: string): Promise<{ message: string; account: AccountRecord }> {
    const { data } = await apiClient.patch(`/admin/account-requests/${id}/approve`);
    return data;
  },

  async rejectAccountRequest(
    id: string,
    reason?: string
  ): Promise<{ message: string; account: AccountRecord }> {
    const { data } = await apiClient.patch(`/admin/account-requests/${id}/reject`, { reason });
    return data;
  },

  async initSystemAccount(): Promise<{ message: string; account: AccountRecord }> {
    const { data } = await apiClient.post("/admin/system-account", {});
    return data;
  },

  async getEmployees(): Promise<StaffUser[]> {
    const { data } = await apiClient.get("/admin/employees");
    return data.employees || [];
  },

  async getUsers(role?: string): Promise<StaffUser[]> {
    const { data } = await apiClient.get("/admin/users", {
      params: role ? { role } : undefined,
    });
    return data.users || [];
  },

  async upsertEmployee(
    payload: UpsertEmployeePayload,
    asyncMode = false
  ): Promise<{ message: string; user?: StaffUser; queued?: boolean }> {
    const endpoint = asyncMode ? "/admin/employees/async" : "/admin/employees";
    const { data } = await apiClient.post(endpoint, payload);
    return data;
  },

  async deleteEmployee(id: string): Promise<void> {
    await apiClient.delete(`/admin/employees/${id}`);
  },

  async getAccountByIdentifier(identifier: string): Promise<AccountRecord> {
    const { data } = await apiClient.get(
      `/admin/employee/accounts/${encodeURIComponent(identifier)}`
    );
    return data.account;
  },

  async getAccountBalance(identifier: string): Promise<{ accountId: string; balance: number }> {
    const { data } = await apiClient.get(
      `/admin/employee/accounts/${encodeURIComponent(identifier)}/balance`
    );
    return data;
  },

  async depositCash(payload: CashDepositPayload): Promise<{
    message: string;
    balance: number;
    transaction: StaffTransaction;
  }> {
    const { data } = await apiClient.post("/admin/employee/deposit", payload);
    return data;
  },

  async getAuditLogs(): Promise<AuditLogEntry[]> {
    const { data } = await apiClient.get("/admin/audit-logs");
    return data.logs || [];
  },
};
