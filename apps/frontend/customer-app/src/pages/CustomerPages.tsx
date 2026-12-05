import React, { useState } from "react";
import { AuthForm } from "../features/authentication/AuthForm";
import { DashboardOverview } from "../features/dashboard/DashboardOverview";
import { AccountsPanel } from "../features/accounts/AccountsPanel";
import { SendMoneyPanel } from "../features/payments/SendMoneyPanel";
import { TransactionsTable } from "../features/transactions/TransactionsTable";
import { BeneficiariesPanel } from "../features/beneficiaries/BeneficiariesPanel";
import {
  useAccounts,
  useRecentTransactions,
  useRefreshBanking,
  useTransactionHistory,
} from "../hooks/useBankingData";
import { TransactionDirection } from "../services/payment.api";
import { getErrorMessage } from "../utils/format";

function Loading({ text }: { text: string }) {
  return <div className="p-8 text-sm text-[#7C7483]">{text}</div>;
}

function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="p-8 text-sm text-rose-600">
      {getErrorMessage(error, "Unable to load banking data")}{" "}
      <button type="button" className="underline font-semibold" onClick={retry}>
        Retry
      </button>
    </div>
  );
}

export function LoginPage() {
  return <AuthForm mode="login" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" />;
}

export function DashboardPage() {
  const accounts = useAccounts();
  const recent = useRecentTransactions(6);
  const refresh = useRefreshBanking();

  if (accounts.isPending || recent.isPending) return <Loading text="Loading your dashboard..." />;
  if (accounts.isError) return <LoadError error={accounts.error} retry={() => void accounts.refetch()} />;

  return (
    <DashboardOverview
      accounts={accounts.data}
      transactions={recent.data ?? []}
      onRefresh={refresh}
    />
  );
}

export function AccountsPage() {
  const accounts = useAccounts();
  const refresh = useRefreshBanking();
  if (accounts.isPending) return <Loading text="Loading accounts..." />;
  if (accounts.isError) return <LoadError error={accounts.error} retry={() => void accounts.refetch()} />;
  return <AccountsPanel accounts={accounts.data} onRefresh={refresh} />;
}

export function PaymentsPage() {
  const accounts = useAccounts();
  const refresh = useRefreshBanking();
  if (accounts.isPending) return <Loading text="Loading accounts..." />;
  if (accounts.isError) return <LoadError error={accounts.error} retry={() => void accounts.refetch()} />;
  return <SendMoneyPanel accounts={accounts.data} onSuccess={refresh} />;
}

export function TransactionsPage() {
  const [direction, setDirection] = useState<TransactionDirection>("ALL");
  const history = useTransactionHistory(direction);

  if (history.isError) return <LoadError error={history.error} retry={() => void history.refetch()} />;

  return (
    <TransactionsTable
      transactions={history.data?.pages.flatMap((page) => page.transactions) ?? []}
      loading={history.isPending}
      direction={direction}
      onDirectionChange={setDirection}
      hasMore={Boolean(history.hasNextPage)}
      loadingMore={history.isFetchingNextPage}
      onLoadMore={() => void history.fetchNextPage()}
    />
  );
}

export function BeneficiariesPage() {
  return <BeneficiariesPanel />;
}
