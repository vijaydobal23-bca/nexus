import { useCallback, useEffect, useState } from "react";
import { accountApi } from "../services/account.api";
import { paymentApi } from "../services/payment.api";
import { BankAccount, BankTransaction } from "../types";
import { getErrorMessage } from "../utils/format";

export function useBankingData() {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accList, txnList] = await Promise.all([
        accountApi.getMyAccounts(),
        paymentApi.getMyTransactions(),
      ]);
      setAccounts(accList);
      setTransactions(txnList);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load banking data"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { accounts, transactions, loading, error, reload };
}
