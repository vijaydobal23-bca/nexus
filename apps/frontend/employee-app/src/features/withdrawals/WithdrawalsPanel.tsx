import React, { useState } from "react";
import { ArrowUpFromLine } from "lucide-react";
import { PanelCard } from "../../components/StatusPill";
import { adminApi } from "../../services/admin.api";
import { formatINR, getErrorMessage } from "../../utils/format";

export function WithdrawalsPanel() {
  const [identifier, setIdentifier] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkEligibility = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await adminApi.getAccountBalance(identifier.trim());
      setBalance(res.balance);
    } catch (err) {
      setBalance(null);
      setError(getErrorMessage(err, "Unable to verify balance"));
    }
  };

  return (
    <PanelCard className="p-6 max-w-xl">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-[#5F259F]/10 text-[#5F259F] flex items-center justify-center">
          <ArrowUpFromLine className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-lg font-bold">Counter Withdrawal Verification</h2>
          <p className="text-xs text-[#7C7483]">
            Verify available customer balance before counter cash disbursement
          </p>
        </div>
      </div>

      <form onSubmit={checkEligibility} className="flex gap-2 mb-4">
        <input
          type="text"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="Account Number (NXBK...) or ID"
          className="flex-1 h-10 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
        />
        <button
          type="submit"
          className="px-4 h-10 rounded-xl bg-[#5F259F] text-white text-sm font-semibold hover:bg-[#4B1B80]"
        >
          Check Balance
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {balance !== null && (
        <div className="p-4 rounded-xl bg-[#F5F3FA]">
          <p className="text-xs text-[#7C7483]">Withdrawable Balance</p>
          <p className="font-display text-2xl font-extrabold text-[#5F259F] tabular-nums">
            {formatINR(balance)}
          </p>
        </div>
      )}
    </PanelCard>
  );
}
