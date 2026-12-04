import React, { createContext, useState } from "react";
import { Beneficiary } from "../types";

const STORAGE_KEY = "nexus_customer_beneficiaries";

const DEFAULT_BENEFICIARIES: Beneficiary[] = [
  { id: "ben-1", name: "Priya Sharma", accountIdentifier: "NXBK48291042", bankLabel: "Nexus Savings" },
  { id: "ben-2", name: "Rahul Mehta", accountIdentifier: "NXBK90124418", bankLabel: "Nexus Savings" },
  { id: "ben-3", name: "Ananya Kapoor", accountIdentifier: "NXBK77312095", bankLabel: "Nexus Current" },
];

function loadInitial(): Beneficiary[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Beneficiary[];
  } catch {
    // ignore storage errors
  }
  return DEFAULT_BENEFICIARIES;
}

interface BeneficiaryContextValue {
  beneficiaries: Beneficiary[];
  addBeneficiary: (item: Omit<Beneficiary, "id">) => void;
  removeBeneficiary: (id: string) => void;
}

export const BeneficiaryContext = createContext<BeneficiaryContextValue | null>(null);

export function BeneficiaryProvider({ children }: { children: React.ReactNode }) {
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>(loadInitial);

  const persist = (next: Beneficiary[]) => {
    setBeneficiaries(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const addBeneficiary = (item: Omit<Beneficiary, "id">) => {
    persist([
      { ...item, id: `ben-${Date.now()}` },
      ...beneficiaries,
    ]);
  };

  const removeBeneficiary = (id: string) => {
    persist(beneficiaries.filter((b) => b.id !== id));
  };

  return (
    <BeneficiaryContext.Provider value={{ beneficiaries, addBeneficiary, removeBeneficiary }}>
      {children}
    </BeneficiaryContext.Provider>
  );
}
