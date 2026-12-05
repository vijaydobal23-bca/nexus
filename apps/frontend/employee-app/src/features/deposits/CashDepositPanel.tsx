import React, { useState } from "react";
import { ArrowDownToLine } from "lucide-react";
import { PanelCard } from "../../components/StatusPill";
import { adminApi } from "../../services/admin.api";
import { useIdempotencyKey } from "../../hooks/useIdempotencyKey";
import { formatINR, getErrorMessage } from "../../utils/format";

export function CashDepositPanel({ onDeposited }: { onDeposited?: () => Promise<void> }) {
  const [toAccount, setToAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [cashConfirmed, setCashConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const idempotency = useIdempotencyKey("DEP", [toAccount.trim(), amount, note]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setResult(null);
    try {
      const res = await adminApi.depositCash({
        toAccount: toAccount.trim(),
        amount: Number(amount),
        idempotencyKey: idempotency.getKey(),
        cashConfirmed,
        note: note || undefined,
      });
      setResult({
        type: "ok",
        text: `${res.message}. New account balance: ${formatINR(res.balance)}`,
      });
      idempotency.settle();
      setAmount("");
      setCashConfirmed(false);
      if (onDeposited) await onDeposited();
    } catch (err) {
      idempotency.settle(err);
      setResult({ type: "err", text: getErrorMessage(err, "Cash deposit failed") });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PanelCard className="p-5">
      <div className="flex items-center gap-2.5 mb-4">
        <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-700 flex items-center justify-center">
          <ArrowDownToLine className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-display text-base font-bold">Branch Counter Cash Deposit</h3>
          <p className="text-[11px] text-[#7C7483]">
            Credits customer account from bank system vault
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="text"
          required
          value={toAccount}
          onChange={(e) => setToAccount(e.target.value)}
          placeholder="Account Number (NXBK...) or Customer ID"
          className="w-full h-10 px-3 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
        />
        <input
          type="number"
          min="0.01"
          step="0.01"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Deposit Amount in ₹"
          className="w-full h-10 px-3 rounded-xl border border-[#D8D0E2] text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
        />
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Branch counter receipt note (optional)"
          className="w-full h-10 px-3 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
        />

        <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#F5F3FA] text-xs text-[#281235] cursor-pointer">
          <input
            type="checkbox"
            checked={cashConfirmed}
            onChange={(e) => setCashConfirmed(e.target.checked)}
            className="mt-0.5 rounded border-[#D8D0E2] text-[#5F259F] focus:ring-[#5F259F]"
          />
          <span>
            I confirm physical cash has been counted and verified at the branch counter.
          </span>
        </label>

        {result && (
          <div
            className={`p-2.5 rounded-xl text-xs font-medium ${
              result.type === "ok"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-rose-50 text-rose-700 border border-rose-200"
            }`}
          >
            {result.text}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-10 rounded-xl bg-[#5F259F] hover:bg-[#4B1B80] disabled:opacity-50 text-white font-semibold text-sm transition-colors"
        >
          {submitting ? "Processing Deposit..." : "Confirm Cash Deposit"}
        </button>
      </form>
    </PanelCard>
  );
}
