import React, { useState } from "react";
import { Landmark, PlusCircle, RefreshCw } from "lucide-react";
import { Card, StatusBadge } from "../../components/StatusBadge";
import { accountApi } from "../../services/account.api";
import { AccountType, BankAccount } from "../../types";
import { formatINR, getErrorMessage } from "../../utils/format";

export function AccountsPanel({
  accounts,
  onRefresh,
}: {
  accounts: BankAccount[];
  onRefresh: () => Promise<void>;
}) {
  const [accountType, setAccountType] = useState<AccountType>("SAVINGS");
  const [branch, setBranch] = useState("Main Branch");
  const [picture, setPicture] = useState(
    "https://api.dicebear.com/9.x/initials/svg?seed=NexusUser"
  );
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleRequestAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await accountApi.requestAccount({
        picture,
        accountType,
        branch,
        currency: "INR",
      });
      setFeedback({ type: "ok", text: res.message });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: "err", text: getErrorMessage(err, "Failed to request account") });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-2xl font-bold">My Bank Accounts</h1>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#D8D0E2] text-xs font-semibold text-[#5F259F]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {accounts.length === 0 ? (
          <Card className="p-8 text-center text-sm text-[#7C7483]">
            You have no accounts yet. Submit a request using the form to open a Savings or Current account.
          </Card>
        ) : (
          accounts.map((acc) => (
            <Card key={acc._id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#5F259F]/10 text-[#5F259F] flex items-center justify-center">
                    <Landmark className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display font-bold text-base">
                        {acc.accountType} Account
                      </h3>
                      <StatusBadge status={acc.status} />
                    </div>
                    <p className="text-xs text-[#4B4452] mt-0.5">
                      A/C: {acc.assignedAccountNumber || "Awaiting admin approval"} • IFSC:{" "}
                      {acc.ifscCode}
                    </p>
                    <p className="text-xs text-[#7C7483]">{acc.branch}</p>
                    {acc.rejectionReason && (
                      <p className="text-xs text-rose-600 mt-1">
                        Reason: {acc.rejectionReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <p className="text-xs text-[#7C7483]">Available Balance</p>
                  <p className="font-display text-xl font-extrabold text-[#5F259F] tabular-nums">
                    {formatINR(acc.balance ?? 0)}
                  </p>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      <Card className="lg:col-span-5 p-6 h-fit">
        <div className="flex items-center gap-2 mb-4">
          <PlusCircle className="w-5 h-5 text-[#5F259F]" />
          <h2 className="font-display text-lg font-bold">Request New Account</h2>
        </div>

        <form onSubmit={handleRequestAccount} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              Account Type
            </label>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as AccountType)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            >
              <option value="SAVINGS">SAVINGS</option>
              <option value="CURRENT">CURRENT</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              Preferred Branch
            </label>
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              KYC Profile Picture URL
            </label>
            <input
              type="text"
              required
              value={picture}
              onChange={(e) => setPicture(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-xl text-xs font-medium ${
                feedback.type === "ok"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-rose-50 text-rose-700 border border-rose-200"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-[#5F259F] hover:bg-[#4B1B80] disabled:opacity-60 text-white font-semibold text-sm transition-colors"
          >
            {submitting ? "Submitting Request..." : "Submit Account Request"}
          </button>
        </form>
      </Card>
    </div>
  );
}
