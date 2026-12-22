import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Customer, PromiseTerms } from '../../src/engine';
import { confirmDraft, discardDraft, getReading, readContract, startReading, toDraft } from '../../src/services/reading';
import type { DraftRow, EventRow, JobRow, NewPromise, Store } from '../../src/storage/store';

const QUOTE = 'If any other Enterprise customer pays less, Penrose Energy pays that lower price for the rest of the term.';
const TEXT = `Side letter.\n\nSupport is by email. ${QUOTE.replace('pays less,', 'pays\n   less,')} Both parties keep this confidential.`;
const GOOD = { kind: 'best_price', source_quote: QUOTE, segments: ['Enterprise'] };

function setUp() {
  const jobs = new Map<string, JobRow>();
  const drafts = new Map<string, DraftRow>();
  const promises: (NewPromise & { contractId: string })[] = [];
  const events: EventRow[] = [];
  const state = { readingOn: true, registerVersion: 1, failInsert: false };
  const contract = { id: 'contract-1', promises: [] };
  const customers = [{ id: 'customer-1', name: 'Penrose Energy', contracts: [contract] }] as unknown as Customer[];
  const fake: Partial<Store> = {
    getSettings: async () => ({ baseCurrency: 'USD', readingOn: state.readingOn, version: 1 }),
    listCustomers: async (projectId) => (projectId === 'p1' ? customers : []),
    raiseRegisterVersion: async () => void (state.registerVersion += 1),
    insertPromise: async (_project, contractId, promise) => {
      if (state.failInsert) throw new Error('database down');
      promises.push({ ...promise, contractId });
      return `promise-${promises.length}`;
    },
    insertJob: async (job) => {
      const id = `job-${jobs.size + 1}`;
      jobs.set(id, { id, projectId: job.projectId, contractId: job.contractId, requestedBy: job.requestedBy, status: 'queued', reference: null, updatedAt: new Date().toISOString() });
      return id;
    },
    getJob: async (id) => jobs.get(id) ?? null,
    moveJob: async (id, from, to, reference = null) => {
      const job = jobs.get(id);
      if (job?.status !== from) return false;
      jobs.set(id, { ...job, status: to, reference });
      return true;
    },
    insertDrafts: async (jobId, list) =>
      list.forEach((d) => {
        const id = `draft-${drafts.size + 1}`;
        drafts.set(id, { id, jobId, status: 'suggested', ...d });
      }),
    listDrafts: async (jobId) => [...drafts.values()].filter((d) => d.jobId === jobId),
    getDraft: async (id) => drafts.get(id) ?? null,
    moveDraft: async (id, from, to) => {
      const draft = drafts.get(id);
      if (draft?.status !== from) return false;
      drafts.set(id, { ...draft, status: to });
      return true;
    },
    addEvent: async (event) => void events.push(event),
  };
  const store = fake as Store;
  const queue = { push: vi.fn(async () => ({})) };
  const start = (text = TEXT) => startReading({ store, queue, projectId: 'p1', accountId: 'a1', contractId: 'contract-1', text });
  const read = (jobId: string, suggestPromises: () => Promise<unknown[]>) => readContract({ store, reader: { suggestPromises }, body: { jobId, text: TEXT } });
  const get = (jobId: string) => getReading({ store, projectId: 'p1', jobId });
  return { store, queue, jobs, drafts, promises, events, state, start, read, get };
}

let t: ReturnType<typeof setUp>;
beforeEach(() => {
  t = setUp();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const readOne = async () => {
  const { jobId } = await t.start();
  await t.read(jobId, async () => [GOOD]);
  const draft = (await t.get(jobId)).drafts[0]!;
  return { jobId, draft };
};
const confirm = (draftId: string, promise: PromiseTerms, projectId = 'p1') => confirmDraft({ store: t.store, projectId, accountId: 'a1', draftId, promise });

describe('starting a reading', () => {
  it('queues the job with the text', async () => {
    const { jobId } = await t.start();
    expect(t.queue.push).toHaveBeenCalledWith({ body: { jobId, text: TEXT } });
    expect((await t.get(jobId)).status).toBe('queued');
  });

  it('refuses when reading is turned off', async () => {
    t.state.readingOn = false;
    await expect(t.start()).rejects.toMatchObject({ code: 'READING_OFF' });
  });

  it('refuses text that is empty, too long, or too large in bytes', async () => {
    await expect(t.start('   ')).rejects.toMatchObject({ code: 'BAD_INPUT' });
    await expect(t.start('a'.repeat(60_001))).rejects.toMatchObject({ code: 'BAD_INPUT' });
    await expect(t.start('字'.repeat(30_000))).rejects.toMatchObject({ code: 'BAD_INPUT' });
    await expect(t.start('a'.repeat(60_000))).resolves.toBeTruthy();
    expect(t.jobs.size).toBe(1);
  });

  it('refuses a contract outside the project', async () => {
    const other = startReading({ store: t.store, queue: t.queue, projectId: 'p2', accountId: 'a1', contractId: 'contract-1', text: TEXT });
    await expect(other).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('marks the job failed when the queue refuses it', async () => {
    t.queue.push.mockRejectedValueOnce(new Error('queue down'));
    await expect(t.start()).rejects.toThrow('queue down');
    expect(t.jobs.get('job-1')!.status).toBe('failed');
  });
});

describe('reading a contract', () => {
  it('keeps a good suggestion with its quote', async () => {
    const { jobId, draft } = await readOne();
    expect((await t.get(jobId)).status).toBe('done');
    expect(draft).toMatchObject({ status: 'suggested', sourceQuote: QUOTE });
    expect(draft.promise).toMatchObject({ kind: 'best_price', remedy: 'forward', toleranceBp: 0n, capCents: null, windowMonths: 0 });
    expect(draft.promise.scope).toMatchObject({ segments: ['Enterprise'], regions: ['NA', 'EMEA', 'APAC', 'LATAM'] });
  });

  it('says nothing was found when no suggestion is usable', async () => {
    const { jobId } = await t.start();
    await t.read(jobId, async () => [{ ...GOOD, source_quote: 'You always get the best price.' }, null, 'text']);
    expect((await t.get(jobId)).status).toBe('nothing_found');
  });

  it('reads a job once when its event arrives twice', async () => {
    const { jobId } = await t.start();
    const reader = vi.fn(async () => [GOOD]);
    await t.read(jobId, reader);
    await t.read(jobId, reader);
    expect(reader).toHaveBeenCalledTimes(1);
    expect((await t.get(jobId)).drafts).toHaveLength(1);
  });

  it('tells the hourly limit apart from other failures', async () => {
    const first = await t.start();
    await t.read(first.jobId, async () => {
      throw Object.assign(new Error('quota'), { status: 429, code: 'FORGE_LLMS_USAGE_QUOTA_EXCEEDED' });
    });
    expect((await t.get(first.jobId)).status).toBe('limit_reached');

    const second = await t.start();
    await t.read(second.jobId, async () => {
      throw Object.assign(new Error('slow down'), { status: 429, code: 'RATE_LIMIT_EXCEEDED' });
    });
    expect((await t.get(second.jobId)).status).toBe('failed');
  });

  it('gives a failure a reference that is also in the events, without the text', async () => {
    const { jobId } = await t.start();
    await t.read(jobId, async () => {
      throw new Error(TEXT);
    });
    const { status, reference } = await t.get(jobId);
    expect(status).toBe('failed');
    expect(t.events[0]).toMatchObject({ kind: 'error', detail: { reference } });
    expect(JSON.stringify([t.events, vi.mocked(console.error).mock.calls])).not.toContain('Side letter');
  });

  it('stops when reading was turned off after the job was queued', async () => {
    const { jobId } = await t.start();
    t.state.readingOn = false;
    const reader = vi.fn(async () => [GOOD]);
    await t.read(jobId, reader);
    expect(reader).not.toHaveBeenCalled();
    expect((await t.get(jobId)).status).toBe('failed');
  });

  it('reports a job that stopped moving as failed', async () => {
    const { jobId } = await t.start();
    t.jobs.get(jobId)!.updatedAt = new Date(Date.now() - 6 * 60_000).toISOString();
    expect((await t.get(jobId)).status).toBe('failed');
  });

  it('hides a job from another project', async () => {
    const { jobId } = await t.start();
    await expect(getReading({ store: t.store, projectId: 'p2', jobId })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('turning a suggestion into a draft', () => {
  const draft = (extra: object) => toDraft({ ...GOOD, ...extra }, TEXT);

  it('reads money and percentages exactly', () => {
    const result = draft({ remedy: 'rebate', rebate_months: 12, cap_amount: '15,000.00', tolerance_percent: '2.5' });
    expect(result!.promise).toMatchObject({ remedy: 'rebate', rebateMonths: 12, capCents: 1_500_000n, toleranceBp: 250n });
  });

  it('drops a suggestion it cannot read instead of guessing', () => {
    expect(draft({ cap_amount: 'about ten thousand' })).toBeNull();
    expect(draft({ tolerance_percent: 'some' })).toBeNull();
    expect(draft({ segments: ['Startup'] })).toBeNull();
    expect(draft({ remedy: 'rebate' })).toBeNull();
    expect(draft({ kind: 'discount' })).toBeNull();
  });

  it('needs the term for a terms match', () => {
    expect(draft({ kind: 'terms_match' })).toBeNull();
    expect(draft({ kind: 'terms_match', term_to_match: 'payment_days' })!.promise.termKey).toBe('payment_days');
  });
});

describe('confirming a suggestion', () => {
  it('adds the promise with its source and raises the register version', async () => {
    const { draft } = await readOne();
    expect(t.promises).toHaveLength(0);
    await confirm(draft.id, { ...draft.promise, windowMonths: 24 });
    expect(t.promises).toEqual([expect.objectContaining({ contractId: 'contract-1', source: 'reading', sourceQuote: QUOTE, windowMonths: 24 })]);
    expect(t.state.registerVersion).toBe(2);
    expect(t.drafts.get(draft.id)!.status).toBe('confirmed');
  });

  it('cannot be done twice', async () => {
    const { draft } = await readOne();
    await confirm(draft.id, draft.promise);
    await expect(confirm(draft.id, draft.promise)).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(t.promises).toHaveLength(1);
  });

  it('puts the suggestion back when saving fails', async () => {
    const { draft } = await readOne();
    t.state.failInsert = true;
    await expect(confirm(draft.id, draft.promise)).rejects.toThrow('database down');
    expect(t.drafts.get(draft.id)!.status).toBe('suggested');
  });

  it('refuses bad fields and other projects', async () => {
    const { draft } = await readOne();
    await expect(confirm(draft.id, { ...draft.promise, windowMonths: -1 })).rejects.toMatchObject({ code: 'BAD_INPUT' });
    await expect(confirm(draft.id, draft.promise, 'p2')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(t.drafts.get(draft.id)!.status).toBe('suggested');
  });

  it('is not possible after discarding', async () => {
    const { draft } = await readOne();
    expect((await discardDraft({ store: t.store, projectId: 'p1', draftId: draft.id })).drafts[0]!.status).toBe('discarded');
    await expect(confirm(draft.id, draft.promise)).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});
