import { cache } from "./redis.js";

/**
 * Cache keys and namespaces shared by every service, so the service that writes
 * the data and the service that caches it agree on what to invalidate.
 *
 * TTLs are an upper bound on staleness if an invalidation is ever missed
 * (e.g. Redis was briefly unreachable during a write).
 */
export const CacheTtl = {
  /** Display balance. Deleted after every posting; the TTL is only a safety net. */
  balance: 60,
  userAccounts: 120,
  userTransactions: 120,
  accountRequests: 60,
  accountRequestStats: 60,
  staffLists: 120,
  auditLogs: 15,
} as const;

export const CacheKeys = {
  balance: (accountId: string) => `balance:${accountId}`,
  userAccounts: (userId: string) => `accounts:user:${userId}`,
} as const;

export const CacheNs = {
  /** Every page/filter of one user's transaction history. */
  userTransactions: (userId: string) => `tx:user:${userId}`,
  /** Staff account-request lists and their status counts. */
  accountRequests: "account-requests",
  /** Admin user/employee lists. */
  users: "users",
} as const;

/** After money moved: drop display balances and the history of everyone involved. */
export async function invalidateAfterPosting(params: {
  accountIds: Array<string | { toString(): string } | null | undefined>;
  userIds: Array<string | { toString(): string } | null | undefined>;
}): Promise<void> {
  const accountIds = [...new Set(params.accountIds.filter(Boolean).map(String))];
  const userIds = [...new Set(params.userIds.filter(Boolean).map(String))];
  await Promise.all([
    cache.del(...accountIds.map(CacheKeys.balance)),
    cache.bump(...userIds.map(CacheNs.userTransactions)),
  ]);
}

/** After an account was requested, approved, rejected or created. */
export async function invalidateAccountChange(userId?: string | { toString(): string } | null): Promise<void> {
  await Promise.all([
    userId ? cache.del(CacheKeys.userAccounts(String(userId))) : Promise.resolve(),
    cache.bump(CacheNs.accountRequests),
  ]);
}
