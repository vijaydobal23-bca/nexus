import React, { useState } from "react";
import { Search, Users } from "lucide-react";
import { PanelCard, StatusPill } from "../../components/StatusPill";
import { adminApi } from "../../services/admin.api";
import { AccountRecord, StaffUser } from "../../types";
import { formatINR, getErrorMessage } from "../../utils/format";

export function CustomerLookupPanel({ users }: { users: StaffUser[] }) {
  const [identifier, setIdentifier] = useState("");
  const [account, setAccount] = useState<AccountRecord | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const [acc, bal] = await Promise.all([
        adminApi.getAccountByIdentifier(identifier.trim()),
        adminApi.getAccountBalance(identifier.trim()),
      ]);
      setAccount(acc);
      setBalance(bal.balance);
    } catch (err) {
      setAccount(null);
      setBalance(null);
      setError(getErrorMessage(err, "Customer account not found"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <PanelCard className="lg:col-span-6 p-5">
        <div className="flex items-center gap-2.5 mb-4">
          <Search className="w-5 h-5 text-[#5F259F]" />
          <h2 className="font-display text-lg font-bold">Customer Account Lookup</h2>
        </div>

        <form onSubmit={handleLookup} className="flex gap-2 mb-4">
          <input
            type="text"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="A/C Number (NXBK...), Account ID, or User ID"
            className="flex-1 h-10 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 h-10 rounded-xl bg-[#5F259F] text-white text-sm font-semibold hover:bg-[#4B1B80]"
          >
            {loading ? "..." : "Find"}
          </button>
        </form>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        {account && (
          <div className="p-4 rounded-xl bg-[#F5F3FA] space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-bold">{account.assignedAccountNumber || account._id}</span>
              <StatusPill value={account.status} />
            </div>
            <p className="text-xs text-[#4B4452]">
              Type: {account.accountType} • Branch: {account.branch} • IFSC: {account.ifscCode}
            </p>
            <p className="font-display text-lg font-extrabold text-[#5F259F] tabular-nums">
              Balance: {formatINR(balance ?? 0)}
            </p>
          </div>
        )}
      </PanelCard>

      <PanelCard className="lg:col-span-6 p-5">
        <div className="flex items-center gap-2.5 mb-4">
          <Users className="w-5 h-5 text-[#5F259F]" />
          <h2 className="font-display text-lg font-bold">Registered Users Directory</h2>
        </div>
        {users.length === 0 ? (
          <p className="text-xs text-[#7C7483] py-6 text-center">
            User directory is available to Admin accounts.
          </p>
        ) : (
          <div className="divide-y divide-[#EFEBF5] max-h-80 overflow-y-auto">
            {users.map((u) => (
              <div key={u._id || u.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{u.name}</p>
                  <p className="text-xs text-[#7C7483]">{u.email}</p>
                </div>
                <StatusPill value={u.role} />
              </div>
            ))}
          </div>
        )}
      </PanelCard>
    </div>
  );
}
