import React from "react";
import { Activity, ClipboardCheck, ShieldCheck, UserCog } from "lucide-react";
import { PanelCard } from "../../components/StatusPill";
import { useStaffAuth } from "../../hooks/useStaffAuth";
import { AccountRecord, AuditLogEntry, StaffUser } from "../../types";
import { AccountRequestsPanel } from "../account-management/AccountRequestsPanel";
import { UpsertEmployeeCard } from "../customer-management/EmployeeManagerPanel";
import { CashDepositPanel } from "../deposits/CashDepositPanel";

export function StaffDashboard({
  requests,
  employees,
  auditLogs,
  onRefresh,
}: {
  requests: AccountRecord[];
  employees: StaffUser[];
  auditLogs: AuditLogEntry[];
  onRefresh: () => Promise<void>;
}) {
  const { isAdmin } = useStaffAuth();
  const pendingCount = requests.filter((r) => r.status === "PENDING").length;
  const activeAccountsCount = requests.filter((r) => r.status === "ACTIVE").length;

  const kpis = [
    {
      label: "Pending Account Requests",
      value: String(pendingCount),
      sub: "Awaiting KYC approval",
      icon: ClipboardCheck,
    },
    {
      label: "Active Customer Accounts",
      value: String(activeAccountsCount),
      sub: "Approved & operational",
      icon: ShieldCheck,
    },
    {
      label: "Active Employees",
      value: isAdmin ? String(employees.length) : "Staff View",
      sub: "Branch & admin team",
      icon: UserCog,
    },
    {
      label: "Audit Events (RabbitMQ)",
      value: isAdmin ? String(auditLogs.length) : "Live",
      sub: "System vault operational",
      icon: Activity,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map(({ label, value, sub, icon: Icon }) => (
          <PanelCard key={label} className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-[#7C7483]">{label}</p>
                <p className="font-display text-2xl font-extrabold text-[#281235] mt-1 tabular-nums">
                  {value}
                </p>
                <p className="text-[11px] text-[#5F259F] font-medium mt-1">{sub}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#5F259F]/10 text-[#5F259F] flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </div>
            </div>
          </PanelCard>
        ))}
      </div>

      {/* 2-Column Main Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8">
          <AccountRequestsPanel requests={requests} onRefresh={onRefresh} compact />
        </div>
        <div className="xl:col-span-4 space-y-6">
          {isAdmin && <UpsertEmployeeCard onSaved={onRefresh} />}
          <CashDepositPanel onDeposited={onRefresh} />
        </div>
      </div>
    </div>
  );
}
