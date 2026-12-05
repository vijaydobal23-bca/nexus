import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Eye,
  EyeOff,
  Landmark,
  Plus,
  Send,
  ShieldCheck,
  UserPlus,
  Wallet,
} from "lucide-react";
import { Card, StatusBadge } from "../../components/StatusBadge";
import { useBeneficiaries } from "../../hooks/useAuth";
import { useIdempotencyKey } from "../../hooks/useIdempotencyKey";
import { paymentApi } from "../../services/payment.api";
import { BankAccount, BankTransaction } from "../../types";
import {
  formatDateTime,
  formatINR,
  getErrorMessage,
  getInitials,
} from "../../utils/format";

interface DashboardOverviewProps {
  accounts: BankAccount[];
  transactions: BankTransaction[];
  onRefresh: () => Promise<void>;
}

const QUICK_AMOUNTS = [500, 1000, 5000];

export function DashboardOverview({
  accounts,
  transactions,
  onRefresh,
}: DashboardOverviewProps) {
  const navigate = useNavigate();
  const { beneficiaries } = useBeneficiaries();

  const [hideBalance, setHideBalance] = useState(false);
  const [selectedBeneficiary, setSelectedBeneficiary] = useState(
    beneficiaries[0]?.accountIdentifier || ""
  );
  const [amount, setAmount] = useState("1000");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [transferMsg, setTransferMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const primaryAccount =
    accounts.find((a) => a.status === "ACTIVE") || accounts[0] || null;
  const idempotency = useIdempotencyKey("TXN", [
    primaryAccount?._id,
    selectedBeneficiary,
    amount,
    note,
  ]);
  const totalBalance = accounts
    .filter((a) => a.status === "ACTIVE")
    .reduce((sum, a) => sum + (a.balance ?? 0), 0);

  const handleQuickSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setTransferMsg(null);
    setSending(true);
    try {
      const res = await paymentApi.transfer({
        fromAccount: primaryAccount?._id,
        toAccount: selectedBeneficiary,
        amount: Number(amount),
        idempotencyKey: idempotency.getKey(),
        note: note || undefined,
      });
      idempotency.settle();
      setTransferMsg({ type: "ok", text: res.message || "Transfer completed!" });
      setNote("");
      await onRefresh();
    } catch (err) {
      idempotency.settle(err);
      setTransferMsg({ type: "err", text: getErrorMessage(err, "Transfer failed") });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Balance Card */}
      <div className="phonepe-gradient rounded-2xl p-6 text-white phonepe-hero-shadow relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-white/10 pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5 relative">
          <div>
            <div className="flex items-center gap-2 text-white/80 text-xs font-semibold uppercase tracking-wider mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {primaryAccount
                  ? `${primaryAccount.accountType} Account • ${primaryAccount.assignedAccountNumber || "Pending Approval"}`
                  : "No Bank Account Yet"}
              </span>
            </div>

            <div className="flex items-center gap-3 mt-2">
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tabular-nums">
                {hideBalance ? "₹ ••••••" : formatINR(totalBalance)}
              </h1>
              <button
                type="button"
                onClick={() => setHideBalance((prev) => !prev)}
                className="p-2 rounded-full bg-white/15 hover:bg-white/25 transition-colors"
                aria-label="Toggle balance visibility"
              >
                {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <p className="text-xs text-white/80 mt-2">
              IFSC: {primaryAccount?.ifscCode || "NXBK0000101"} • Branch:{" "}
              {primaryAccount?.branch || "Main Branch"}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate("/accounts")}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#5F259F] font-semibold text-sm hover:bg-white/95 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Request New Account</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/payments")}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-sm transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>Transfer Funds</span>
            </button>
          </div>
        </div>
      </div>

      {/* PhonePe 4-Tile Quick Action Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "To Account", icon: Send, path: "/payments" },
          { label: "To Beneficiary", icon: UserPlus, path: "/beneficiaries" },
          { label: "Check Balance", icon: Wallet, path: "/accounts" },
          { label: "Request Account", icon: Landmark, path: "/accounts" },
        ].map(({ label, icon: Icon, path }) => (
          <button
            key={label}
            type="button"
            onClick={() => navigate(path)}
            className="bg-white rounded-2xl p-4 border border-[#896D96]/15 phonepe-card-shadow hover:border-[#5F259F]/40 hover:-translate-y-0.5 transition-all flex flex-col items-center gap-2.5 text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#5F259F]/10 text-[#5F259F] flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </div>
            <span className="text-sm font-semibold text-[#281235]">{label}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Quick Transfer Widget */}
        <Card className="lg:col-span-5 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold">Quick Transfer</h2>
            <span className="text-xs font-medium text-[#5F259F]">Instant IMPS</span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-4">
            {beneficiaries.map((ben) => {
              const active = selectedBeneficiary === ben.accountIdentifier;
              return (
                <button
                  key={ben.id}
                  type="button"
                  onClick={() => setSelectedBeneficiary(ben.accountIdentifier)}
                  className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl border text-xs font-medium shrink-0 transition-all ${
                    active
                      ? "border-[#5F259F] bg-[#5F259F]/10 text-[#5F259F]"
                      : "border-[#E6DFEF] hover:border-[#5F259F]/40"
                  }`}
                >
                  <span className="w-8 h-8 rounded-full bg-[#5F259F] text-white font-bold flex items-center justify-center text-xs">
                    {getInitials(ben.name)}
                  </span>
                  <span className="max-w-[76px] truncate">{ben.name.split(" ")[0]}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigate("/beneficiaries")}
              className="flex flex-col items-center gap-1 px-3 py-2 rounded-xl border border-dashed border-[#C7B8DB] text-xs font-medium text-[#5F259F] shrink-0"
            >
              <span className="w-8 h-8 rounded-full bg-[#F5F3FA] flex items-center justify-center">
                <Plus className="w-4 h-4" />
              </span>
              <span>Add</span>
            </button>
          </div>

          <form onSubmit={handleQuickSend} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#4B4452] mb-1">
                Recipient A/C or User ID
              </label>
              <input
                type="text"
                required
                value={selectedBeneficiary}
                onChange={(e) => setSelectedBeneficiary(e.target.value)}
                placeholder="NXBK..."
                className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4B4452] mb-1">
                Amount (₹)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-2.5 text-base font-bold text-[#5F259F]">
                  ₹
                </span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full h-11 pl-8 pr-3.5 rounded-xl border border-[#D8D0E2] text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
                />
              </div>
              <div className="flex gap-2 mt-2">
                {QUICK_AMOUNTS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAmount(String(val))}
                    className="px-3 py-1 rounded-full bg-[#F3EDF9] text-[#5F259F] text-xs font-semibold hover:bg-[#E7DBF6]"
                  >
                    +₹{val.toLocaleString("en-IN")}
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add a note (optional)"
              className="w-full h-10 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />

            {transferMsg && (
              <div
                className={`p-2.5 rounded-xl text-xs font-medium ${
                  transferMsg.type === "ok"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-rose-50 text-rose-700 border border-rose-200"
                }`}
              >
                {transferMsg.text}
              </div>
            )}

            <button
              type="submit"
              disabled={sending || !primaryAccount || primaryAccount.status !== "ACTIVE"}
              className="w-full h-11 rounded-xl bg-[#5F259F] hover:bg-[#4B1B80] disabled:opacity-50 text-white font-semibold text-sm transition-colors"
            >
              {sending ? "Sending..." : "Send Money"}
            </button>
          </form>
        </Card>

        {/* Recent Transactions */}
        <Card className="lg:col-span-7 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => navigate("/transactions")}
              className="text-xs font-semibold text-[#5F259F] hover:underline"
            >
              View All
            </button>
          </div>

          {transactions.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#7C7483]">
              No transactions yet. Once your account is active and funded, transfers appear here.
            </div>
          ) : (
            <div className="divide-y divide-[#EFEBF5]">
              {transactions.slice(0, 6).map((txn) => {
                const isCredit = txn.direction === "CREDIT";
                return (
                  <div
                    key={txn._id}
                    className="py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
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
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {txn.note || (txn.type === "DEPOSIT" ? "Branch Cash Deposit" : "Account Transfer")}
                        </p>
                        <p className="text-xs text-[#7C7483]">
                          {txn.transactionId || txn._id.slice(-8)} • {formatDateTime(txn.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          isCredit ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {isCredit ? "+" : "-"}
                        {formatINR(txn.amount)}
                      </p>
                      <StatusBadge status={txn.direction || txn.status} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
