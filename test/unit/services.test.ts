import { beforeEach, describe, expect, it } from 'vitest';
import { validateContract, validateCustomer, validateDeal, validatePromise, type PromiseTerms } from '../../src/engine';
import type { Caller, Services } from '../../src/services/access';
import { COULD_NOT_CHECK, fingerprintOf, todayUtc } from '../../src/services/approval';
import { buildDemoBook, DEMO_DEAL } from '../../src/services/demoBook';
import { JiraError } from '../../src/services/jira';
import { acknowledge, getPanel, saveDeal, setUpDemoBook } from '../../src/services/panel';
import { addApprover, getRegister, removeApprover, removeRow, saveContract, saveCustomer, savePromise, saveSettings, searchPeople } from '../../src/services/register';
import { decode, encode } from '../../src/shared/codec';
import { checkTransition } from '../../src/validator/approvalCheck';
import { fakeJira, ISSUE, memoryStore, PROJECT } from './fakes';

const caller: Caller = { accountId: 'finance', projectId: PROJECT, issueId: ISSUE };
let memory: ReturnType<typeof memoryStore>;
let jira: ReturnType<typeof fakeJira>;
let services: Services;

const move = () => checkTransition(memory.store, { issue: { id: ISSUE } });
const save = async (changes: Partial<typeof DEMO_DEAL>) => {
  const { deal, registerVersion } = await getPanel(services, caller);
  const { version, fingerprint: _f, ...terms } = deal!;
  return saveDeal(services, caller, { deal: { ...terms, ...changes }, expectedVersion: version, registerVersion });
};
const promise = (scope: Partial<PromiseTerms['scope']> = {}): PromiseTerms => ({
  kind: 'best_price', activeOnly: true, windowMonths: 0, toleranceBp: 0n, remedy: 'forward', rebateMonths: 0, capCents: null,
  rounding: 'half_up', stacks: false, termKey: null,
  scope: { segments: ['Enterprise'], regions: ['EMEA'], products: ['Core'], minSeats: null, maxSeats: null, termType: 'any', ...scope },
});

beforeEach(async () => {
  memory = memoryStore();
  jira = fakeJira();
  services = { store: memory.store, jira: jira.jira };
  await setUpDemoBook(services, caller, { addMeAsApprover: true });
});

describe('demo book', () => {
  it('is valid data that a person could have typed', () => {
    const today = todayUtc();
    expect(validateDeal(DEMO_DEAL)).toEqual({});
    const book = buildDemoBook(today);
    expect(book).toHaveLength(12);
    for (const customer of book) {
      expect(validateCustomer(customer)).toEqual({});
      for (const contract of customer.contracts) {
        expect(validateContract(contract, today)).toEqual({});
        for (const p of contract.promises) expect(validatePromise(p)).toEqual({});
      }
    }
  });

  it('refuses a register that already has customers', async () => {
    await expect(setUpDemoBook(services, caller, { addMeAsApprover: false })).rejects.toThrow('The register already has customers, so the demo book was not added.');
  });
});

describe('approval check', () => {
  it('names the amount, passes after acknowledgement and adds one note', async () => {
    const refusal = 'Discount Echo: $104,000.00 is owed to 3 customers. A finance approver must acknowledge it on this ticket first.';
    expect(await move()).toEqual({ result: false, errorMessage: refusal });
    const panel = await getPanel(services, caller);
    const after = await acknowledge(services, caller, { fingerprint: panel.deal!.fingerprint });
    expect(after.approval.state).toBe('acknowledged');
    expect(await move()).toEqual({ result: true });
    await acknowledge(services, caller, { fingerprint: panel.deal!.fingerprint });
    expect(jira.comments).toHaveLength(1);
    const note = JSON.stringify(jira.comments[0]!.body);
    for (const words of ['$104,000.00', 'Brightwater Logistics: $55,000.00, forward price match', 'Kestrel Health: $9,000.00, rebate', 'Priya Raman']) expect(note).toContain(words);
  });

  it('goes out of date when a term changes and counts again when it changes back', async () => {
    await acknowledge(services, caller, { fingerprint: (await getPanel(services, caller)).deal!.fingerprint });
    expect((await save({ seats: 401 })).approval.state).toBe('out_of_date');
    expect((await move()).errorMessage).toContain('The last acknowledgement is out of date because the deal or the register changed.');
    expect((await save({ seats: 400 })).approval.state).toBe('acknowledged');
    expect(await move()).toEqual({ result: true });
  });

  it('goes out of date when the register changes', async () => {
    await acknowledge(services, caller, { fingerprint: (await getPanel(services, caller)).deal!.fingerprint });
    const quill = memory.customers.find((c) => c.name === 'Quill Studio')!;
    await removeRow(services, caller, 'customer', { id: quill.id, version: quill.version });
    expect((await move()).result).toBe(false);
  });

  it('stops counting an acknowledgement when its author is no longer an approver', async () => {
    await acknowledge(services, caller, { fingerprint: (await getPanel(services, caller)).deal!.fingerprint });
    await removeApprover(services, caller, { accountId: 'finance' });
    expect((await move()).result).toBe(false);
  });

  it('passes a ticket without a deal and a deal that owes nothing', async () => {
    expect(await checkTransition(memory.store, { issue: { id: '999' } })).toEqual({ result: true });
    await save({ discountBp: 2_000n });
    expect(await move()).toEqual({ result: true });
  });

  it('names the customer when only terms are owed', async () => {
    await save({ discountBp: 0n, freeMonths: 2 });
    expect((await move()).errorMessage).toBe('Discount Echo: this deal owes terms to Penrose Energy (match 2 free months). A finance approver must acknowledge it on this ticket first.');
  });

  it.each(['getDeal', 'getRegisterVersion', 'getSettings', 'listApprovers', 'listCustomers', 'listAcknowledgements'] as const)('blocks the move when %s fails', async (method) => {
    memory.store[method] = async () => { throw new Error('storage is down'); };
    expect(await move()).toEqual({ result: false, errorMessage: COULD_NOT_CHECK });
  });

  it('blocks the move when a stored row makes no sense or the event has no ticket', async () => {
    memory.customers[0]!.contracts[0]!.promises[0]!.remedy = 'nonsense' as never;
    expect(await move()).toEqual({ result: false, errorMessage: COULD_NOT_CHECK });
    expect(await checkTransition(memory.store, {})).toEqual({ result: false, errorMessage: COULD_NOT_CHECK });
  });
});

describe('acknowledging', () => {
  it('is refused for anyone who is not a finance approver', async () => {
    const { deal } = await getPanel(services, caller);
    await expect(acknowledge(services, { ...caller, accountId: 'someone' }, { fingerprint: deal!.fingerprint })).rejects.toThrow('Only a finance approver can acknowledge this cost.');
  });

  it('is refused for a fingerprint that is no longer current', async () => {
    await expect(acknowledge(services, caller, { fingerprint: 'old' })).rejects.toMatchObject({ code: 'STALE' });
    expect(jira.comments).toHaveLength(0);
  });

  it('records nothing when the note cannot be added, and works on the next try', async () => {
    const { deal } = await getPanel(services, caller);
    const original = jira.jira.addComment;
    jira.jira.addComment = async () => { throw new JiraError(403, 'add comment'); };
    await expect(acknowledge(services, caller, { fingerprint: deal!.fingerprint })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(memory.acknowledgements).toHaveLength(0);
    jira.jira.addComment = original;
    expect((await acknowledge(services, caller, { fingerprint: deal!.fingerprint })).approval.state).toBe('acknowledged');
  });

  it('adds one note when it is pressed twice at once', async () => {
    const { deal } = await getPanel(services, caller);
    await Promise.allSettled([1, 2].map(() => acknowledge(services, caller, { fingerprint: deal!.fingerprint })));
    expect(jira.comments).toHaveLength(1);
  });
});

describe('fingerprint', () => {
  it('changes with every term, the base currency and the register version', () => {
    const base = fingerprintOf(DEMO_DEAL, 'USD', 1);
    expect(fingerprintOf({ ...DEMO_DEAL }, 'USD', 1)).toBe(base);
    const changes = [
      { customerName: 'X' }, { segment: 'SMB' as const }, { region: 'NA' as const }, { product: 'Insights' as const }, { listPriceCents: 1n }, { discountBp: 1n },
      { seats: 1 }, { termMonths: 24 }, { freeMonths: 1 }, { paymentDays: 60 }, { currency: 'EUR' }, { ratePpm: 2n },
    ];
    const prints = [...changes.map((c) => fingerprintOf({ ...DEMO_DEAL, ...c }, 'USD', 1)), fingerprintOf(DEMO_DEAL, 'EUR', 1), fingerprintOf(DEMO_DEAL, 'USD', 2), base];
    expect(new Set(prints).size).toBe(prints.length);
  });
});

describe('saving a deal', () => {
  it('refuses an old deal version and an old register version', async () => {
    const { deal, registerVersion } = await getPanel(services, caller);
    await save({ seats: 401 });
    await expect(saveDeal(services, caller, { deal: DEMO_DEAL, expectedVersion: deal!.version, registerVersion })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(saveDeal(services, caller, { deal: DEMO_DEAL, expectedVersion: 2, registerVersion: registerVersion - 1 })).rejects.toMatchObject({ code: 'STALE' });
  });

  it('refuses bad input before anything is stored', async () => {
    await expect(save({ seats: 0 })).rejects.toMatchObject({ code: 'BAD_INPUT', fields: { seats: 'Enter at least 1 seat.' } });
    await expect(save({ listPriceCents: 600 as never })).rejects.toMatchObject({ code: 'BAD_INPUT' });
  });
});

describe('register', () => {
  it('raises the version by one for every change', async () => {
    const start = memory.version();
    const customer = { name: 'Juniper Rail', segment: 'Enterprise' as const, region: 'EMEA' as const, status: 'active' as const, ownerName: 'Ida Holm', currency: 'USD' };
    const { savedId: customerId } = await saveCustomer(services, caller, { id: null, version: null, customer });
    const signedOn = `${Number(todayUtc().slice(0, 4)) - 1}-01-01`;
    const contract = { product: 'Core' as const, seats: 200, termMonths: 24, signedOn, freeMonths: 0, paymentDays: 30, currency: 'USD', ratePpm: 1_000_000n, periods: [{ months: 24, priceCents: 50_000n }] };
    const { savedId: contractId } = await saveContract(services, caller, { id: null, version: null, customerId, contract });
    const { savedId: promiseId } = await savePromise(services, caller, { id: null, version: null, contractId, promise: promise() });
    await savePromise(services, caller, { id: promiseId, version: 1, contractId, promise: promise({ regions: ['NA'] }) });
    await expect(savePromise(services, caller, { id: promiseId, version: 1, contractId, promise: promise() })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(memory.version()).toBeGreaterThanOrEqual(start + 4);
    await expect(saveCustomer(services, caller, { id: null, version: null, customer })).rejects.toMatchObject({ code: 'BAD_INPUT' });
  });

  it('keeps settings changes to the version the person saw', async () => {
    await saveSettings(services, caller, { baseCurrency: 'EUR', readingOn: false, version: 0 });
    await expect(saveSettings(services, caller, { baseCurrency: 'USD', readingOn: true, version: 0 })).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('permissions, with the screens bypassed', () => {
  it('shows nothing to someone who cannot browse', async () => {
    services.jira = fakeJira({ browse: false }).jira;
    await expect(getPanel(services, caller)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await expect(getRegister(services, caller)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });

  it('refuses saving without Edit issues', async () => {
    services.jira = fakeJira({ edit: false }).jira;
    await expect(save({ seats: 10 })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });

  it('refuses every register change without Administer projects', async () => {
    services.jira = fakeJira({ administer: false }).jira;
    const attempts = [
      setUpDemoBook(services, caller, { addMeAsApprover: true }),
      saveCustomer(services, caller, {} as never), saveContract(services, caller, {} as never), savePromise(services, caller, {} as never),
      ...(['customer', 'contract', 'promise'] as const).map((kind) => removeRow(services, caller, kind, { id: 'x', version: 1 })),
      searchPeople(services, caller, { query: 'a' }), addApprover(services, caller, { accountId: 'a' }), removeApprover(services, caller, { accountId: 'a' }),
      saveSettings(services, caller, { baseCurrency: 'USD', readingOn: true, version: 0 }),
    ];
    for (const attempt of attempts) await expect(attempt).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect((await getRegister(services, caller)).customers).toHaveLength(12);
  });
});

it('writes no names or deal terms into events', async () => {
  await save({ seats: 401 });
  const log = JSON.stringify(memory.events);
  for (const secret of ['Halden', 'Brightwater', '60000', '401']) expect(log).not.toContain(secret);
});

it('carries money through JSON without losing a cent', () => {
  const value = { a: 9_007_199_254_740_993n, b: [{ c: -1n }], d: null, e: '12n' };
  expect(decode(JSON.parse(JSON.stringify(encode(value))))).toEqual(value);
});

describe('a rate on the base currency', () => {
  it('is refused on a deal and on a contract', async () => {
    await expect(save({ ratePpm: 2_000_000n })).rejects.toMatchObject({ code: 'BAD_INPUT' });
    const [customer] = (await getRegister(services, caller)).customers;
    const { id: _id, version: _version, promises: _promises, ...terms } = customer!.contracts[0]!;
    await expect(saveContract(services, caller, { id: null, version: null, customerId: customer!.id, contract: { ...terms, ratePpm: 2_000_000n } })).rejects.toMatchObject({ code: 'BAD_INPUT' });
  });

  it('left over from another base currency does not pass the move', async () => {
    await saveSettings(services, caller, { baseCurrency: 'EUR', readingOn: false, version: 0 });
    expect((await move()).errorMessage).toContain('has a rate other than 1');
  });
});

describe('a refused register change', () => {
  it('leaves the register version alone', async () => {
    const [first, second] = (await getRegister(services, caller)).customers;
    const { id: _id, version: _version, isDemo: _demo, contracts: _contracts, ...details } = first!;
    const start = memory.version();
    await expect(saveCustomer(services, caller, { id: null, version: null, customer: { ...details, name: second!.name.replace(' ', '  ') } })).rejects.toThrow();
    await expect(removeRow(services, caller, 'customer', { id: first!.id, version: 99 })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(memory.version()).toBe(start);
  });
});
