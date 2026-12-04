import apiClient from "./api-client";
import { BankTransaction } from "../types";

export interface TransferPayload {
  fromAccount?: string;
  toAccount: string;
  amount: number;
  idempotencyKey: string;
  note?: string;
}

export const paymentApi = {
  async transfer(payload: TransferPayload): Promise<{
    message: string;
    success: boolean;
    balance: number;
    transaction: BankTransaction;
  }> {
    const { data } = await apiClient.post("/transaction/transfer", payload);
    return data;
  },

  async getMyTransactions(): Promise<BankTransaction[]> {
    const { data } = await apiClient.get("/transaction/my-transactions");
    return data.transactions || [];
  },
};
