import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { queryKeys } from "../lib/queryClient";
import { accountApi } from "../services/account.api";
import { paymentApi, TransactionDirection } from "../services/payment.api";

export function useAccounts() {
  return useQuery({ queryKey: queryKeys.accounts, queryFn: accountApi.getMyAccounts });
}

/** Latest few transactions for the dashboard: one small page, not the whole history. */
export function useRecentTransactions(limit = 6) {
  return useQuery({
    queryKey: queryKeys.recentTransactions(limit),
    queryFn: () => paymentApi.getMyTransactions({ limit }),
    select: (page) => page.transactions,
  });
}

/** Full history, loaded page by page with a server cursor ("Load more"). */
export function useTransactionHistory(direction: TransactionDirection, pageSize = 20) {
  return useInfiniteQuery({
    queryKey: queryKeys.transactionHistory(direction),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      paymentApi.getMyTransactions({ limit: pageSize, cursor: pageParam, direction }),
    getNextPageParam: (lastPage) => lastPage.pagination.nextCursor,
  });
}

/** Refetch balances and history after money moved or an account changed. */
export function useRefreshBanking() {
  const client = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.accounts }),
      client.invalidateQueries({ queryKey: queryKeys.transactions }),
    ]);
  }, [client]);
}
