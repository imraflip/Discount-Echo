import { describe, expect, it } from 'vitest';
import { oldestPerAccount, reportStoredAccounts, type PrivacyDeps, type StoredAccount } from '../../src/privacy/report';

const at = (accountId: string, updatedAt: string): StoredAccount => ({ accountId, updatedAt });

function deps(accounts: StoredAccount[], answers: Awaited<ReturnType<PrivacyDeps['report']>>) {
  const erased: string[] = [];
  const reports: StoredAccount[][] = [];
  const value: PrivacyDeps = {
    listAccounts: async () => accounts,
    eraseAccount: async (id) => void erased.push(id),
    report: async (sent) => {
      reports.push(sent);
      return answers;
    },
  };
  return { value, erased, reports };
}

describe('personal data report', () => {
  it('reports each account once with its oldest time and skips erased IDs', () => {
    const rows = [at('a', '2026-02-01T00:00:00.000Z'), at('a', '2026-01-01T00:00:00.000Z'), at('unknown', 'x'), at('unknown:row', 'x'), at('', 'x')];
    expect(oldestPerAccount(rows)).toEqual([at('a', '2026-01-01T00:00:00.000Z')]);
  });

  it('erases closed accounts and leaves updated ones, which store no name', async () => {
    const d = deps([at('a', '1'), at('b', '2')], [{ accountId: 'a', status: 'closed' }, { accountId: 'b', status: 'updated' }]);
    expect(await reportStoredAccounts(d.value)).toEqual({ reported: 2, erased: 1 });
    expect(d.erased).toEqual(['a']);
  });

  it('sends nothing when nothing is stored', async () => {
    const d = deps([], []);
    expect(await reportStoredAccounts(d.value)).toEqual({ reported: 0, erased: 0 });
    expect(d.reports).toEqual([]);
  });
});
