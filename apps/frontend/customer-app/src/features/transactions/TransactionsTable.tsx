import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, Search } from "lucide-react";
import { Card, StatusBadge } from "../../components/StatusBadge";
import { BankTransaction } from "../../types";
import { TransactionDirection } from "../../services/payment.api";
import { formatDateTime, formatINR } from "../../utils/format";

interface TransactionsTableProps {
  transactions: BankTransaction[];
  loading?: boolean;
  direction: TransactionDirection;
  onDirectionChange: (direction: TransactionDirection) => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

export function TransactionsTable({
  transactions,
  loading = false,
  direction,
  onDirectionChange,
  hasMore,
  loadingMore,
  onLoadMore,
}: TransactionsTableProps) {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") || "");

  // CREDIT/DEBIT is filtered by the server; the search box filters the loaded pages.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((txn) => {
      if (!q) return true;
      return (
        (txn.transactionId || "").toLowerCase().includes(q) ||
        (txn.note || "").toLowerCase().includes(q) ||
        txn.type.toLowerCase().includes(q)
      );
    });
  }, [transactions, query]);

  return (
    <Card className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <h1 className="font-display text-xl font-bold">Transaction History</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[#7C7483] absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID or note..."
              className="h-9 pl-9 pr-3 rounded-xl border border-[#D8D0E2] text-xs focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
          </div>
          {(["ALL", "CREDIT", "DEBIT"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => onDirectionChange(tab)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                direction === tab
                  ? "bg-[#5F259F] text-white"
                  : "bg-[#F3EDF9] text-[#5F259F] hover:bg-[#E7DBF6]"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="py-12 text-center text-sm text-[#7C7483]">Loading transactions...</p>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-[#7C7483]">
          No matching transactions found.
        </p>
      ) : (
        <div className="divide-y divide-[#EFEBF5]">
          {filtered.map((txn) => {
            const isCredit = txn.direction === "CREDIT";
            return (
              <div
                key={txn._id}
                className="py-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      isCredit
                        ? "bg-emerald-500/10 text-emerald-600"
                        : "bg-rose-500/10 text-rose-600"
                    }`}
                  >
                    {isCredit ? (
                      <ArrowDownLeft className="w-5 h-5" />
                    ) : (
                      <ArrowUpRight className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold">
                      {txn.note || (txn.type === "DEPOSIT" ? "Branch Cash Deposit" : "Fund Transfer")}
                    </p>
                    <p className="text-xs text-[#7C7483]">
                      {txn.transactionId || txn._id} • {formatDateTime(txn.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <StatusBadge status={txn.status} />
                  <StatusBadge status={txn.direction || "DEBIT"} />
                  <span
                    className={`text-sm font-bold tabular-nums min-w-[100px] text-right ${
                      isCredit ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {isCredit ? "+" : "-"}
                    {formatINR(txn.amount)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasMore && !loading && (
        <div className="pt-5 flex justify-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#F3EDF9] text-[#5F259F] hover:bg-[#E7DBF6] disabled:opacity-60"
          >
            {loadingMore ? "Loading..." : "Load older transactions"}
          </button>
        </div>
      )}
    </Card>
  );
}
