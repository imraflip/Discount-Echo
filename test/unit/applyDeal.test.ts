import { beforeEach, describe, expect, it } from 'vitest';
import { evaluate, type Customer, type Deal } from '../../src/engine';
import type { Caller, Services } from '../../src/services/access';
import { applyDeal, hasUnfinishedApply, undoApply } from '../../src/services/applyDeal';
import { todayUtc } from '../../src/services/approval';
import { DEMO_DEAL } from '../../src/services/demoBook';
import { acknowledge, getPanel, saveDeal, setUpDemoBook } from '../../src/services/panel';
import { getRegister, saveContract, saveCustomer } from '../../src/services/register';
import type { Store } from '../../src/storage/store';
import { checkTransition } from '../../src/validator/approvalCheck';
import { fakeJira, ISSUE, memoryStore, PROJECT } from './fakes';

const caller: Caller = { accountId: 'finance', projectId: PROJECT, issueId: ISSUE };
const other: Caller = { ...caller, issueId: '20002' };
let memory: ReturnType<typeof memoryStore>;
let jira: ReturnType<typeof fakeJira>;
let services: Services;

const book = () => structuredClone(memory.customers);
const customer = (name: string): Customer => memory.customers.find((c) => c.name === name)!;
const promises = (name: string) => customer(name).contracts.flatMap((c) => c.promises);
const owes = (changes: Partial<Deal> = {}) =>
  evaluate({ deal: { ...DEMO_DEAL, customerName: 'Second Deal', ...changes }, customers: book(), baseCurrency: 'USD', today: todayUtc() });

async function saveTerms(who: Caller, changes: Partial<Deal>): Promise<void> {
  const panel = await getPanel(services, who);
  await saveDeal(services, who, { deal: { ...DEMO_DEAL, ...changes }, expectedVersion: panel.deal?.version ?? 0, registerVersion: panel.registerVersion });
}
async function approve(who = caller): Promise<void> {
  const { deal } = await getPanel(services, who);
  await acknowledge(services, who, { fingerprint: deal!.fingerprint });
  jira.ticket.status = 'Approved';
}
const apply = async (who = caller) => applyDeal(services, who, { fingerprint: (await getPanel(services, who)).deal!.fingerprint });

beforeEach(async () => {
  memory = memoryStore();
  jira = fakeJira();
  services = { store: memory.store, jira: jira.jira };
  await setUpDemoBook(services, caller, { addMeAsApprover: true });
});

describe('applying an approved deal', () => {
  it('shows what will change first', async () => {
    expect((await getPanel(services, caller)).apply).toBeNull();
    await approve();
    const { apply: preview } = await getPanel(services, caller);
    expect(preview).toMatchObject({ state: 'waiting', totalCents: 10_400_000n, addsCustomer: true, contract: 'Core, 400 seats, 12 months, $420.00', applyRefusal: null });
    expect(preview!.changes).toEqual([
      { customerName: 'Brightwater Logistics', what: 'Protected price', before: '$480.00', after: '$420.00', promises: 1 },
      { customerName: 'Kestrel Health', what: 'Protected price', before: '$450.00', after: '$420.00', promises: 1 },
      { customerName: 'Orrin Media', what: 'Protected price', before: '$440.00', after: '$420.00', promises: 2 },
    ]);
    expect(memory.applied).toHaveLength(0);
  });

  it('matches forward and rebate promises and adds the deal as a contract', async () => {
    await approve();
    await apply();
    for (const name of ['Brightwater Logistics', 'Kestrel Health', 'Orrin Media']) {
      for (const p of promises(name)) expect(p.matched).toMatchObject({ priceCents: 42_000n, termValue: null, issueKey: 'DEAL-9' });
    }
    expect(promises('Lumio Schools')[0]!.matched).toBeUndefined();
    expect(customer('Halden Freight')).toMatchObject({
      segment: 'Enterprise', region: 'EMEA', status: 'active',
      contracts: [{ seats: 400, termMonths: 12, signedOn: todayUtc(), periods: [{ months: 12, priceCents: 42_000n }] }],
    });
    expect((await getPanel(services, caller)).apply).toMatchObject({ state: 'applied', totalCents: 10_400_000n, undoRefusal: null });
  });

  it('never counts the same price drop twice', async () => {
    await approve();
    await apply();
    expect(owes().totalCents).toBe(0n);
    const later = owes({ discountBp: 4_000n });
    const line = later.lines.find((l) => l.customerName === 'Brightwater Logistics')!;
    expect(line.amountCents).toBe(5_500_000n);
    expect(line.steps[1]!.numbers).toBe(`Matched to $420.00 by DEAL-9 on ${todayUtc()}`);
  });

  it('rounds the matched price down, so an uneven price owes nothing the second time', async () => {
    await saveTerms(caller, { listPriceCents: 59_999n, discountBp: 3_333n });
    await approve();
    await apply();
    expect(owes({ listPriceCents: 59_999n, discountBp: 3_333n }).totalCents).toBe(0n);
  });

  it('matches a term, so the same free months are no longer an obligation', async () => {
    await saveTerms(caller, { discountBp: 0n, freeMonths: 2 });
    await approve();
    await apply();
    expect(promises('Penrose Energy')[0]!.matched).toMatchObject({ priceCents: null, termValue: 2 });
    expect(owes({ discountBp: 0n, freeMonths: 2 }).obligations).toEqual([]);
    expect(owes({ discountBp: 0n, freeMonths: 3 }).obligations[0]!.steps[1]!.numbers).toContain('Matched to 2 free months by DEAL-9');
  });

  it('adds only a contract when the customer is already in the register', async () => {
    await saveTerms(caller, { customerName: ' quill studio ' });
    await approve();
    const before = book();
    await apply();
    expect(memory.customers).toHaveLength(12);
    expect(customer('Quill Studio').contracts).toHaveLength(2);
    await undoApply(services, caller);
    expect(book()).toEqual(before);
  });
});

describe('refusing to apply', () => {
  it('needs permission to administer, also when the screen is bypassed', async () => {
    await approve();
    services.jira = fakeJira({ administer: false }).jira;
    await expect(applyDeal(services, caller, { fingerprint: 'any' })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await expect(undoApply(services, caller)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect((await getPanel(services, caller)).apply).toBeNull();
  });

  it('needs the ticket to be in Approved right now', async () => {
    await approve();
    jira.ticket.status = 'Done';
    await expect(apply()).rejects.toThrow('This ticket is not in Approved');
    expect(memory.applied).toHaveLength(0);
  });

  it('needs an acknowledgement of the current deal and register', async () => {
    await approve();
    await saveTerms(caller, { seats: 401 });
    await expect(apply()).rejects.toThrow('The deal or the register changed since this cost was acknowledged. Ask a finance approver to acknowledge it again, then apply.');
  });

  it('refuses terms other than the ones the person saw', async () => {
    await approve();
    await expect(applyDeal(services, caller, { fingerprint: 'old' })).rejects.toMatchObject({ code: 'STALE' });
  });

  it('gives up its row when the register changes while it starts', async () => {
    await approve();
    const before = book();
    const insert = memory.store.insertApplied;
    memory.store.insertApplied = async (row) => {
      await memory.store.raiseRegisterVersion(PROJECT);
      return insert(row);
    };
    await expect(apply()).rejects.toMatchObject({ code: 'STALE' });
    expect(book()).toEqual(before);
    expect(await hasUnfinishedApply(memory.store, PROJECT)).toBe(false);
  });

  it('applies once however often it is asked', async () => {
    await approve();
    const { deal } = await getPanel(services, caller);
    await Promise.allSettled([1, 2, 3].map(() => applyDeal(services, caller, { fingerprint: deal!.fingerprint })));
    await expect(apply()).rejects.toThrow('This deal is already applied.');
    expect(memory.applied).toHaveLength(1);
    expect(customer('Halden Freight').contracts).toHaveLength(1);
    expect(memory.events.filter((e) => e.kind === 'deal_applied')).toHaveLength(1);
  });
});

describe('an applied deal', () => {
  it('cannot have its terms changed until the apply is undone', async () => {
    await approve();
    await apply();
    await expect(saveTerms(caller, { seats: 10 })).rejects.toThrow('Undo apply before changing its terms');
  });
});

describe('undoing the latest apply', () => {
  it('puts the register back exactly', async () => {
    await approve();
    const before = book();
    await apply();
    const version = memory.version();
    await undoApply(services, caller);
    expect(book()).toEqual(before);
    expect(memory.version()).toBeGreaterThan(version);
    expect(owes().totalCents).toBe(10_400_000n);
    await expect(undoApply(services, caller)).rejects.toThrow('nothing to undo');
  });

  it('works only on the latest, and gives back the earlier match', async () => {
    await approve();
    await apply();
    const between = book();
    await saveTerms(other, { customerName: 'Second Deal', discountBp: 4_000n });
    await approve(other);
    await apply(other);
    expect(promises('Brightwater Logistics')[0]!.matched!.priceCents).toBe(36_000n);
    await expect(undoApply(services, caller)).rejects.toThrow('Only the latest applied deal can be undone');
    await undoApply(services, other);
    expect(book()).toEqual(between);
  });

  it('is refused after the register changed', async () => {
    await approve();
    await apply();
    const { id: _id, version, isDemo: _demo, contracts: _contracts, ...details } = customer('Quill Studio');
    await saveCustomer(services, caller, { id: customer('Quill Studio').id, version, customer: { ...details, ownerName: 'New Owner' } });
    await expect(undoApply(services, caller)).rejects.toThrow('The register changed after this deal was applied');
  });

  it('names a contract that was added to the new customer', async () => {
    await approve();
    await apply();
    const { id: customerId, contracts } = customer('Halden Freight');
    const { id: _id, version: _version, promises: _promises, ...terms } = contracts[0]!;
    await saveContract(services, caller, { id: null, version: null, customerId, contract: { ...terms, product: 'Insights', seats: 7 } });
    await expect(undoApply(services, caller)).rejects.toThrow('An Insights contract for 7 seats was added to Halden Freight.');
  });
});

describe('a failure half way', () => {
  type Step = 'raiseRegisterVersion' | 'setMatch' | 'insertCustomer' | 'insertContract' | 'finishApplied' | 'deleteContract' | 'deleteCustomer' | 'finishUndo';
  /** Lets some calls through, then fails once. */
  function failOnce(step: Step, after = 0): void {
    const store = memory.store as unknown as Record<Step, (...args: unknown[]) => Promise<unknown>>;
    const original = store[step];
    let calls = 0;
    store[step] = async (...args) => {
      if (calls++ === after) {
        store[step] = original;
        throw new Error('storage is down');
      }
      return original(...args);
    };
  }
  const applySteps: [Step, number][] = [['raiseRegisterVersion', 0], ['setMatch', 0], ['setMatch', 2], ['insertCustomer', 0], ['insertContract', 0], ['finishApplied', 0]];
  const undoSteps: [Step, number][] = [['raiseRegisterVersion', 0], ['setMatch', 1], ['deleteContract', 0], ['deleteCustomer', 0], ['finishUndo', 0]];

  it.each(applySteps)('of applying at %s after %i can be finished', async (step, after) => {
    await approve();
    failOnce(step, after);
    await expect(apply()).rejects.toThrow('storage is down');
    expect(await hasUnfinishedApply(memory.store, PROJECT)).toBe(true);
    expect((await getPanel(services, caller)).apply!.state).toBe('applying');
    await apply();
    expect(memory.applied).toHaveLength(1);
    expect(customer('Halden Freight').contracts).toHaveLength(1);
    expect(owes().totalCents).toBe(0n);
    expect(await hasUnfinishedApply(memory.store, PROJECT)).toBe(false);
  });

  it.each(applySteps)('of applying at %s after %i can be undone', async (step, after) => {
    await approve();
    const before = book();
    failOnce(step, after);
    await expect(apply()).rejects.toThrow('storage is down');
    await undoApply(services, caller);
    expect(book()).toEqual(before);
    expect(await hasUnfinishedApply(memory.store, PROJECT)).toBe(false);
  });

  it.each(undoSteps)('of undoing at %s after %i can be finished', async (step, after) => {
    await approve();
    const before = book();
    await apply();
    failOnce(step, after);
    await expect(undoApply(services, caller)).rejects.toThrow('storage is down');
    await expect(apply()).rejects.toThrow('Undoing this deal has started');
    await undoApply(services, caller);
    expect(book()).toEqual(before);
    expect(memory.events.filter((e) => e.kind === 'apply_undone')).toHaveLength(1);
  });

  it('blocks every approval of a deal until it is finished', async () => {
    await approve();
    failOnce('insertCustomer');
    await expect(apply()).rejects.toThrow('storage is down');
    expect((await checkTransition(memory.store, { issue: { id: ISSUE } })).errorMessage).toContain('could not check this deal');
    expect(await checkTransition(memory.store, { issue: { id: '999' } })).toEqual({ result: true });
    await apply();
    expect(await checkTransition(memory.store, { issue: { id: ISSUE } })).toEqual({ result: true });
  });

  it('stops every other apply in the project until it is finished', async () => {
    await saveTerms(other, { customerName: 'Second Deal', discountBp: 0n });
    await approve();
    failOnce('insertCustomer');
    await expect(apply()).rejects.toThrow('storage is down');
    await expect(apply(other)).rejects.toThrow('The deal on DEAL-9 is only partly applied or undone.');
  });
});

it('keeps names and money out of the event list', async () => {
  await approve();
  await apply();
  const log = JSON.stringify(memory.events);
  for (const secret of ['Halden', 'Brightwater', '42000']) expect(log).not.toContain(secret);
});

it('needs no store method the real one lacks', async () => {
  const { sqlStore } = await import('../../src/storage/sqlStore');
  for (const name of Object.keys(memory.store) as (keyof Store)[]) expect(typeof sqlStore[name]).toBe('function');
});

describe('the Discount Echo tab', () => {
  it('lists the approved deal before and after it is applied', async () => {
    expect((await getRegister(services, caller)).applies).toEqual([]);
    await approve();
    const [waiting] = (await getRegister(services, caller)).applies;
    expect(waiting).toMatchObject({ issueKey: 'DEAL-9', apply: { state: 'waiting', applyRefusal: null } });
    await applyDeal(services, caller, { fingerprint: waiting!.fingerprint });
    expect((await getRegister(services, caller)).applies).toMatchObject([{ apply: { state: 'applied', undoRefusal: null } }]);
  });

  it('refuses a ticket from another project', async () => {
    await approve();
    await expect(applyDeal(services, { ...caller, projectId: '999' }, { fingerprint: 'x' })).rejects.toThrow();
  });
});
