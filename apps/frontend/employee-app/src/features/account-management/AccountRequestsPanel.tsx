import React, { useState } from "react";
import { Check, RefreshCw, Vault, X } from "lucide-react";
import { PanelCard, StatusPill } from "../../components/StatusPill";
import { useAccountRequests, useRefreshPortal, useStaffAuth } from "../../hooks/useStaffAuth";
import { adminApi } from "../../services/admin.api";
import { AccountRecord } from "../../types";
import { formatDateTime, getErrorMessage } from "../../utils/format";

export function AccountRequestsPanel({ compact = false }: { compact?: boolean }) {
  const { isAdmin } = useStaffAuth();
  const [statusFilter, setStatusFilter] = useState<"PENDING" | "ALL" | "ACTIVE" | "REJECTED">(
    "PENDING"
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [page, setPage] = useState(1);
  const onRefresh = useRefreshPortal();
  // Filtered and paged by the server; the compact dashboard view shows the first 6.
  const query = useAccountRequests(statusFilter, compact ? 1 : page, compact ? 6 : 20);
  const rows: AccountRecord[] = query.data?.requests ?? [];
  const pagination = query.data?.pagination;

  const handleApprove = async (id: string) => {
    setBusyId(id);
    setBanner(null);
    try {
      const res = await adminApi.approveAccountRequest(id);
      setBanner({
        type: "ok",
        text: `${res.message} — A/C: ${res.account.assignedAccountNumber}`,
      });
      await onRefresh();
    } catch (err) {
      setBanner({ type: "err", text: getErrorMessage(err, "Approval failed") });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    const reason = window.prompt("Rejection reason:", "Incomplete KYC details") ?? undefined;
    setBusyId(id);
    setBanner(null);
    try {
      const res = await adminApi.rejectAccountRequest(id, reason);
      setBanner({ type: "ok", text: res.message });
      await onRefresh();
    } catch (err) {
      setBanner({ type: "err", text: getErrorMessage(err, "Rejection failed") });
    } finally {
      setBusyId(null);
    }
  };

  const handleInitVault = async () => {
    setVaultBusy(true);
    setBanner(null);
    try {
      const res = await adminApi.initSystemAccount();
      setBanner({ type: "ok", text: res.message });
    } catch (err) {
      setBanner({ type: "err", text: getErrorMessage(err, "Failed to initialize vault") });
    } finally {
      setVaultBusy(false);
    }
  };

  return (
    <PanelCard className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="font-display text-lg font-bold">
            Pending Account Creation Requests
          </h2>
          <p className="text-xs text-[#7C7483]">
            Review customer applications and assign bank account numbers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={handleInitVault}
              disabled={vaultBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F3EDF9] text-[#5F259F] text-xs font-semibold hover:bg-[#E7DBF6]"
            >
              <Vault className="w-3.5 h-3.5" />
              <span>{vaultBusy ? "Initializing..." : "Init System Vault"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="p-2 rounded-xl border border-[#D8D0E2] text-[#5F259F] hover:bg-[#F5F3FA]"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {(["PENDING", "ACTIVE", "REJECTED", "ALL"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setStatusFilter(tab);
              setPage(1);
            }}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
              statusFilter === tab
                ? "bg-[#5F259F] text-white"
                : "bg-[#F5F3FA] text-[#4B4452] hover:bg-[#EAE3F5]"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {banner && (
        <div
          className={`mb-4 p-3 rounded-xl text-xs font-medium ${
            banner.type === "ok"
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-rose-50 text-rose-700 border border-rose-200"
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[#EFEBF5] text-xs uppercase text-[#7C7483]">
              <th className="py-2.5 pr-4">Applicant / User ID</th>
              <th className="py-2.5 pr-4">Type</th>
              <th className="py-2.5 pr-4">Branch</th>
              <th className="py-2.5 pr-4">Status</th>
              <th className="py-2.5 pr-4">A/C Number</th>
              <th className="py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFEBF5]">
            {query.isPending ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm text-[#7C7483]">
                  Loading requests...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm text-[#7C7483]">
                  No {statusFilter.toLowerCase()} account requests found.
                </td>
              </tr>
            ) : (
              rows.map((reqItem) => (
                <tr key={reqItem._id} className="hover:bg-[#FAF8FD]">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={reqItem.picture}
                        alt="Applicant"
                        className="w-8 h-8 rounded-full object-cover bg-[#F3EDF9]"
                      />
                      <div>
                        <p className="text-xs font-semibold text-[#281235] font-mono">
                          USR-{reqItem.user.slice(-6).toUpperCase()}
                        </p>
                        <p className="text-[11px] text-[#7C7483]">
                          {formatDateTime(reqItem.createdAt)}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    <StatusPill value={reqItem.accountType} />
                  </td>
                  <td className="py-3 pr-4 text-xs text-[#4B4452]">{reqItem.branch}</td>
                  <td className="py-3 pr-4">
                    <StatusPill value={reqItem.status} />
                  </td>
                  <td className="py-3 pr-4 text-xs font-mono text-[#281235]">
                    {reqItem.assignedAccountNumber || "—"}
                  </td>
                  <td className="py-3 text-right">
                    {reqItem.status === "PENDING" && isAdmin ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === reqItem._id}
                          onClick={() => handleApprove(reqItem._id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === reqItem._id}
                          onClick={() => handleReject(reqItem._id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#7C7483]">
                        {reqItem.status === "PENDING" ? "Admin required" : "Processed"}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!compact && pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-4 text-xs text-[#7C7483]">
          <span>
            Page {pagination.page} of {pagination.totalPages} · {pagination.total} requests
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || query.isFetching}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-[#D8D0E2] font-semibold text-[#5F259F] disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasMore || query.isFetching}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-[#D8D0E2] font-semibold text-[#5F259F] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </PanelCard>
  );
}
