import { randomUUID } from 'node:crypto';
import {
  currentTermOf, dealEffectivePrice, floor, formatMoney, fraction, protectedPriceOf, roundToCents, sameName,
  type Contract, type ContractTerms, type Customer, type CustomerPromise, type Deal, type PromiseMatch,
} from '../engine';
import type { ApplyChange, OwedSummary, PanelApply } from '../shared/api';
import { findContract, type AppliedRow, type ApplyPlan, type Store } from '../storage/store';
import { getAccess, type Access, type Caller, type Services } from './access';
import { checkDeal, type CheckedDeal } from './approval';
import { AppError, notFound, stale } from './errors';
import { JiraError } from './jira';

const APPROVED = 'Approved';
const ALREADY = 'This deal is already applied.';
const CHANGED = 'The deal or the register changed since this cost was acknowledged. Ask a finance approver to acknowledge it again, then apply.';
const NOT_APPROVED = 'This ticket is not in Approved, so its deal cannot be applied. Move it to Approved, then apply.';
const refuse = (message: string): AppError => new AppError('CONFLICT', message);

const isUnfinished = (row: AppliedRow): boolean => row.finishedAt === null || row.undoStartedAt !== null;
const busyMessage = (issueKey: string): string => `The deal on ${issueKey} is only partly applied or undone. Open ${issueKey} and finish that first.`;

/** True while an apply or undo has steps left. The register is half changed then, so nothing may be approved on it. */
export async function hasUnfinishedApply(store: Store, projectId: string): Promise<boolean> {
  return (await store.listApplied(projectId)).some(isUnfinished);
}

const months = (count: number, what: string): string => `${count} ${what}${count === 1 ? '' : 's'}`;

function contractOf(deal: Deal, today: string): ContractTerms {
  const priceCents = roundToCents(fraction(deal.listPriceCents * (10_000n - deal.discountBp), 10_000n), 'half_up');
  return {
    product: deal.product, seats: deal.seats, termMonths: deal.termMonths, signedOn: today, freeMonths: deal.freeMonths,
    paymentDays: deal.paymentDays, currency: deal.currency, ratePpm: deal.ratePpm, periods: [{ months: deal.termMonths, priceCents }],
  };
}

function describeChange(customer: Customer, contract: Contract, promise: CustomerPromise, after: PromiseMatch, baseCurrency: string): ApplyChange {
  const shared = { customerName: customer.name, promises: 1 };
  if (after.priceCents !== null) {
    const before = roundToCents(protectedPriceOf(contract, promise), 'half_up');
    return { ...shared, what: 'Protected price', before: formatMoney(before, baseCurrency), after: formatMoney(after.priceCents, baseCurrency) };
  }
  const free = promise.termKey === 'free_months';
  const say = (count: number): string => months(count, free ? 'free month' : 'payment day');
  return { ...shared, what: free ? 'Free months' : 'Payment days', before: say(currentTermOf(contract, promise)), after: say(after.termValue!) };
}

/** Works out every value the apply will write, before and after, without writing anything. */
export function planApply(checked: CheckedDeal, appliedId: string, issueKey: string): ApplyPlan {
  const { deal, evaluation, customers, baseCurrency, today } = checked;
  const priceCents = floor(dealEffectivePrice(deal));
  const fired = new Set([...evaluation.lines.flatMap((line) => line.promises.map((p) => p.promiseId)), ...evaluation.obligations.map((o) => o.promiseId)]);
  const matches: ApplyPlan['matches'] = [];
  const changes: ApplyChange[] = [];
  for (const customer of customers) {
    for (const contract of customer.contracts) {
      for (const promise of contract.promises) {
        if (!fired.has(promise.id)) continue;
        const isPrice = promise.kind === 'best_price';
        const termValue = promise.termKey === 'free_months' ? deal.freeMonths : deal.paymentDays;
        const after: PromiseMatch = { appliedId, issueKey, on: today, priceCents: isPrice ? priceCents : null, termValue: isPrice ? null : termValue };
        matches.push({ promiseId: promise.id, before: promise.matched ?? null, after });
        const change = describeChange(customer, contract, promise, after, baseCurrency);
        const same = changes.find((c) => c.customerName === change.customerName && c.what === change.what && c.before === change.before);
        if (same) same.promises += 1;
        else changes.push(change);
      }
    }
  }
  const owed = new Map<string, OwedSummary>();
  const owedBy = (customerId: string, customerName: string): OwedSummary => {
    if (!owed.has(customerId)) owed.set(customerId, { customerId, customerName, amountCents: 0n, reasons: [] });
    return owed.get(customerId)!;
  };
  for (const line of evaluation.lines) {
    const summary = owedBy(line.customerId, line.customerName);
    summary.amountCents = line.amountCents;
    const remedies = line.promises.filter((p) => p.counted).map((p) => (p.remedy === 'forward' ? 'Forward price match' : 'Rebate'));
    summary.reasons.push(...new Set(remedies));
  }
  for (const item of evaluation.obligations) owedBy(item.customerId, item.customerName).reasons.push(item.text);

  const existing = customers.find((c) => sameName(c.name, deal.customerName));
  const details = {
    name: deal.customerName.trim(), segment: deal.segment, region: deal.region, status: 'active' as const, ownerName: '', currency: deal.currency,
  };
  return {
    baseCurrency,
    matches,
    customer: existing
      ? { id: existing.id, created: false, details: { ...details, name: existing.name } }
      : { id: randomUUID(), created: true, details },
    contract: { id: randomUUID(), terms: contractOf(deal, today) },
    totalCents: evaluation.totalCents,
    owed: [...owed.values()],
    changes,
  };
}

/** Every step sets a fixed value, so running it all again after a failure ends in the same place. */
async function runApply({ store }: Services, caller: Caller, row: AppliedRow): Promise<void> {
  const { projectId, plan } = row;
  const by = caller.accountId;
  await store.raiseRegisterVersion(projectId);
  for (const { promiseId, after } of plan.matches) await store.setMatch(projectId, promiseId, after);
  if (plan.customer.created) {
    const isThere = async (): Promise<boolean> => (await store.listCustomers(projectId)).some((c) => c.id === plan.customer.id);
    if (!(await isThere()) && !(await store.insertCustomer(projectId, plan.customer.details, by, plan.customer.id)) && !(await isThere())) {
      throw refuse(`${plan.customer.details.name} was added to the register while this deal was being applied. Choose Undo apply, then apply again.`);
    }
  }
  await store.insertContract(projectId, plan.customer.id, plan.contract.terms, by, plan.contract.id);
  await store.raiseRegisterVersion(projectId);
  if (await store.finishApplied(row.id, await store.getRegisterVersion(projectId))) {
    await store.addEvent({ projectId, issueId: caller.issueId, accountId: by, kind: 'deal_applied', detail: { id: row.id, promises: plan.matches.length } });
  }
}

/** The deal on this ticket and the applies still standing, for someone who may change the register. */
async function open(services: Services, caller: Caller): Promise<{ issueId: string; checked: CheckedDeal; live: AppliedRow[]; own: AppliedRow | undefined }> {
  const { store } = services;
  const access = await getAccess(services, caller);
  if (!access.canAdminister) {
    throw new AppError('PERMISSION_DENIED', 'You need permission to administer this project to change the register. Ask a project admin.');
  }
  const { issueId, projectId } = caller;
  if (!issueId) throw notFound('This ticket');
  const [row, checked] = await Promise.all([store.getDeal(issueId), checkDeal(store, issueId)]);
  if (!row || !checked || row.projectId !== projectId) throw notFound('This deal');
  const live = await store.listApplied(projectId);
  return { issueId, checked, live, own: live.find((a) => a.dealId === checked.dealId) };
}

const isAcknowledged = ({ approval }: CheckedDeal): boolean => approval.state === 'nothing_owed' || approval.state === 'acknowledged';

export async function applyDeal(services: Services, caller: Caller, input: { fingerprint: string }): Promise<void> {
  const { store, jira } = services;
  const { projectId, accountId } = caller;
  const { issueId, checked, live, own } = await open(services, caller);
  const ticket = await jira.getTicket(issueId);
  if (ticket.status !== APPROVED) throw refuse(NOT_APPROVED);
  const resume = (row: AppliedRow): Promise<void> => {
    if (row.undoStartedAt) throw refuse('Undoing this deal has started. Choose Undo apply to finish it.');
    if (row.finishedAt) throw refuse(ALREADY);
    return runApply(services, caller, row);
  };
  if (own) return resume(own);
  const busy = live.find(isUnfinished);
  if (busy) throw refuse(busyMessage(busy.issueKey));
  if (!isAcknowledged(checked)) throw new AppError('STALE', CHANGED);
  if (checked.fingerprint !== input.fingerprint) throw stale();

  const id = randomUUID();
  const row: AppliedRow = {
    id, projectId, dealId: checked.dealId, issueKey: ticket.key, appliedBy: accountId, appliedAt: new Date().toISOString(),
    finishedAt: null, registerVersion: null, undoStartedAt: null, plan: planApply(checked, id, ticket.key),
  };
  if (!(await store.insertApplied(row))) {
    // Another click got here first. Its row holds the plan, so help it finish instead of starting a second one.
    const now = await store.listApplied(projectId);
    const first = now.find((a) => a.dealId === checked.dealId);
    if (first) return resume(first);
    throw refuse(busyMessage(now.find(isUnfinished)?.issueKey ?? 'another ticket'));
  }
  // The plan is only right for the deal and register it was worked out from.
  const [version, deal] = await Promise.all([store.getRegisterVersion(projectId), store.getDeal(issueId)]);
  if (version !== checked.registerVersion || deal?.version !== checked.version) {
    await store.finishUndo(id, accountId);
    throw stale();
  }
  await runApply(services, caller, row);
}

/** Why the latest apply cannot be undone any more, or null when it can. */
function undoProblem(row: AppliedRow, live: AppliedRow[], customers: Customer[], registerVersion: number): string | null {
  const latest = live[0];
  if (latest && latest.id !== row.id) return `Only the latest applied deal can be undone, and ${latest.issueKey} was applied after this one.`;
  const { plan } = row;
  const name = plan.customer.details.name;
  // An unfinished apply or undo must always have a way out, so it says what to remove.
  const ending = isUnfinished(row) ? 'Remove it, then choose Undo apply again.' : 'This apply can no longer be undone.';
  const contract = findContract(customers, plan.contract.id)?.contract;
  if (contract && contract.promises.length > 0) {
    const [added] = contract.promises;
    return `A ${added!.kind === 'best_price' ? 'best price' : 'terms match'} promise was added to the contract this deal created for ${name}. ${ending}`;
  }
  const extra = plan.customer.created && customers.find((c) => c.id === plan.customer.id)?.contracts.find((c) => c.id !== plan.contract.id);
  if (extra) return `${extra.product === 'Insights' ? 'An' : 'A'} ${extra.product} contract for ${months(extra.seats, 'seat')} was added to ${name}. ${ending}`;
  if (!isUnfinished(row) && row.registerVersion !== registerVersion) {
    return 'The register changed after this deal was applied, so this apply can no longer be undone.';
  }
  return null;
}

export async function undoApply(services: Services, caller: Caller): Promise<void> {
  const { store } = services;
  const { projectId, accountId } = caller;
  const { checked, live, own } = await open(services, caller);
  if (!own) throw refuse('This deal is not applied, so there is nothing to undo.');
  const problem = undoProblem(own, live, checked.customers, checked.registerVersion);
  if (problem) throw refuse(problem);
  if (!own.undoStartedAt && !(await store.startUndo(projectId, own.id))) {
    throw refuse('Another change to this register is being finished. Reload in a moment, then try again.');
  }
  await store.raiseRegisterVersion(projectId);
  const { plan } = own;
  for (const { promiseId, before } of plan.matches) await store.setMatch(projectId, promiseId, before);
  const contract = findContract(checked.customers, plan.contract.id)?.contract;
  if (contract) await store.deleteContract(projectId, contract.id, contract.version);
  const customer = plan.customer.created && checked.customers.find((c) => c.id === plan.customer.id);
  if (customer) await store.deleteCustomer(projectId, customer.id, customer.version);
  await store.raiseRegisterVersion(projectId);
  if (await store.finishUndo(own.id, accountId)) {
    await store.addEvent({ projectId, issueId: caller.issueId, accountId, kind: 'apply_undone', detail: { id: own.id } });
  }
}

function contractText({ terms }: ApplyPlan['contract']): string {
  const { product, seats, termMonths, freeMonths, periods, currency } = terms;
  const free = freeMonths > 0 ? `, ${months(freeMonths, 'free month')}` : '';
  return `${product}, ${months(seats, 'seat')}, ${months(termMonths, 'month')}${free}, ${formatMoney(periods[0]!.priceCents, currency)}`;
}

/** What the ticket shows about applying. Null when there is nothing to apply or undo here. */
export async function describeApply(services: Services, caller: Caller, access: Access, checked: CheckedDeal): Promise<PanelApply | null> {
  const { store, jira } = services;
  const live = await store.listApplied(caller.projectId);
  const own = live.find((a) => a.dealId === checked.dealId);
  const show = (plan: ApplyPlan) => ({
    baseCurrency: plan.baseCurrency, totalCents: plan.totalCents, owed: plan.owed, changes: plan.changes,
    addsCustomer: plan.customer.created, customerName: plan.customer.details.name, contract: contractText(plan.contract),
  });
  if (own) {
    return {
      ...show(own.plan),
      state: own.undoStartedAt ? 'undoing' : own.finishedAt ? 'applied' : 'applying',
      appliedBy: (await jira.getNames([own.appliedBy])).get(own.appliedBy) ?? 'A project admin',
      appliedAt: own.appliedAt,
      applyRefusal: null,
      undoRefusal: undoProblem(own, live, checked.customers, checked.registerVersion),
    };
  }
  if (!access.canAdminister) return null;
  let ticket: { key: string; status: string };
  try {
    ticket = await jira.getTicket(caller.issueId!);
  } catch (error) {
    // The deal itself must still open when Jira cannot tell us the status.
    if (error instanceof JiraError) return null;
    throw error;
  }
  if (ticket.status !== APPROVED) return null;
  const busy = live.find(isUnfinished);
  return {
    ...show(planApply(checked, 'preview', ticket.key)),
    state: 'waiting',
    appliedBy: null,
    appliedAt: null,
    applyRefusal: busy ? busyMessage(busy.issueKey) : isAcknowledged(checked) ? null : CHANGED,
    undoRefusal: null,
  };
}
