import { randomUUID } from 'node:crypto';
import type { Contract, Customer } from '../../src/engine';
import type { Jira, JiraPermissions } from '../../src/services/jira';
import type { AcknowledgementRow, AppliedRow, DealRow, EventRow, Store } from '../../src/storage/store';

export const PROJECT = '10001';
export const ISSUE = '20001';

/** An in-memory store that follows the same version rules as the real one. */
export function memoryStore() {
  const settings = new Map<string, { baseCurrency: string; readingOn: boolean; version: number }>();
  const approvers = new Set<string>();
  const customers: Customer[] = [];
  const deals = new Map<string, DealRow>();
  const acknowledgements: (AcknowledgementRow & { dealId: string; commentId: string | null })[] = [];
  const claims = new Set<string>();
  const applied: (AppliedRow & { undoneAt: string | null })[] = [];
  const live = () => applied.filter((a) => !a.undoneAt);
  const isBusy = (a: AppliedRow) => !a.finishedAt || a.undoStartedAt !== null;
  const events: EventRow[] = [];
  let registerVersion = 0;
  const allContracts = (): Contract[] => customers.flatMap((c) => c.contracts);
  const unused = async (): Promise<never> => {
    throw new Error('Not used in these tests');
  };

  const store: Store = {
    getSettings: async (p) => settings.get(p) ?? { baseCurrency: 'USD', readingOn: true, version: 0 },
    saveSettings: async (p, next, version) => {
      if ((settings.get(p)?.version ?? 0) !== version) return false;
      settings.set(p, { ...next, version: version + 1 });
      return true;
    },
    listApprovers: async () => [...approvers],
    addApprover: async (_p, id) => void approvers.add(id),
    removeApprover: async (_p, id) => approvers.delete(id),
    getRegisterVersion: async () => registerVersion,
    raiseRegisterVersion: async () => void (registerVersion += 1),
    listCustomers: async () => structuredClone(customers),
    insertCustomer: async (_p, c, _by, id = randomUUID()) => {
      if (customers.some((x) => x.name.toLowerCase() === c.name.trim().toLowerCase())) return null;
      customers.push({ ...c, id, version: 1, isDemo: false, contracts: [] });
      return id;
    },
    updateCustomer: async (_p, id, version, c) => {
      const row = customers.find((x) => x.id === id && x.version === version);
      if (!row) return 'conflict';
      Object.assign(row, c, { version: version + 1 });
      return 'ok';
    },
    deleteCustomer: async (_p, id, version) => {
      const index = customers.findIndex((x) => x.id === id && x.version === version);
      if (index < 0) return false;
      customers.splice(index, 1);
      return true;
    },
    insertContract: async (_p, customerId, c, _by, id = randomUUID()) => {
      if (allContracts().some((x) => x.id === id)) return id;
      customers.find((x) => x.id === customerId)!.contracts.push({ ...c, id, version: 1, promises: [] });
      return id;
    },
    updateContract: async (_p, id, version, c) => {
      const row = allContracts().find((x) => x.id === id && x.version === version);
      if (!row) return false;
      Object.assign(row, c, { version: version + 1 });
      return true;
    },
    deleteContract: async (_p, id, version) => {
      for (const c of customers) {
        const index = c.contracts.findIndex((x) => x.id === id && x.version === version);
        if (index >= 0) return c.contracts.splice(index, 1).length > 0;
      }
      return false;
    },
    insertPromise: async (_p, contractId, p) => {
      const id = randomUUID();
      allContracts().find((x) => x.id === contractId)!.promises.push({ ...p, id, version: 1 });
      return id;
    },
    updatePromise: async (_p, id, version, p) => {
      const row = allContracts().flatMap((c) => c.promises).find((x) => x.id === id && x.version === version);
      if (!row) return false;
      Object.assign(row, p, { version: version + 1 });
      return true;
    },
    deletePromise: async (_p, id, version) => {
      for (const c of allContracts()) {
        const index = c.promises.findIndex((x) => x.id === id && x.version === version);
        if (index >= 0) return c.promises.splice(index, 1).length > 0;
      }
      return false;
    },
    insertBook: async (_p, book) => {
      for (const c of book) {
        customers.push({
          ...c, id: randomUUID(), version: 1, isDemo: true,
          contracts: c.contracts.map((k) => ({ ...k, id: randomUUID(), version: 1, promises: k.promises.map((p) => ({ ...p, id: randomUUID(), version: 1, source: 'manual' as const, sourceQuote: null })) })),
        });
      }
    },
    getDeal: async (issueId) => structuredClone(deals.get(issueId) ?? null),
    listDeals: async () => [...deals.values()],
    insertDeal: async (projectId, issueId, deal) => {
      if (deals.has(issueId)) return false;
      deals.set(issueId, { id: randomUUID(), issueId, projectId, version: 1, deal });
      return true;
    },
    updateDeal: async (issueId, version, deal, _by, projectId) => {
      const row = deals.get(issueId);
      if (!row || row.version !== version) return false;
      deals.set(issueId, { ...row, projectId: projectId ?? row.projectId, version: version + 1, deal });
      return true;
    },
    listAcknowledgements: async (dealId) => acknowledgements.filter((a) => a.dealId === dealId).reverse(),
    insertAcknowledgement: async (a) => void acknowledgements.push({ ...a, createdAt: new Date().toISOString() }),
    claimNote: async (d, f) => !claims.has(d + f) && !!claims.add(d + f),
    releaseNote: async (d, f) => void claims.delete(d + f),
    listApplied: async (p) => structuredClone(live().filter((a) => a.projectId === p).reverse()).map(({ undoneAt: _undoneAt, ...a }) => a),
    insertApplied: async (a) => {
      if (live().some((x) => x.dealId === a.dealId || (x.projectId === a.projectId && isBusy(x)))) return false;
      applied.push({ ...structuredClone(a), finishedAt: null, registerVersion: null, undoStartedAt: null, undoneAt: null });
      return true;
    },
    finishApplied: async (id, version) => {
      const row = live().find((a) => a.id === id && !a.finishedAt && !a.undoStartedAt);
      if (row) Object.assign(row, { finishedAt: new Date().toISOString(), registerVersion: version });
      return row !== undefined;
    },
    startUndo: async (p, id) => {
      if (live().some((a) => a.projectId === p && a.id !== id && isBusy(a))) return false;
      const row = live().find((a) => a.id === id);
      if (row) row.undoStartedAt = new Date().toISOString();
      return row !== undefined;
    },
    finishUndo: async (id) => {
      const row = live().find((a) => a.id === id);
      if (row) row.undoneAt = new Date().toISOString();
      return row !== undefined;
    },
    setMatch: async (_p, promiseId, match) => {
      const row = allContracts().flatMap((c) => c.promises).find((x) => x.id === promiseId);
      if (row && match) row.matched = match;
      else if (row) delete row.matched;
    },
    insertJob: unused, getJob: unused, moveJob: unused, insertDrafts: unused, listDrafts: unused, getDraft: unused, moveDraft: unused,
    addEvent: async (e) => void events.push(e),
  };
  return { store, events, acknowledgements, customers, deals, approvers, applied, version: () => registerVersion };
}

export function fakeJira(permissions: Partial<JiraPermissions> = {}) {
  const comments: { issueId: string; body: unknown }[] = [];
  const allowed: JiraPermissions = { browse: true, edit: true, administer: true, createIssues: true, ...permissions };
  const ticket = { key: 'DEAL-9', status: 'To Do' };
  const jira: Jira = {
    getTicket: async () => ({ ...ticket }),
    getPermissions: async () => allowed,
    createIssue: async () => ({ id: ISSUE, key: 'DEAL-9' }),
    addComment: async (issueId, body) => `c${comments.push({ issueId, body })}`,
    findIssues: async (_p, ids) => ids.map((id) => ({ id, key: 'DEAL-9', summary: 'Renewal: Halden Freight', isDone: ticket.status !== 'To Do', status: ticket.status })),
    getNames: async (ids) => new Map(ids.map((id) => [id, `Name of ${id}`])),
    searchPeople: async () => [],
  };
  return { jira, comments, allowed, ticket };
}
