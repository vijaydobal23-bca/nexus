import { QueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";

/**
 * One client for the app. Data is served from memory while fresh, then
 * refetched in the background (stale-while-revalidate), so navigating between
 * pages no longer refetches everything. Mutations invalidate exactly the keys
 * they change. The cache is cleared on login/logout so one user's data is never
 * shown to the next.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      // Retry network errors and 5xx once; a 4xx will not succeed on retry.
      retry: (failureCount, error) => {
        if (isAxiosError(error) && error.response && error.response.status < 500) return false;
        return failureCount < 1;
      },
    },
    mutations: { retry: false },
  },
});

export const queryKeys = {
  accounts: ["accounts"] as const,
  transactions: ["transactions"] as const,
  transactionHistory: (direction: string) => ["transactions", "history", direction] as const,
  recentTransactions: (limit: number) => ["transactions", "recent", limit] as const,
};
