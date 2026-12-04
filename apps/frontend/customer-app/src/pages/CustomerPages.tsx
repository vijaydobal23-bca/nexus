import React from "react";
import { AuthForm } from "../features/authentication/AuthForm";
import { DashboardOverview } from "../features/dashboard/DashboardOverview";
import { AccountsPanel } from "../features/accounts/AccountsPanel";
import { SendMoneyPanel } from "../features/payments/SendMoneyPanel";
import { TransactionsTable } from "../features/transactions/TransactionsTable";
import { BeneficiariesPanel } from "../features/beneficiaries/BeneficiariesPanel";
import { useBankingData } from "../hooks/useBankingData";

export function LoginPage() {
  return <AuthForm mode="login" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" />;
}

export function DashboardPage() {
  const { accounts, transactions, loading, reload } = useBankingData();
  if (loading) {
    return <div className="p-8 text-sm text-[#7C7483]">Loading your dashboard...</div>;
  }
  return <DashboardOverview accounts={accounts} transactions={transactions} onRefresh={reload} />;
}

export function AccountsPage() {
  const { accounts, loading, reload } = useBankingData();
  if (loading) {
    return <div className="p-8 text-sm text-[#7C7483]">Loading accounts...</div>;
  }
  return <AccountsPanel accounts={accounts} onRefresh={reload} />;
}

export function PaymentsPage() {
  const { accounts, loading, reload } = useBankingData();
  if (loading) {
    return <div className="p-8 text-sm text-[#7C7483]">Loading accounts...</div>;
  }
  return <SendMoneyPanel accounts={accounts} onSuccess={reload} />;
}

export function TransactionsPage() {
  const { transactions, loading } = useBankingData();
  if (loading) {
    return <div className="p-8 text-sm text-[#7C7483]">Loading transactions...</div>;
  }
  return <TransactionsTable transactions={transactions} />;
}

export function BeneficiariesPage() {
  return <BeneficiariesPanel />;
}
