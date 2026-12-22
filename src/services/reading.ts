import {
  PRODUCTS,
  REGIONS,
  SEGMENTS,
  hasErrors,
  parseMoney,
  parsePercent,
  validatePromise,
  type PromiseTerms,
} from '../engine';
import { MAX_CONTRACT_BYTES, MAX_CONTRACT_CHARACTERS, type Reading } from '../shared/api';
import { findContract, type JobRow, type Store } from '../storage/store';
import { AppError, badInput, conflict, notFound, recordFailure } from './errors';
import type { ContractReader } from './llmClient';

export const READ_QUEUE = 'read-contract-queue';

/** A job that has not moved for this long belongs to a call that died. */
const STUCK_MS = 5 * 60 * 1000;
const MAX_SUGGESTIONS = 20;
const MAX_QUOTE_CHARACTERS = 2_000;

export interface ReadContractBody extends Record<string, unknown> {
  jobId: string;
  text: string;
}

export interface ReadingQueue {
  push(event: { body: ReadContractBody }): Promise<unknown>;
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

export async function startReading(input: {
  store: Store;
  queue: ReadingQueue;
  projectId: string;
  accountId: string;
  contractId: string;
  text: string;
}): Promise<{ jobId: string }> {
  const { store, queue, projectId, accountId, contractId, text } = input;
  if (!(await store.getSettings(projectId)).readingOn) {
    throw new AppError('READING_OFF', 'Contract reading is turned off. A project admin can turn it on in Settings.');
  }
  if (typeof text !== 'string' || text.trim() === '') throw badInput({ text: 'Paste the contract text first.' });
  // The queue refuses large events, and some letters take several bytes. 100 covers the job id.
  const tooLong = text.length > MAX_CONTRACT_CHARACTERS || Buffer.byteLength(JSON.stringify(text), 'utf8') + 100 > MAX_CONTRACT_BYTES;
  if (tooLong) {
    throw badInput({ text: 'This text is too long to read at once. Paste only the part with the pricing promises, up to 60,000 characters.' });
  }
  if (!findContract(await store.listCustomers(projectId), contractId)) throw notFound('This contract');

  const jobId = await store.insertJob({ projectId, contractId, requestedBy: accountId, charCount: text.length });
  try {
    await queue.push({ body: { jobId, text } });
  } catch (error) {
    await store.moveJob(jobId, 'queued', 'failed');
    throw error;
  }
  return { jobId };
}

async function ownJob(store: Store, projectId: string, jobId: string): Promise<JobRow> {
  const job = await store.getJob(jobId);
  if (!job || job.projectId !== projectId) throw notFound('This reading');
  return job;
}

export async function getReading(input: { store: Store; projectId: string; jobId: string }): Promise<Reading> {
  const job = await ownJob(input.store, input.projectId, input.jobId);
  const waiting = job.status === 'queued' || job.status === 'reading';
  const stuck = waiting && Date.now() - Date.parse(job.updatedAt) > STUCK_MS;
  const drafts = job.status === 'done' ? await input.store.listDrafts(job.id) : [];
  return {
    jobId: job.id,
    status: stuck ? 'failed' : job.status,
    drafts: drafts.map(({ id, status, promise, sourceQuote }) => ({ id, status, promise, sourceQuote })),
    reference: job.reference,
  };
}

async function ownDraft(store: Store, projectId: string, draftId: string) {
  const draft = await store.getDraft(draftId);
  if (!draft) throw notFound('This suggestion');
  return { draft, job: await ownJob(store, projectId, draft.jobId) };
}

export async function discardDraft(input: { store: Store; projectId: string; draftId: string }): Promise<Reading> {
  const { store, projectId, draftId } = input;
  const { draft } = await ownDraft(store, projectId, draftId);
  if (!(await store.moveDraft(draftId, 'suggested', 'discarded'))) throw conflict();
  return getReading({ store, projectId, jobId: draft.jobId });
}

/** The only way a suggestion becomes a promise. Gives back the new promise's id. */
export async function confirmDraft(input: {
  store: Store;
  projectId: string;
  accountId: string;
  draftId: string;
  promise: PromiseTerms;
}): Promise<string> {
  const { store, projectId, accountId, draftId, promise } = input;
  const { draft, job } = await ownDraft(store, projectId, draftId);
  const errors = validatePromise(promise);
  if (hasErrors(errors)) throw badInput(errors);
  if (!findContract(await store.listCustomers(projectId), job.contractId)) throw notFound('This contract');
  if (!(await store.moveDraft(draftId, 'suggested', 'confirmed'))) throw conflict();
  let promiseId: string;
  try {
    await store.raiseRegisterVersion(projectId);
    promiseId = await store.insertPromise(projectId, job.contractId, { ...promise, source: 'reading', sourceQuote: draft.sourceQuote }, accountId);
    await store.raiseRegisterVersion(projectId);
  } catch (error) {
    await store.moveDraft(draftId, 'confirmed', 'suggested');
    throw error;
  }
  await store.addEvent({ projectId, accountId, kind: 'promise_confirmed', detail: { promiseId, draftId, contractId: job.contractId } });
  return promiseId;
}

function chosen<T extends string>(value: unknown, all: readonly T[]): T[] {
  // An unknown word is kept, so validation rejects the suggestion instead of widening it.
  return Array.isArray(value) && value.length > 0 ? ([...new Set(value)] as T[]) : [...all];
}

const orDefault = <T>(value: unknown, fallback: T): T => (value === undefined || value === null || value === '' ? fallback : (value as T));
const readAmount = (value: unknown, parse: (text: string) => bigint | null): bigint | null =>
  typeof value === 'string' || typeof value === 'number' ? parse(String(value)) : null;

/** Null when the suggestion is unusable: bad fields, or a quote that is not in the text. */
export function toDraft(raw: unknown, contractText: string): { promise: PromiseTerms; sourceQuote: string } | null {
  if (raw === null || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const sourceQuote = typeof s.source_quote === 'string' ? collapse(s.source_quote) : '';
  if (!sourceQuote || sourceQuote.length > MAX_QUOTE_CHARACTERS || !collapse(contractText).includes(sourceQuote)) return null;

  const best = s.kind === 'best_price';
  const tolerance = orDefault(s.tolerance_percent, '0');
  const cap = orDefault<unknown>(s.cap_amount, null);
  const toleranceBp = readAmount(tolerance, parsePercent);
  const capCents = cap === null ? null : readAmount(cap, parseMoney);
  // A cap or tolerance we cannot read would change what is owed, so it is not dropped quietly.
  if (best && (toleranceBp === null || (cap !== null && capCents === null))) return null;

  const promise: PromiseTerms = {
    kind: s.kind as PromiseTerms['kind'],
    scope: {
      segments: chosen(s.segments, SEGMENTS),
      regions: chosen(s.regions, REGIONS),
      products: chosen(s.products, PRODUCTS),
      minSeats: orDefault<number | null>(s.min_seats, null),
      maxSeats: orDefault<number | null>(s.max_seats, null),
      termType: orDefault(s.term_type, 'any'),
    },
    activeOnly: orDefault(s.active_only, true),
    windowMonths: orDefault(s.window_months, 0),
    toleranceBp: best ? toleranceBp! : 0n,
    remedy: best ? orDefault(s.remedy, 'forward') : 'forward',
    rebateMonths: best && s.remedy === 'rebate' ? orDefault(s.rebate_months, 0) : 0,
    capCents: best ? capCents : null,
    rounding: 'half_up',
    stacks: false,
    termKey: best ? null : orDefault<PromiseTerms['termKey']>(s.term_to_match, null),
  };
  return hasErrors(validatePromise(promise)) ? null : { promise, sourceQuote };
}

function isQuotaError(error: unknown): boolean {
  const e = error as { status?: unknown; code?: unknown } | null;
  return e?.status === 429 && e.code === 'FORGE_LLMS_USAGE_QUOTA_EXCEEDED';
}

/** Runs once per job, however often the event is delivered. The text is never stored or logged. */
export async function readContract(input: { store: Store; reader: ContractReader; body: ReadContractBody }): Promise<void> {
  const { store, reader, body } = input;
  const job = await store.getJob(body.jobId);
  if (!job || !(await store.moveJob(job.id, 'queued', 'reading'))) return;
  try {
    if (!(await store.getSettings(job.projectId)).readingOn) {
      await store.moveJob(job.id, 'reading', 'failed');
      return;
    }
    const drafts = (await reader.suggestPromises(body.text))
      .slice(0, MAX_SUGGESTIONS)
      .map((raw) => toDraft(raw, body.text))
      .filter((draft) => draft !== null);
    if (drafts.length > 0) await store.insertDrafts(job.id, drafts);
    await store.moveJob(job.id, 'reading', drafts.length > 0 ? 'done' : 'nothing_found');
  } catch (error) {
    if (isQuotaError(error)) {
      await store.moveJob(job.id, 'reading', 'limit_reached');
      return;
    }
    const reference = await recordFailure(error, {
      store,
      projectId: job.projectId,
      accountId: job.requestedBy,
      action: 'readContract',
    });
    await store.moveJob(job.id, 'reading', 'failed', reference);
  }
}
