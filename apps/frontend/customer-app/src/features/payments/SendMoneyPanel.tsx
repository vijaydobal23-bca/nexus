import React, { useState } from "react";
import { Send } from "lucide-react";
import { Card } from "../../components/StatusBadge";
import { useBeneficiaries } from "../../hooks/useAuth";
import { paymentApi } from "../../services/payment.api";
import { BankAccount } from "../../types";
import { useIdempotencyKey } from "../../hooks/useIdempotencyKey";
import { formatINR, getErrorMessage } from "../../utils/format";

export function SendMoneyPanel({
  accounts,
  onSuccess,
}: {
  accounts: BankAccount[];
  onSuccess: () => Promise<void>;
}) {
  const { beneficiaries } = useBeneficiaries();
  const activeAccounts = accounts.filter((a) => a.status === "ACTIVE");

  const [fromAccount, setFromAccount] = useState(activeAccounts[0]?._id || "");
  const [toAccount, setToAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const sourceAccount = fromAccount || activeAccounts[0]?._id;
  const idempotency = useIdempotencyKey("TXN", [sourceAccount, toAccount.trim(), amount, note]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setResult(null);
    try {
      const res = await paymentApi.transfer({
        fromAccount: sourceAccount,
        toAccount: toAccount.trim(),
        amount: Number(amount),
        idempotencyKey: idempotency.getKey(),
        note: note || undefined,
      });
      setResult({
        type: "ok",
        text: `${res.message}. Updated balance: ${formatINR(res.balance)}`,
      });
      idempotency.settle();
      setAmount("");
      setNote("");
      await onSuccess();
    } catch (err) {
      idempotency.settle(err);
      setResult({ type: "err", text: getErrorMessage(err, "Transfer failed") });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <Card className="p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-2xl bg-[#5F259F]/10 text-[#5F259F] flex items-center justify-center">
            <Send className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold">Send Money</h1>
            <p className="text-xs text-[#7C7483]">
              Atomic ledger-backed transfer with idempotency protection
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              From Account
            </label>
            <select
              value={fromAccount || activeAccounts[0]?._id || ""}
              onChange={(e) => setFromAccount(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            >
              {activeAccounts.length === 0 ? (
                <option value="">No active accounts available</option>
              ) : (
                activeAccounts.map((acc) => (
                  <option key={acc._id} value={acc._id}>
                    {acc.accountType} ({acc.assignedAccountNumber || acc._id}) —{" "}
                    {formatINR(acc.balance ?? 0)}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              To Account Number / Account ID / User ID
            </label>
            <input
              type="text"
              required
              value={toAccount}
              onChange={(e) => setToAccount(e.target.value)}
              placeholder="e.g. NXBK1234567890"
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
            {beneficiaries.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {beneficiaries.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setToAccount(b.accountIdentifier)}
                    className="px-3 py-1 rounded-full bg-[#F3EDF9] text-[#5F259F] text-xs font-semibold hover:bg-[#E7DBF6]"
                  >
                    {b.name} ({b.accountIdentifier})
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              Amount (₹)
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              Note (optional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Rent, Dinner split, Invoice..."
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
          </div>

          {result && (
            <div
              className={`p-3 rounded-xl text-sm font-medium ${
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
            disabled={submitting || activeAccounts.length === 0}
            className="w-full h-11 rounded-xl bg-[#5F259F] hover:bg-[#4B1B80] disabled:opacity-50 text-white font-semibold text-sm transition-colors"
          >
            {submitting ? "Processing Transfer..." : "Confirm & Send Money"}
          </button>
        </form>
      </Card>
    </div>
  );
}
