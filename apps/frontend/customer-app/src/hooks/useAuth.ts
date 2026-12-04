import { useContext } from "react";
import { AuthContext } from "../store/AuthContext";
import { BeneficiaryContext } from "../store/BeneficiaryContext";

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function useBeneficiaries() {
  const ctx = useContext(BeneficiaryContext);
  if (!ctx) throw new Error("useBeneficiaries must be used inside BeneficiaryProvider");
  return ctx;
}
