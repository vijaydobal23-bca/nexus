import apiClient from "./api-client";
import { AccountType, BankAccount } from "../types";

export interface RequestAccountPayload {
  picture: string;
  accountType: AccountType;
  branch?: string;
  currency?: string;
}

export const accountApi = {
  async requestAccount(payload: RequestAccountPayload): Promise<{ message: string; account: BankAccount }> {
    const { data } = await apiClient.post("/account/request", payload);
    return data;
  },

  async getMyAccounts(): Promise<BankAccount[]> {
    const { data } = await apiClient.get("/account/my-accounts");
    return data.accounts || [];
  },

  async getAccountBalance(identifier: string): Promise<{ accountId: string; balance: number }> {
    const { data } = await apiClient.get(`/account/${encodeURIComponent(identifier)}/balance`);
    return data;
  },

  async getAccountByIdentifier(identifier: string): Promise<BankAccount> {
    const { data } = await apiClient.get(`/account/${encodeURIComponent(identifier)}`);
    return data.account;
  },
};
