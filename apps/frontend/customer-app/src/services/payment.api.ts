import apiClient from "./api-client";
import { BankTransaction } from "../types";

export interface TransferPayload {
  fromAccount?: string;
  toAccount: string;
  amount: number;
  idempotencyKey: string;
  note?: string;
}

export type TransactionDirection = "ALL" | "CREDIT" | "DEBIT";

export interface TransactionPage {
  transactions: BankTransaction[];
  pagination: { limit: number; nextCursor: string | null; hasMore: boolean };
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

  /** One page of history, newest first. Pass the previous page's nextCursor for the next one. */
  async getMyTransactions(params: {
    limit?: number;
    cursor?: string | null;
    direction?: TransactionDirection;
  } = {}): Promise<TransactionPage> {
    const { data } = await apiClient.get("/transaction/my-transactions", {
      params: {
        limit: params.limit ?? 20,
        ...(params.cursor ? { cursor: params.cursor } : {}),
        ...(params.direction && params.direction !== "ALL" ? { direction: params.direction } : {}),
      },
    });
    return {
      transactions: data.transactions || [],
      pagination: data.pagination || { limit: params.limit ?? 20, nextCursor: null, hasMore: false },
    };
  },
};
