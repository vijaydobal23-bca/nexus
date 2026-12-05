import apiClient from "./api-client";
import { AccountRecord, AuditLogEntry, StaffTransaction, StaffUser, UserRole } from "../types";

export interface OffsetPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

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
  async getAccountRequests(
    status = "PENDING",
    page = 1,
    limit = 20
  ): Promise<{ requests: AccountRecord[]; pagination: OffsetPagination }> {
    const { data } = await apiClient.get("/admin/employee/account-requests", {
      params: { status, page, limit },
    });
    return {
      requests: data.requests || [],
      pagination: data.pagination || { page, limit, total: 0, totalPages: 1, hasMore: false },
    };
  },

  async getAccountRequestStats(): Promise<Record<string, number>> {
    const { data } = await apiClient.get("/admin/employee/account-requests/stats");
    return data.counts || {};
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

  async getEmployees(page = 1, limit = 100): Promise<{ employees: StaffUser[]; total: number }> {
    const { data } = await apiClient.get("/admin/employees", { params: { page, limit } });
    const employees: StaffUser[] = data.employees || [];
    return { employees, total: data.pagination?.total ?? employees.length };
  },

  async getUsers(
    params: { role?: string; search?: string; page?: number; limit?: number } = {}
  ): Promise<{ users: StaffUser[]; total: number }> {
    const { data } = await apiClient.get("/admin/users", {
      params: {
        page: params.page ?? 1,
        limit: params.limit ?? 100,
        ...(params.role ? { role: params.role } : {}),
        ...(params.search ? { search: params.search } : {}),
      },
    });
    const users: StaffUser[] = data.users || [];
    return { users, total: data.pagination?.total ?? users.length };
  },

  async upsertEmployee(
    payload: UpsertEmployeePayload
  ): Promise<{ message: string; user?: StaffUser }> {
    const { data } = await apiClient.post("/admin/employees", payload);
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

  async getAuditLogs(
    cursor?: string | null,
    limit = 50
  ): Promise<{ logs: AuditLogEntry[]; nextCursor: string | null; total: number }> {
    const { data } = await apiClient.get("/admin/audit-logs", {
      params: { limit, ...(cursor ? { cursor } : {}) },
    });
    const logs: AuditLogEntry[] = data.logs || [];
    return {
      logs,
      nextCursor: data.pagination?.nextCursor ?? null,
      total: data.pagination?.total ?? logs.length,
    };
  },
};
