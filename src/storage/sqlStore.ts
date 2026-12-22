import { randomUUID } from 'node:crypto';
import sql, { type UpdateQueryResponse } from '@forge/sql';
import { nameKey } from '../engine';
import type { Contract, ContractTerms, Customer, CustomerDetails, CustomerPromise, Deal, PricePeriod, PromiseMatch, PromiseTerms, Scope } from '../engine';
import type { ReadingStatus } from '../shared/api';
import { decode, encode } from '../shared/codec';
import { ensureMigrated } from './migrations';
import type { AppliedRow, ApplyPlan, BookCustomer, DealRow, DraftRow, EventRow, JobRow, NewPromise, Store } from './store';

type Row = Record<string, unknown>;
type Param = string | number | bigint | boolean | null;

/** A note claim older than this belongs to a call that died. */
const CLAIM_SECONDS = 60;

/** Forge wraps the database error, so the MySQL code can sit in the context or only in the message. */
export function mysqlCode(error: unknown): string {
  const e = (error ?? {}) as { code?: unknown; message?: unknown; debug?: unknown; context?: { debug?: unknown } };
  const found = [e.code, e.debug, e.context, e.context?.debug, e.message]
    .map((part) => (typeof part === 'string' ? part : JSON.stringify(part ?? '')))
    .join(' ');
  if (/ER_DUP_ENTRY|\b1062\b|Duplicate entry/i.test(found)) return 'ER_DUP_ENTRY';
  if (/ER_NO_SUCH_TABLE|\b1146\b|Table '[^']*' doesn't exist/i.test(found)) return 'ER_NO_SUCH_TABLE';
  return '';
}

const isDuplicate = (error: unknown): boolean => mysqlCode(error) === 'ER_DUP_ENTRY';

/** bigint goes over the wire as text and MySQL turns it back into BIGINT. */
const bind = (params: Param[]): (string | number | null)[] =>
  params.map((p) => (typeof p === 'bigint' ? p.toString() : typeof p === 'boolean' ? (p ? 1 : 0) : p));

async function run<T>(query: string, params: Param[]): Promise<T> {
  const attempt = async (): Promise<T> => (await sql.prepare(query).bindParams(...bind(params)).execute()).rows as T;
  try {
    return await attempt();
  } catch (error) {
    // The first call can arrive before the install trigger has built the tables.
    if (mysqlCode(error) !== 'ER_NO_SUCH_TABLE') throw error;
    await ensureMigrated();
    return attempt();
  }
}

const select = (query: string, ...params: Param[]): Promise<Row[]> => run<Row[]>(query, params);
const change = async (query: string, ...params: Param[]): Promise<number> =>
  Number((await run<UpdateQueryResponse>(query, params)).affectedRows);

const text = (value: unknown): string => String(value);
const count = (value: unknown): number => Number(value);
const big = (value: unknown): bigint => BigInt(String(value));
const now = (): string => new Date().toISOString();

/** (?, ?, ?), (?, ?, ?) for one INSERT of many rows. */
const placeholders = (rows: Param[][]): string => rows.map((row) => `(${row.map(() => '?').join(', ')})`).join(', ');

const ACCOUNT_COLUMNS = 'id, project_id, name, name_key, segment, region, status, owner_name, currency, is_demo, version, updated_by, updated_at';
const CONTRACT_COLUMNS = 'id, project_id, account_id, product, seats, term_months, signed_on, free_months, payment_days, currency, rate_ppm, periods_json, version, updated_by, updated_at';
const PROMISE_COLUMNS = 'id, project_id, contract_id, kind, scope_json, active_only, window_months, tolerance_bp, remedy, rebate_months, cap_cents, rounding, stacks, term_key, source, source_quote, version, updated_by, updated_at';
const DEAL_COLUMNS = 'id, issue_id, project_id, account_name, segment, region, product, list_price_cents, discount_bp, seats, term_months, free_months, payment_days, currency, rate_ppm, version, updated_by, updated_at';

const toJson = (value: unknown): string => JSON.stringify(encode(value));
const fromJson = (value: unknown): unknown => decode(JSON.parse(text(value)));

const accountRow = (id: string, projectId: string, c: CustomerDetails, demo: boolean, by: string): Param[] => [
  id, projectId, c.name.trim(), nameKey(c.name), c.segment, c.region, c.status, c.ownerName.trim(), c.currency, demo, 1, by, now(),
];
const contractRow = (id: string, projectId: string, accountId: string, c: ContractTerms, by: string): Param[] => [
  id, projectId, accountId, c.product, c.seats, c.termMonths, c.signedOn, c.freeMonths, c.paymentDays, c.currency, c.ratePpm, toJson(c.periods), 1, by, now(),
];
const promiseRow = (id: string, projectId: string, contractId: string, p: NewPromise, by: string): Param[] => [
  id, projectId, contractId, p.kind, toJson(p.scope), p.activeOnly, p.windowMonths, p.toleranceBp, p.remedy, p.rebateMonths, p.capCents, p.rounding, p.stacks, p.termKey, p.source, p.sourceQuote, 1, by, now(),
];

function readMatch(row: Row): PromiseMatch {
  return {
    appliedId: text(row.applied_id),
    issueKey: text(row.issue_key),
    on: text(row.matched_on),
    priceCents: row.price_cents === null || row.price_cents === undefined ? null : big(row.price_cents),
    termValue: row.term_value === null || row.term_value === undefined ? null : count(row.term_value),
  };
}

function readPromise(row: Row, matches: Map<string, PromiseMatch>): CustomerPromise {
  const matched = matches.get(text(row.id));
  return {
    id: text(row.id),
    version: count(row.version),
    kind: text(row.kind) as CustomerPromise['kind'],
    scope: fromJson(row.scope_json) as Scope,
    activeOnly: count(row.active_only) === 1,
    windowMonths: count(row.window_months),
    toleranceBp: big(row.tolerance_bp),
    remedy: text(row.remedy) as CustomerPromise['remedy'],
    rebateMonths: count(row.rebate_months),
    capCents: row.cap_cents === null || row.cap_cents === undefined ? null : big(row.cap_cents),
    rounding: text(row.rounding) as CustomerPromise['rounding'],
    stacks: count(row.stacks) === 1,
    termKey: row.term_key ? (text(row.term_key) as CustomerPromise['termKey']) : null,
    source: text(row.source) as CustomerPromise['source'],
    sourceQuote: row.source_quote ? text(row.source_quote) : null,
    ...(matched ? { matched } : {}),
  };
}

function readContract(row: Row, promises: CustomerPromise[]): Contract {
  return {
    id: text(row.id),
    version: count(row.version),
    product: text(row.product) as Contract['product'],
    seats: count(row.seats),
    termMonths: count(row.term_months),
    signedOn: text(row.signed_on),
    freeMonths: count(row.free_months),
    paymentDays: count(row.payment_days),
    currency: text(row.currency),
    ratePpm: big(row.rate_ppm),
    periods: fromJson(row.periods_json) as PricePeriod[],
    promises,
  };
}

function readDeal(row: Row): DealRow {
  return {
    id: text(row.id),
    issueId: text(row.issue_id),
    projectId: text(row.project_id),
    version: count(row.version),
    deal: {
      customerName: text(row.account_name),
      segment: text(row.segment) as Deal['segment'],
      region: text(row.region) as Deal['region'],
      product: text(row.product) as Deal['product'],
      listPriceCents: big(row.list_price_cents),
      discountBp: big(row.discount_bp),
      seats: count(row.seats),
      termMonths: count(row.term_months),
      freeMonths: count(row.free_months),
      paymentDays: count(row.payment_days),
      currency: text(row.currency),
      ratePpm: big(row.rate_ppm),
    },
  };
}

const readDraft = (row: Row): DraftRow => ({
  id: text(row.id),
  jobId: text(row.job_id),
  status: text(row.status) as DraftRow['status'],
  promise: fromJson(row.promise_json) as PromiseTerms,
  sourceQuote: text(row.source_quote),
});

function groupBy(rows: Row[], column: string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = text(row[column]);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

export const sqlStore: Store = {
  async getSettings(projectId) {
    const [row] = await select('SELECT base_currency, contract_reading_on, version FROM settings WHERE project_id = ?', projectId);
    // Version 0 is a project nobody has changed yet.
    if (!row) return { baseCurrency: 'USD', readingOn: true, version: 0 };
    return { baseCurrency: text(row.base_currency), readingOn: count(row.contract_reading_on) === 1, version: count(row.version) };
  },

  async saveSettings(projectId, next, version, by) {
    if (version > 0) {
      return (
        (await change(
          'UPDATE settings SET base_currency = ?, contract_reading_on = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE project_id = ? AND version = ?',
          next.baseCurrency, next.readingOn, by, now(), projectId, version,
        )) > 0
      );
    }
    try {
      await change(
        'INSERT INTO settings (project_id, base_currency, contract_reading_on, version, updated_by, updated_at) VALUES (?, ?, ?, 1, ?, ?)',
        projectId, next.baseCurrency, next.readingOn, by, now(),
      );
      return true;
    } catch (error) {
      if (isDuplicate(error)) return false;
      throw error;
    }
  },

  async listApprovers(projectId) {
    const rows = await select('SELECT account_id FROM finance_approvers WHERE project_id = ? ORDER BY created_at', projectId);
    return rows.map((row) => text(row.account_id));
  },

  async addApprover(projectId, accountId, by) {
    try {
      await change(
        'INSERT INTO finance_approvers (id, project_id, account_id, added_by, created_at) VALUES (?, ?, ?, ?, ?)',
        randomUUID(), projectId, accountId, by, now(),
      );
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  },

  async removeApprover(projectId, accountId) {
    return (await change('DELETE FROM finance_approvers WHERE project_id = ? AND account_id = ?', projectId, accountId)) > 0;
  },

  async getRegisterVersion(projectId) {
    const [row] = await select('SELECT register_version FROM register_meta WHERE project_id = ?', projectId);
    return row ? count(row.register_version) : 0;
  },

  async raiseRegisterVersion(projectId) {
    await change(
      'INSERT INTO register_meta (project_id, register_version) VALUES (?, 1) ON DUPLICATE KEY UPDATE register_version = register_version + 1',
      projectId,
    );
  },

  async listCustomers(projectId) {
    const [accounts, contracts, promises, matchRows] = await Promise.all([
      select(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE project_id = ? ORDER BY name`, projectId),
      select(`SELECT ${CONTRACT_COLUMNS} FROM contracts WHERE project_id = ? ORDER BY signed_on, id`, projectId),
      select(`SELECT ${PROMISE_COLUMNS} FROM promises WHERE project_id = ? ORDER BY updated_at, id`, projectId),
      select('SELECT promise_id, applied_id, issue_key, matched_on, price_cents, term_value FROM promise_matches WHERE project_id = ?', projectId),
    ]);
    const contractsOf = groupBy(contracts, 'account_id');
    const promisesOf = groupBy(promises, 'contract_id');
    const matches = new Map(matchRows.map((row) => [text(row.promise_id), readMatch(row)]));
    return accounts.map(
      (row): Customer => ({
        id: text(row.id),
        version: count(row.version),
        name: text(row.name),
        segment: text(row.segment) as Customer['segment'],
        region: text(row.region) as Customer['region'],
        status: text(row.status) as Customer['status'],
        ownerName: text(row.owner_name),
        currency: text(row.currency),
        isDemo: count(row.is_demo) === 1,
        contracts: (contractsOf.get(text(row.id)) ?? []).map((c) => readContract(c, (promisesOf.get(text(c.id)) ?? []).map((p) => readPromise(p, matches)))),
      }),
    );
  },

  async insertCustomer(projectId, customer, by, id = randomUUID()) {
    const row = accountRow(id, projectId, customer, false, by);
    try {
      await change(`INSERT INTO accounts (${ACCOUNT_COLUMNS}) VALUES ${placeholders([row])}`, ...row);
      return id;
    } catch (error) {
      if (isDuplicate(error)) return null;
      throw error;
    }
  },

  async updateCustomer(projectId, id, version, c, by) {
    try {
      const changed = await change(
        'UPDATE accounts SET name = ?, name_key = ?, segment = ?, region = ?, status = ?, owner_name = ?, currency = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE id = ? AND project_id = ? AND version = ?',
        c.name.trim(), nameKey(c.name), c.segment, c.region, c.status, c.ownerName.trim(), c.currency, by, now(), id, projectId, version,
      );
      return changed > 0 ? 'ok' : 'conflict';
    } catch (error) {
      if (isDuplicate(error)) return 'duplicate';
      throw error;
    }
  },

  async deleteCustomer(projectId, id, version) {
    if ((await change('DELETE FROM accounts WHERE id = ? AND project_id = ? AND version = ?', id, projectId, version)) === 0) return false;
    await change('DELETE FROM promises WHERE project_id = ? AND contract_id IN (SELECT id FROM contracts WHERE account_id = ?)', projectId, id);
    await change('DELETE FROM contracts WHERE project_id = ? AND account_id = ?', projectId, id);
    return true;
  },

  async insertContract(projectId, customerId, contract, by, id = randomUUID()) {
    const row = contractRow(id, projectId, customerId, contract, by);
    try {
      await change(`INSERT INTO contracts (${CONTRACT_COLUMNS}) VALUES ${placeholders([row])}`, ...row);
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
    return id;
  },

  async updateContract(projectId, id, version, c, by) {
    return (
      (await change(
        'UPDATE contracts SET product = ?, seats = ?, term_months = ?, signed_on = ?, free_months = ?, payment_days = ?, currency = ?, rate_ppm = ?, periods_json = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE id = ? AND project_id = ? AND version = ?',
        c.product, c.seats, c.termMonths, c.signedOn, c.freeMonths, c.paymentDays, c.currency, c.ratePpm, toJson(c.periods), by, now(), id, projectId, version,
      )) > 0
    );
  },

  async deleteContract(projectId, id, version) {
    if ((await change('DELETE FROM contracts WHERE id = ? AND project_id = ? AND version = ?', id, projectId, version)) === 0) return false;
    await change('DELETE FROM promises WHERE project_id = ? AND contract_id = ?', projectId, id);
    return true;
  },

  async insertPromise(projectId, contractId, promise, by) {
    const id = randomUUID();
    const row = promiseRow(id, projectId, contractId, promise, by);
    await change(`INSERT INTO promises (${PROMISE_COLUMNS}) VALUES ${placeholders([row])}`, ...row);
    return id;
  },

  async updatePromise(projectId, id, version, p, by) {
    return (
      (await change(
        'UPDATE promises SET kind = ?, scope_json = ?, active_only = ?, window_months = ?, tolerance_bp = ?, remedy = ?, rebate_months = ?, cap_cents = ?, rounding = ?, stacks = ?, term_key = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE id = ? AND project_id = ? AND version = ?',
        p.kind, toJson(p.scope), p.activeOnly, p.windowMonths, p.toleranceBp, p.remedy, p.rebateMonths, p.capCents, p.rounding, p.stacks, p.termKey, by, now(), id, projectId, version,
      )) > 0
    );
  },

  async deletePromise(projectId, id, version) {
    return (await change('DELETE FROM promises WHERE id = ? AND project_id = ? AND version = ?', id, projectId, version)) > 0;
  },

  async insertBook(projectId, customers: BookCustomer[], by) {
    const accounts: Param[][] = [];
    const contracts: Param[][] = [];
    const promises: Param[][] = [];
    for (const customer of customers) {
      const customerId = randomUUID();
      accounts.push(accountRow(customerId, projectId, customer, true, by));
      for (const contract of customer.contracts) {
        const contractId = randomUUID();
        contracts.push(contractRow(contractId, projectId, customerId, contract, by));
        for (const promise of contract.promises) {
          promises.push(promiseRow(randomUUID(), projectId, contractId, { ...promise, source: 'manual', sourceQuote: null }, by));
        }
      }
    }
    await change(`INSERT INTO promises (${PROMISE_COLUMNS}) VALUES ${placeholders(promises)}`, ...promises.flat());
    await change(`INSERT INTO contracts (${CONTRACT_COLUMNS}) VALUES ${placeholders(contracts)}`, ...contracts.flat());
    await change(`INSERT INTO accounts (${ACCOUNT_COLUMNS}) VALUES ${placeholders(accounts)}`, ...accounts.flat());
  },

  async getDeal(issueId) {
    const [row] = await select(`SELECT ${DEAL_COLUMNS} FROM deals WHERE issue_id = ?`, issueId);
    return row ? readDeal(row) : null;
  },

  async listDeals(projectId) {
    return (await select(`SELECT ${DEAL_COLUMNS} FROM deals WHERE project_id = ? ORDER BY updated_at DESC`, projectId)).map(readDeal);
  },

  async insertDeal(projectId, issueId, d, by) {
    const row: Param[] = [
      randomUUID(), issueId, projectId, d.customerName.trim(), d.segment, d.region, d.product, d.listPriceCents, d.discountBp, d.seats, d.termMonths, d.freeMonths, d.paymentDays, d.currency, d.ratePpm, 1, by, now(),
    ];
    try {
      await change(`INSERT INTO deals (${DEAL_COLUMNS}) VALUES ${placeholders([row])}`, ...row);
      return true;
    } catch (error) {
      if (isDuplicate(error)) return false;
      throw error;
    }
  },

  async updateDeal(issueId, version, d, by, projectId) {
    return (
      (await change(
        'UPDATE deals SET project_id = COALESCE(?, project_id), account_name = ?, segment = ?, region = ?, product = ?, list_price_cents = ?, discount_bp = ?, seats = ?, term_months = ?, free_months = ?, payment_days = ?, currency = ?, rate_ppm = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE issue_id = ? AND version = ?',
        projectId ?? null, d.customerName.trim(), d.segment, d.region, d.product, d.listPriceCents, d.discountBp, d.seats, d.termMonths, d.freeMonths, d.paymentDays, d.currency, d.ratePpm, by, now(), issueId, version,
      )) > 0
    );
  },

  async listAcknowledgements(dealId) {
    const rows = await select('SELECT account_id, fingerprint, total_owed_cents, created_at FROM acknowledgements WHERE deal_id = ? ORDER BY created_at DESC', dealId);
    return rows.map((row) => ({
      accountId: text(row.account_id),
      fingerprint: text(row.fingerprint),
      totalCents: big(row.total_owed_cents),
      createdAt: text(row.created_at),
    }));
  },

  async insertAcknowledgement(a) {
    try {
      await change(
        'INSERT INTO acknowledgements (id, deal_id, account_id, fingerprint, total_owed_cents, obligation_count, comment_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        randomUUID(), a.dealId, a.accountId, a.fingerprint, a.totalCents, a.obligationCount, a.commentId, now(),
      );
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  },

  async claimNote(dealId, fingerprint) {
    try {
      await change('INSERT INTO note_claims (deal_id, fingerprint, claimed_at) VALUES (?, ?, ?)', dealId, fingerprint, now());
      return true;
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      const expired = new Date(Date.now() - CLAIM_SECONDS * 1000).toISOString();
      return (await change('UPDATE note_claims SET claimed_at = ? WHERE deal_id = ? AND fingerprint = ? AND claimed_at < ?', now(), dealId, fingerprint, expired)) > 0;
    }
  },

  async releaseNote(dealId, fingerprint) {
    await change('DELETE FROM note_claims WHERE deal_id = ? AND fingerprint = ?', dealId, fingerprint);
  },

  async listApplied(projectId) {
    const rows = await select(
      'SELECT id, project_id, deal_id, issue_key, applied_by, applied_at, finished_at, register_version, undo_started_at, plan_json FROM applied_deals WHERE project_id = ? AND undone_at IS NULL ORDER BY applied_at DESC, id DESC',
      projectId,
    );
    return rows.map((row): AppliedRow => ({
      id: text(row.id),
      projectId: text(row.project_id),
      dealId: text(row.deal_id),
      issueKey: text(row.issue_key),
      appliedBy: text(row.applied_by),
      appliedAt: text(row.applied_at),
      finishedAt: row.finished_at ? text(row.finished_at) : null,
      registerVersion: row.register_version === null || row.register_version === undefined ? null : count(row.register_version),
      undoStartedAt: row.undo_started_at ? text(row.undo_started_at) : null,
      plan: fromJson(row.plan_json) as ApplyPlan,
    }));
  },

  async insertApplied(a) {
    try {
      await change(
        'INSERT INTO applied_deals (id, project_id, deal_id, issue_key, applied_by, applied_at, plan_json, live_key, busy_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        a.id, a.projectId, a.dealId, a.issueKey, a.appliedBy, a.appliedAt, toJson(a.plan), a.dealId, a.projectId,
      );
      return true;
    } catch (error) {
      if (isDuplicate(error)) return false;
      throw error;
    }
  },

  async finishApplied(id, registerVersion) {
    return (
      (await change(
        'UPDATE applied_deals SET finished_at = ?, register_version = ?, busy_key = NULL WHERE id = ? AND finished_at IS NULL AND undo_started_at IS NULL AND undone_at IS NULL',
        now(), registerVersion, id,
      )) > 0
    );
  },

  async startUndo(projectId, id) {
    try {
      return (await change('UPDATE applied_deals SET undo_started_at = ?, busy_key = ? WHERE id = ? AND project_id = ? AND undone_at IS NULL', now(), projectId, id, projectId)) > 0;
    } catch (error) {
      if (isDuplicate(error)) return false;
      throw error;
    }
  },

  async finishUndo(id, by) {
    return (await change('UPDATE applied_deals SET undone_by = ?, undone_at = ?, live_key = NULL, busy_key = NULL WHERE id = ? AND undone_at IS NULL', by, now(), id)) > 0;
  },

  async setMatch(projectId, promiseId, match) {
    if (!match) {
      await change('DELETE FROM promise_matches WHERE project_id = ? AND promise_id = ?', projectId, promiseId);
      return;
    }
    await change(
      'INSERT INTO promise_matches (promise_id, project_id, applied_id, issue_key, matched_on, price_cents, term_value) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE applied_id = VALUES(applied_id), issue_key = VALUES(issue_key), matched_on = VALUES(matched_on), price_cents = VALUES(price_cents), term_value = VALUES(term_value)',
      promiseId, projectId, match.appliedId, match.issueKey, match.on, match.priceCents, match.termValue,
    );
  },

  async insertJob(job) {
    const id = randomUUID();
    await change(
      'INSERT INTO reading_jobs (id, project_id, contract_id, requested_by, status, reference, char_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)',
      id, job.projectId, job.contractId, job.requestedBy, 'queued', job.charCount, now(), now(),
    );
    return id;
  },

  async getJob(id): Promise<JobRow | null> {
    const [row] = await select('SELECT id, project_id, contract_id, requested_by, status, reference, updated_at FROM reading_jobs WHERE id = ?', id);
    if (!row) return null;
    return {
      id: text(row.id),
      projectId: text(row.project_id),
      contractId: text(row.contract_id),
      requestedBy: text(row.requested_by),
      status: text(row.status) as ReadingStatus,
      reference: row.reference ? text(row.reference) : null,
      updatedAt: text(row.updated_at),
    };
  },

  async moveJob(id, from, to, reference = null) {
    return (await change('UPDATE reading_jobs SET status = ?, reference = ?, updated_at = ? WHERE id = ? AND status = ?', to, reference, now(), id, from)) > 0;
  },

  async insertDrafts(jobId, drafts) {
    const rows = drafts.map((d, index): Param[] => [randomUUID(), jobId, index, toJson(d.promise), d.sourceQuote, 'suggested', now()]);
    await change(`INSERT INTO drafts (id, job_id, position, promise_json, source_quote, status, updated_at) VALUES ${placeholders(rows)}`, ...rows.flat());
  },

  async listDrafts(jobId) {
    return (await select('SELECT id, job_id, status, promise_json, source_quote FROM drafts WHERE job_id = ? ORDER BY position', jobId)).map(readDraft);
  },

  async getDraft(id) {
    const [row] = await select('SELECT id, job_id, status, promise_json, source_quote FROM drafts WHERE id = ?', id);
    return row ? readDraft(row) : null;
  },

  async moveDraft(id, from, to) {
    return (await change('UPDATE drafts SET status = ?, updated_at = ? WHERE id = ? AND status = ?', to, now(), id, from)) > 0;
  },

  async addEvent(event: EventRow) {
    await change(
      'INSERT INTO events (id, project_id, issue_id, account_id, kind, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      randomUUID(), event.projectId, event.issueId ?? null, event.accountId ?? null, event.kind, JSON.stringify(event.detail), now(),
    );
  },
};
