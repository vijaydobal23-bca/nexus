import React from "react";
import { StaffLoginForm } from "../features/authentication/StaffLoginForm";
import { StaffDashboard } from "../features/dashboard/StaffDashboard";
import { AccountRequestsPanel } from "../features/account-management/AccountRequestsPanel";
import { EmployeeManagementPanel } from "../features/customer-management/EmployeeManagerPanel";
import { CustomerLookupPanel } from "../features/customer-management/CustomerLookupPanel";
import { CashDepositPanel } from "../features/deposits/CashDepositPanel";
import { WithdrawalsPanel } from "../features/withdrawals/WithdrawalsPanel";
import { AuditTransactionsPanel } from "../features/transactions/AuditTransactionsPanel";
import { usePortalData } from "../hooks/useStaffAuth";

export function StaffLoginPage() {
  return <StaffLoginForm />;
}

export function OverviewPage() {
  const { requests, employees, auditLogs, loading, reload } = usePortalData();
  if (loading) return <div className="p-6 text-sm text-[#7C7483]">Loading portal...</div>;
  return (
    <StaffDashboard
      requests={requests}
      employees={employees}
      auditLogs={auditLogs}
      onRefresh={reload}
    />
  );
}

export function AccountRequestsPage() {
  const { requests, loading, reload } = usePortalData();
  if (loading) return <div className="p-6 text-sm text-[#7C7483]">Loading requests...</div>;
  return <AccountRequestsPanel requests={requests} onRefresh={reload} />;
}

export function EmployeesPage() {
  const { employees, loading, reload } = usePortalData();
  if (loading) return <div className="p-6 text-sm text-[#7C7483]">Loading employees...</div>;
  return <EmployeeManagementPanel employees={employees} onRefresh={reload} />;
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
  const { users, loading } = usePortalData();
  if (loading) return <div className="p-6 text-sm text-[#7C7483]">Loading customers...</div>;
  return <CustomerLookupPanel users={users} />;
}

export function AuditTransactionsPage() {
  const { auditLogs, loading } = usePortalData();
  if (loading) return <div className="p-6 text-sm text-[#7C7483]">Loading audit trail...</div>;
  return <AuditTransactionsPanel logs={auditLogs} />;
}
