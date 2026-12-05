import { useCallback, useContext } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { StaffAuthContext } from "../store/StaffAuthContext";
import { adminApi } from "../services/admin.api";
import { queryKeys } from "../lib/queryClient";

export function useStaffAuth() {
  const ctx = useContext(StaffAuthContext);
  if (!ctx) throw new Error("useStaffAuth must be used inside StaffAuthProvider");
  return ctx;
}

/** One page of the account-request queue, filtered by status on the server. */
export function useAccountRequests(status: string, page = 1, limit = 20) {
  return useQuery({
    queryKey: queryKeys.requestList(status, page, limit),
    queryFn: () => adminApi.getAccountRequests(status, page, limit),
    // Keep showing the current page while the next one loads.
    placeholderData: keepPreviousData,
  });
}

/** Request counts per status (one aggregation instead of downloading every request). */
export function useAccountRequestStats() {
  return useQuery({ queryKey: queryKeys.requestStats, queryFn: adminApi.getAccountRequestStats });
}

export function useEmployees() {
  const { isAdmin } = useStaffAuth();
  return useQuery({
    queryKey: queryKeys.employees,
    queryFn: () => adminApi.getEmployees(),
    enabled: isAdmin,
  });
}

export function useUsers() {
  const { isAdmin } = useStaffAuth();
  return useQuery({
    queryKey: queryKeys.users,
    queryFn: () => adminApi.getUsers(),
    enabled: isAdmin,
  });
}

/** Audit trail, newest first, loaded page by page with a server cursor. */
export function useAuditLogs(pageSize = 50) {
  const { isAdmin } = useStaffAuth();
  return useInfiniteQuery({
    queryKey: queryKeys.auditLogs,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => adminApi.getAuditLogs(pageParam, pageSize),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: isAdmin,
  });
}

/** Refetch everything a staff action can change (requests, staff, audit trail). */
export function useRefreshPortal() {
  const client = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.requests }),
      client.invalidateQueries({ queryKey: queryKeys.employees }),
      client.invalidateQueries({ queryKey: queryKeys.users }),
      client.invalidateQueries({ queryKey: queryKeys.auditLogs }),
    ]);
  }, [client]);
}
