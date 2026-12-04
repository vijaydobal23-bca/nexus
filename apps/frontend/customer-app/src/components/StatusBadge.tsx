import React from "react";
import { AccountStatus, TransactionStatus } from "../types";

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-emerald-500/10 text-emerald-700 border-emerald-200",
  COMPLETED: "bg-emerald-500/10 text-emerald-700 border-emerald-200",
  CREDIT: "bg-emerald-500/10 text-emerald-700 border-emerald-200",
  PENDING: "bg-amber-500/10 text-amber-700 border-amber-200",
  FROZEN: "bg-sky-500/10 text-sky-700 border-sky-200",
  REJECTED: "bg-rose-500/10 text-rose-700 border-rose-200",
  FAILED: "bg-rose-500/10 text-rose-700 border-rose-200",
  DEBIT: "bg-rose-500/10 text-rose-700 border-rose-200",
  REVERSED: "bg-slate-500/10 text-slate-700 border-slate-200",
  CLOSED: "bg-slate-500/10 text-slate-700 border-slate-200",
};

export function StatusBadge({
  status,
}: {
  status: AccountStatus | TransactionStatus | "CREDIT" | "DEBIT" | string;
}) {
  const style =
    STATUS_STYLES[status] || "bg-purple-500/10 text-[#5F259F] border-purple-200";
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style}`}
    >
      {status}
    </span>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white rounded-2xl border border-[#896D96]/15 phonepe-card-shadow ${className}`}
    >
      {children}
    </div>
  );
}
