/** One stored account ID and the oldest time the app has had it. */
export interface StoredAccount {
  accountId: string;
  updatedAt: string;
}

export interface PrivacyDeps {
  listAccounts(): Promise<StoredAccount[]>;
  eraseAccount(accountId: string): Promise<void>;
  report(accounts: StoredAccount[]): Promise<{ accountId: string; status: 'updated' | 'closed' }[]>;
}

/** What an erased account ID is replaced with. It is never reported. */
export const ERASED = 'unknown';

/** Keeps the earliest time for each real account ID. */
export function oldestPerAccount(rows: StoredAccount[]): StoredAccount[] {
  const oldest = new Map<string, string>();
  for (const { accountId, updatedAt } of rows) {
    if (!accountId || accountId.startsWith(ERASED)) continue;
    const seen = oldest.get(accountId);
    if (seen === undefined || updatedAt < seen) oldest.set(accountId, updatedAt);
  }
  return [...oldest].map(([accountId, updatedAt]) => ({ accountId, updatedAt }));
}

/**
 * Tells Atlassian which account IDs are stored and erases the closed ones.
 * An "updated" answer needs nothing: names are read from Jira when shown and never stored.
 */
export async function reportStoredAccounts(deps: PrivacyDeps): Promise<{ reported: number; erased: number }> {
  const accounts = await deps.listAccounts();
  if (accounts.length === 0) return { reported: 0, erased: 0 };
  const closed = (await deps.report(accounts)).filter((answer) => answer.status === 'closed');
  for (const { accountId } of closed) await deps.eraseAccount(accountId);
  return { reported: accounts.length, erased: closed.length };
}
