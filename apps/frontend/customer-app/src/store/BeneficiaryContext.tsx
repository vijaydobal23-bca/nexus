import React, { createContext, useState } from "react";
import { Beneficiary } from "../types";

const STORAGE_KEY = "nexus_customer_beneficiaries";

/**
 * Earlier builds seeded three sample payees with realistic account numbers and
 * persisted them to localStorage. Those numbers are not owned by anyone the
 * customer knows; if the bank ever issues one, a tap on the sample payee would
 * send real money to a stranger. They are removed from any stored list on load.
 */
const LEGACY_SAMPLE_BENEFICIARIES = new Set([
  "ben-1:NXBK48291042",
  "ben-2:NXBK90124418",
  "ben-3:NXBK77312095",
]);

function isLegacySample(item: Beneficiary): boolean {
  return LEGACY_SAMPLE_BENEFICIARIES.has(`${item.id}:${item.accountIdentifier}`);
}

function loadInitial(): Beneficiary[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned = (parsed as Beneficiary[]).filter((item) => !isLegacySample(item));
    if (cleaned.length !== parsed.length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return [];
  }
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
