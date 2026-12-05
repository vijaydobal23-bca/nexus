import React from "react";
import { StaffLoginForm } from "../features/authentication/StaffLoginForm";
import { StaffDashboard } from "../features/dashboard/StaffDashboard";
import { AccountRequestsPanel } from "../features/account-management/AccountRequestsPanel";
import { EmployeeManagementPanel } from "../features/customer-management/EmployeeManagerPanel";
import { CustomerLookupPanel } from "../features/customer-management/CustomerLookupPanel";
import { CashDepositPanel } from "../features/deposits/CashDepositPanel";
import { WithdrawalsPanel } from "../features/withdrawals/WithdrawalsPanel";
import { AuditTransactionsPanel } from "../features/transactions/AuditTransactionsPanel";
import { useAuditLogs, useEmployees, useRefreshPortal, useUsers } from "../hooks/useStaffAuth";

function Loading({ text }: { text: string }) {
  return <div className="p-6 text-sm text-[#7C7483]">{text}</div>;
}

export function StaffLoginPage() {
  return <StaffLoginForm />;
}

export function OverviewPage() {
  return <StaffDashboard />;
}

export function AccountRequestsPage() {
  return <AccountRequestsPanel />;
}

export function EmployeesPage() {
  const employees = useEmployees();
  const refresh = useRefreshPortal();
  if (employees.isPending && employees.fetchStatus !== "idle") return <Loading text="Loading employees..." />;
  return <EmployeeManagementPanel employees={employees.data?.employees ?? []} onRefresh={refresh} />;
}

export function DepositsPage() {
  return (
    <div className="max-w-xl">
      <CashDepositPanel />
    </div>
  );
}

export function WithdrawalsPage() {
  return <WithdrawalsPanel />;
}

export function CustomersPage() {
  const users = useUsers();
  if (users.isPending && users.fetchStatus !== "idle") return <Loading text="Loading customers..." />;
  return <CustomerLookupPanel users={users.data?.users ?? []} />;
}

export function AuditTransactionsPage() {
  const audit = useAuditLogs();
  if (audit.isPending && audit.fetchStatus !== "idle") return <Loading text="Loading audit trail..." />;
  return (
    <AuditTransactionsPanel
      logs={audit.data?.pages.flatMap((page) => page.logs) ?? []}
      hasMore={Boolean(audit.hasNextPage)}
      loadingMore={audit.isFetchingNextPage}
      onLoadMore={() => void audit.fetchNextPage()}
    />
  );
}
