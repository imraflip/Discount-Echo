import {
  hasErrors,
  validateContract,
  validateCustomer,
  validatePromise,
  sameName,
  type ContractTerms,
  type CustomerDetails,
  type PromiseTerms,
} from '../engine';
import type { OpenDeal, Person, RegisterData, Target } from '../shared/api';
import { findContract } from '../storage/store';
import { getAccess, requireAdminister, toPermissions, type Access, type Caller, type Services } from './access';
import { todayUtc } from './approval';
import { listRegisterApplies } from './registerApplies';
import { AppError, badInput, conflict, notFound } from './errors';

async function listOpenDeals({ store, jira }: Services, projectId: string): Promise<OpenDeal[]> {
  const rows = await store.listDeals(projectId);
  const issues = new Map((await jira.findIssues(projectId, rows.map((r) => r.issueId))).map((i) => [i.id, i]));
  return rows.flatMap((row) => {
    const issue = issues.get(row.issueId);
    return issue && !issue.isDone && issue.status !== 'Approved' ? [{ issueKey: issue.key, summary: issue.summary, deal: row.deal }] : [];
  });
}

async function buildRegister(services: Services, caller: Caller, access: Access): Promise<RegisterData> {
  const { store, jira } = services;
  const { projectId } = caller;
  const registerVersion = await store.getRegisterVersion(projectId);
  const [customers, settings, approvers, openDeals] = await Promise.all([
    store.listCustomers(projectId),
    store.getSettings(projectId),
    store.listApprovers(projectId),
    listOpenDeals(services, projectId),
  ]);
  const names = await jira.getNames(approvers);
  return {
    customers,
    baseCurrency: settings.baseCurrency,
    today: todayUtc(),
    registerVersion,
    permissions: { ...toPermissions(access), isFinanceApprover: approvers.includes(caller.accountId) },
    openDeals,
    applies: await listRegisterApplies(services, caller, access),
    settings: { ...settings, approvers: approvers.map((accountId) => ({ accountId, name: names.get(accountId) ?? 'Name not available' })) },
  };
}

export async function getRegister(services: Services, caller: Caller): Promise<RegisterData> {
  return buildRegister(services, caller, await getAccess(services, caller));
}

type Kind = 'customer' | 'contract' | 'promise';

/**
 * The version goes up first, so older acknowledgements stop counting even if the change then fails, and again after,
 * so nothing read in between still counts. Anything that can be refused is refused before this is called.
 */
async function changeRegister(services: Services, caller: Caller, kind: Kind, action: 'added' | 'edited' | 'removed', work: () => Promise<string>): Promise<string> {
  await services.store.raiseRegisterVersion(caller.projectId);
  const id = await work();
  await services.store.raiseRegisterVersion(caller.projectId);
  await services.store.addEvent({ projectId: caller.projectId, accountId: caller.accountId, kind: `${kind}_${action}`, detail: { id } });
  return id;
}

const duplicateName = (): AppError =>
  new AppError('BAD_INPUT', 'Some fields need fixing before this can be saved.', { name: 'A customer with this name is already in the register.' });

export async function saveCustomer(services: Services, caller: Caller, input: Target & { customer: CustomerDetails }): Promise<RegisterData & { savedId: string }> {
  const access = await requireAdminister(services, caller);
  const errors = validateCustomer(input.customer ?? ({} as CustomerDetails));
  if (hasErrors(errors)) throw badInput(errors);
  const { store } = services;
  const { projectId, accountId } = caller;
  const { id, version, customer } = input;
  const existing = await store.listCustomers(projectId);
  if (id && !existing.some((c) => c.id === id && c.version === Number(version))) throw conflict();
  if (existing.some((c) => c.id !== id && sameName(c.name, customer.name))) throw duplicateName();
  const savedId = await changeRegister(services, caller, 'customer', id ? 'edited' : 'added', async () => {
    if (!id) {
      const newId = await store.insertCustomer(projectId, customer, accountId);
      if (!newId) throw duplicateName();
      return newId;
    }
    const outcome = await store.updateCustomer(projectId, id, Number(version), customer, accountId);
    if (outcome === 'duplicate') throw duplicateName();
    if (outcome === 'conflict') throw conflict();
    return id;
  });
  return { ...(await buildRegister(services, caller, access)), savedId };
}

export async function saveContract(services: Services, caller: Caller, input: Target & { customerId: string; contract: ContractTerms }): Promise<RegisterData & { savedId: string }> {
  const access = await requireAdminister(services, caller);
  const { baseCurrency } = await services.store.getSettings(caller.projectId);
  const errors = validateContract(input.contract ?? ({} as ContractTerms), todayUtc(), baseCurrency);
  if (hasErrors(errors)) throw badInput(errors);
  const { store } = services;
  const { projectId, accountId } = caller;
  const { id, version, contract, customerId } = input;
  const customers = await store.listCustomers(projectId);
  if (!id && !customers.some((c) => c.id === customerId)) throw notFound('This customer');
  if (id && findContract(customers, id)?.contract.version !== Number(version)) throw conflict();
  const savedId = await changeRegister(services, caller, 'contract', id ? 'edited' : 'added', async () => {
    if (!id) return store.insertContract(projectId, customerId, contract, accountId);
    if (!(await store.updateContract(projectId, id, Number(version), contract, accountId))) throw conflict();
    return id;
  });
  return { ...(await buildRegister(services, caller, access)), savedId };
}

/** A terms match owes no money, so its money fields always hold the same neutral values. */
export function cleanPromise(p: PromiseTerms): PromiseTerms {
  const s = p.scope;
  const scope = { segments: s.segments, regions: s.regions, products: s.products, minSeats: s.minSeats, maxSeats: s.maxSeats, termType: s.termType };
  const shared = { kind: p.kind, scope, activeOnly: p.activeOnly, windowMonths: p.windowMonths };
  if (p.kind === 'terms_match') {
    return { ...shared, toleranceBp: 0n, remedy: 'forward', rebateMonths: 0, capCents: null, rounding: 'half_up', stacks: false, termKey: p.termKey };
  }
  return {
    ...shared, toleranceBp: p.toleranceBp, remedy: p.remedy, rebateMonths: p.remedy === 'rebate' ? p.rebateMonths : 0,
    capCents: p.capCents, rounding: p.rounding, stacks: p.stacks, termKey: null,
  };
}

export async function savePromise(services: Services, caller: Caller, input: Target & { contractId: string; promise: PromiseTerms }): Promise<RegisterData & { savedId: string }> {
  const access = await requireAdminister(services, caller);
  const errors = validatePromise(input.promise ?? ({} as PromiseTerms));
  if (hasErrors(errors)) throw badInput(errors);
  const { store } = services;
  const { projectId, accountId } = caller;
  const { id, version, contractId } = input;
  const promise = cleanPromise(input.promise);
  const customers = await store.listCustomers(projectId);
  if (!id && !findContract(customers, contractId)) throw notFound('This contract');
  const promises = customers.flatMap((c) => c.contracts.flatMap((k) => k.promises));
  if (id && !promises.some((p) => p.id === id && p.version === Number(version))) throw conflict();
  const savedId = await changeRegister(services, caller, 'promise', id ? 'edited' : 'added', async () => {
    if (!id) return store.insertPromise(projectId, contractId, { ...promise, source: 'manual', sourceQuote: null }, accountId);
    if (!(await store.updatePromise(projectId, id, Number(version), promise, accountId))) throw conflict();
    return id;
  });
  return { ...(await buildRegister(services, caller, access)), savedId };
}

export async function removeRow(services: Services, caller: Caller, kind: Kind, input: { id: string; version: number }): Promise<RegisterData> {
  const access = await requireAdminister(services, caller);
  const { store } = services;
  const remove = { customer: store.deleteCustomer, contract: store.deleteContract, promise: store.deletePromise }[kind];
  const customers = await store.listCustomers(caller.projectId);
  const contracts = customers.flatMap((c) => c.contracts);
  const rows = { customer: customers, contract: contracts, promise: contracts.flatMap((c) => c.promises) }[kind];
  if (!rows.some((r) => r.id === input.id && r.version === Number(input.version))) throw conflict();
  await changeRegister(services, caller, kind, 'removed', async () => {
    if (!(await remove.call(store, caller.projectId, String(input.id), Number(input.version)))) throw conflict();
    return input.id;
  });
  return buildRegister(services, caller, access);
}

export async function searchPeople(services: Services, caller: Caller, input: { query: string }): Promise<Person[]> {
  await requireAdminister(services, caller);
  const query = typeof input.query === 'string' ? input.query.trim().slice(0, 100) : '';
  return query.length === 0 ? [] : services.jira.searchPeople(query);
}

export async function addApprover(services: Services, caller: Caller, input: { accountId: string }): Promise<RegisterData> {
  const access = await requireAdminister(services, caller);
  const { accountId } = input;
  // Only someone Jira knows can be added.
  if (typeof accountId !== 'string' || !(await services.jira.getNames([accountId])).has(accountId)) throw notFound('This person');
  await services.store.addApprover(caller.projectId, accountId, caller.accountId);
  await services.store.addEvent({ projectId: caller.projectId, accountId: caller.accountId, kind: 'approver_added', detail: { approver: accountId } });
  return buildRegister(services, caller, access);
}

export async function removeApprover(services: Services, caller: Caller, input: { accountId: string }): Promise<RegisterData> {
  const access = await requireAdminister(services, caller);
  if (await services.store.removeApprover(caller.projectId, String(input.accountId))) {
    await services.store.addEvent({ projectId: caller.projectId, accountId: caller.accountId, kind: 'approver_removed', detail: { approver: input.accountId } });
  }
  return buildRegister(services, caller, access);
}

export async function saveSettings(services: Services, caller: Caller, input: { baseCurrency: string; readingOn: boolean; version: number }): Promise<RegisterData> {
  const access = await requireAdminister(services, caller);
  const { baseCurrency, readingOn, version } = input;
  if (typeof baseCurrency !== 'string' || !/^[A-Z]{3}$/.test(baseCurrency) || typeof readingOn !== 'boolean') {
    throw badInput({ baseCurrency: 'Enter a three-letter currency code, for example USD.' });
  }
  if (!(await services.store.saveSettings(caller.projectId, { baseCurrency, readingOn }, Number(version), caller.accountId))) throw conflict();
  await services.store.addEvent({ projectId: caller.projectId, accountId: caller.accountId, kind: 'settings_saved', detail: { readingOn } });
  return buildRegister(services, caller, access);
}
