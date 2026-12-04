import { useCallback, useContext, useEffect, useState } from "react";
import { StaffAuthContext } from "../store/StaffAuthContext";
import { adminApi } from "../services/admin.api";
import { AccountRecord, AuditLogEntry, StaffUser } from "../types";

export function useStaffAuth() {
  const ctx = useContext(StaffAuthContext);
  if (!ctx) throw new Error("useStaffAuth must be used inside StaffAuthProvider");
  return ctx;
}

export function usePortalData() {
  const { isAdmin } = useStaffAuth();
  const [requests, setRequests] = useState<AccountRecord[]>([]);
  const [employees, setEmployees] = useState<StaffUser[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const reqs = await adminApi.getAccountRequests("ALL");
      setRequests(reqs);

      if (isAdmin) {
        const [empList, userList, logs] = await Promise.all([
          adminApi.getEmployees().catch(() => []),
          adminApi.getUsers().catch(() => []),
          adminApi.getAuditLogs().catch(() => []),
        ]);
        setEmployees(empList);
        setUsers(userList);
        setAuditLogs(logs);
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { requests, employees, users, auditLogs, loading, reload };
}
