import React, { useState } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { Card } from "../../components/StatusBadge";
import { useBeneficiaries } from "../../hooks/useAuth";
import { getInitials } from "../../utils/format";

export function BeneficiariesPanel() {
  const { beneficiaries, addBeneficiary, removeBeneficiary } = useBeneficiaries();
  const [name, setName] = useState("");
  const [accountIdentifier, setAccountIdentifier] = useState("");
  const [bankLabel, setBankLabel] = useState("Nexus Bank");

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !accountIdentifier.trim()) return;
    addBeneficiary({
      name: name.trim(),
      accountIdentifier: accountIdentifier.trim(),
      bankLabel: bankLabel.trim() || "Nexus Bank",
    });
    setName("");
    setAccountIdentifier("");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <Card className="lg:col-span-7 p-6">
        <h1 className="font-display text-xl font-bold mb-4">Saved Beneficiaries</h1>
        <div className="divide-y divide-[#EFEBF5]">
          {beneficiaries.map((ben) => (
            <div key={ben.id} className="py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#5F259F] text-white font-bold text-xs flex items-center justify-center">
                  {getInitials(ben.name)}
                </div>
                <div>
                  <p className="text-sm font-semibold">{ben.name}</p>
                  <p className="text-xs text-[#7C7483]">
                    {ben.accountIdentifier} • {ben.bankLabel || "Nexus Bank"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeBeneficiary(ben.id)}
                className="p-2 rounded-lg text-[#7C7483] hover:text-rose-600 hover:bg-rose-50 transition-colors"
                title="Remove beneficiary"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Card className="lg:col-span-5 p-6 h-fit">
        <div className="flex items-center gap-2 mb-4">
          <UserPlus className="w-5 h-5 text-[#5F259F]" />
          <h2 className="font-display text-lg font-bold">Add Beneficiary</h2>
        </div>
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1">
              Recipient Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Vikram Desai"
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1">
              Account Number / ID
            </label>
            <input
              type="text"
              required
              value={accountIdentifier}
              onChange={(e) => setAccountIdentifier(e.target.value)}
              placeholder="NXBK..."
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1">
              Bank Label
            </label>
            <input
              type="text"
              value={bankLabel}
              onChange={(e) => setBankLabel(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
            />
          </div>
          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#5F259F] hover:bg-[#4B1B80] text-white font-semibold text-sm transition-colors"
          >
            Save Beneficiary
          </button>
        </form>
      </Card>
    </div>
  );
}
