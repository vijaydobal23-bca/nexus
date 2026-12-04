import React from "react";

const BADGE_CLASSES: Record<string, string> = {
  PENDING: "bg-amber-500/10 text-amber-700 border-amber-200",
  ACTIVE: "bg-emerald-500/10 text-emerald-700 border-emerald-200",
  COMPLETED: "bg-emerald-500/10 text-emerald-700 border-emerald-200",
  REJECTED: "bg-rose-500/10 text-rose-700 border-rose-200",
  SAVINGS: "bg-[#5F259F]/10 text-[#5F259F] border-[#5F259F]/20",
  CURRENT: "bg-indigo-500/10 text-indigo-700 border-indigo-200",
  manager: "bg-[#5F259F] text-white border-[#5F259F]",
  employee: "bg-[#5F259F]/10 text-[#5F259F] border-[#5F259F]/20",
  user: "bg-slate-100 text-slate-700 border-slate-200",
};

export function StatusPill({ value }: { value: string }) {
  const cls = BADGE_CLASSES[value] || "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}
    >
      {value}
    </span>
  );
}

export function PanelCard({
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
