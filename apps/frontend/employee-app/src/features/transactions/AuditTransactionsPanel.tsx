import React from "react";
import { Activity } from "lucide-react";
import { PanelCard, StatusPill } from "../../components/StatusPill";
import { AuditLogEntry } from "../../types";
import { formatDateTime } from "../../utils/format";

export function AuditTransactionsPanel({
  logs,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: {
  logs: AuditLogEntry[];
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  return (
    <PanelCard className="p-6">
      <div className="flex items-center gap-2.5 mb-4">
        <Activity className="w-5 h-5 text-[#5F259F]" />
        <div>
          <h2 className="font-display text-lg font-bold">
            RabbitMQ Audit & Admin Operations Feed
          </h2>
          <p className="text-xs text-[#7C7483]">
            Asynchronous domain events persisted from nexus.events
          </p>
        </div>
      </div>

      {logs.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#7C7483]">
          No audit events logged yet.
        </p>
      ) : (
        <div className="divide-y divide-[#EFEBF5]">
          {logs.map((log) => (
            <div key={log._id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold font-mono text-[#5F259F]">{log.event}</p>
                <p className="text-xs text-[#7C7483]">
                  Actor: {log.actorId} ({log.actorRole}) • Target: {log.targetId || "—"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill value={log.source} />
                <span className="text-xs text-[#7C7483]">{formatDateTime(log.createdAt)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {hasMore && onLoadMore && (
        <div className="pt-5 flex justify-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#F3EDF9] text-[#5F259F] hover:bg-[#E7DBF6] disabled:opacity-60"
          >
            {loadingMore ? "Loading..." : "Load older events"}
          </button>
        </div>
      )}
    </PanelCard>
  );
}
