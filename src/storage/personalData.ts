import sql from '@forge/sql';
import { ERASED, oldestPerAccount, type StoredAccount } from '../privacy/report';
import { ensureMigrated } from './migrations';

/** Every column that holds an account ID, with the column that dates it. */
const COLUMNS = [
  ['settings', 'updated_by', 'updated_at'],
  ['finance_approvers', 'added_by', 'created_at'],
  ['accounts', 'updated_by', 'updated_at'],
  ['contracts', 'updated_by', 'updated_at'],
  ['promises', 'updated_by', 'updated_at'],
  ['deals', 'updated_by', 'updated_at'],
  ['reading_jobs', 'requested_by', 'created_at'],
  ['events', 'account_id', 'created_at'],
  ['applied_deals', 'applied_by', 'applied_at'],
  ['applied_deals', 'undone_by', 'undone_at'],
] as const;

const APPROVER_EVENTS = "kind IN ('approver_added', 'approver_removed')";

async function run(query: string, ...params: string[]): Promise<Record<string, unknown>[]> {
  return (await sql.prepare(query).bindParams(...params).execute()).rows as Record<string, unknown>[];
}

export async function listStoredAccounts(): Promise<StoredAccount[]> {
  await ensureMigrated();
  const dated = [...COLUMNS, ['finance_approvers', 'account_id', 'created_at'], ['acknowledgements', 'account_id', 'created_at']] as const;
  const union = dated
    .map(([table, column, at]) => `SELECT ${column} AS account_id, ${at} AS at FROM ${table} WHERE ${column} IS NOT NULL`)
    .join(' UNION ALL ');
  const found = (await run(union)).map((row) => ({ accountId: String(row.account_id), updatedAt: String(row.at) }));
  // The person added or removed as approver is only named inside the event itself.
  for (const row of await run(`SELECT detail_json, created_at FROM events WHERE ${APPROVER_EVENTS}`)) {
    const { approver } = JSON.parse(String(row.detail_json)) as { approver?: string };
    if (approver) found.push({ accountId: approver, updatedAt: String(row.created_at) });
  }
  return oldestPerAccount(found);
}

export async function eraseStoredAccount(accountId: string): Promise<void> {
  // A closed account is no longer an approver.
  await run('DELETE FROM finance_approvers WHERE account_id = ?', accountId);
  // The row ID keeps the replacement unique on a deal acknowledged by more than one closed account.
  await run(`UPDATE acknowledgements SET account_id = CONCAT('${ERASED}:', id) WHERE account_id = ?`, accountId);
  for (const [table, column] of COLUMNS) {
    await run(`UPDATE ${table} SET ${column} = '${ERASED}' WHERE ${column} = ?`, accountId);
  }
  await run(`UPDATE events SET detail_json = '{}' WHERE ${APPROVER_EVENTS} AND detail_json LIKE ?`, `%"${accountId}"%`);
}
