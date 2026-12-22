import type { ApplyChange, OwedSummary, ReadingStatus } from '../shared/api';
import type { Contract, ContractTerms, Customer, CustomerDetails, CustomerPromise, Deal, PromiseMatch, PromiseTerms } from '../engine';

export interface DealRow {
  id: string;
  issueId: string;
  projectId: string;
  version: number;
  deal: Deal;
}

export interface SettingsRow {
  baseCurrency: string;
  readingOn: boolean;
  version: number;
}

export interface AcknowledgementRow {
  accountId: string;
  fingerprint: string;
  totalCents: bigint;
  createdAt: string;
}

/** Everything an apply will write, fixed before the first write so a retry does the same thing. */
export interface ApplyPlan {
  baseCurrency: string;
  matches: { promiseId: string; before: PromiseMatch | null; after: PromiseMatch }[];
  customer: { id: string; created: boolean; details: CustomerDetails };
  contract: { id: string; terms: ContractTerms };
  totalCents: bigint;
  owed: OwedSummary[];
  changes: ApplyChange[];
}

export interface AppliedRow {
  id: string;
  projectId: string;
  dealId: string;
  issueKey: string;
  appliedBy: string;
  appliedAt: string;
  /** Null while the apply has steps left. */
  finishedAt: string | null;
  /** The register version when the apply finished. */
  registerVersion: number | null;
  undoStartedAt: string | null;
  plan: ApplyPlan;
}

export interface JobRow {
  id: string;
  projectId: string;
  contractId: string;
  requestedBy: string;
  status: ReadingStatus;
  reference: string | null;
  updatedAt: string;
}

export interface DraftRow {
  id: string;
  jobId: string;
  status: 'suggested' | 'confirmed' | 'discarded';
  promise: PromiseTerms;
  sourceQuote: string;
}

export interface EventRow {
  projectId: string;
  issueId?: string | null;
  accountId?: string | null;
  kind: string;
  /** Ids, codes and counts only. Never contract text, names or deal terms. */
  detail: Record<string, string | number | boolean | null>;
}

export type NewPromise = PromiseTerms & Pick<CustomerPromise, 'source' | 'sourceQuote'>;

/**
 * Everything the services need from storage. Methods that change a row the user has seen
 * return false when its version moved on. Every lookup is limited to one project.
 */
export interface Store {
  getSettings(projectId: string): Promise<SettingsRow>;
  saveSettings(projectId: string, next: { baseCurrency: string; readingOn: boolean }, version: number, by: string): Promise<boolean>;
  listApprovers(projectId: string): Promise<string[]>;
  addApprover(projectId: string, accountId: string, by: string): Promise<void>;
  removeApprover(projectId: string, accountId: string): Promise<boolean>;

  getRegisterVersion(projectId: string): Promise<number>;
  raiseRegisterVersion(projectId: string): Promise<void>;
  listCustomers(projectId: string): Promise<Customer[]>;

  /** Null when the project already has a customer with this name. */
  insertCustomer(projectId: string, customer: CustomerDetails, by: string, id?: string): Promise<string | null>;
  updateCustomer(projectId: string, id: string, version: number, customer: CustomerDetails, by: string): Promise<'ok' | 'conflict' | 'duplicate'>;
  deleteCustomer(projectId: string, id: string, version: number): Promise<boolean>;
  /** With a fixed id, a second call changes nothing. */
  insertContract(projectId: string, customerId: string, contract: ContractTerms, by: string, id?: string): Promise<string>;
  updateContract(projectId: string, id: string, version: number, contract: ContractTerms, by: string): Promise<boolean>;
  deleteContract(projectId: string, id: string, version: number): Promise<boolean>;
  insertPromise(projectId: string, contractId: string, promise: NewPromise, by: string): Promise<string>;
  updatePromise(projectId: string, id: string, version: number, promise: PromiseTerms, by: string): Promise<boolean>;
  deletePromise(projectId: string, id: string, version: number): Promise<boolean>;
  /** Children first, customers last in one statement, so a half-finished book is never visible. */
  insertBook(projectId: string, customers: BookCustomer[], by: string): Promise<void>;

  getDeal(issueId: string): Promise<DealRow | null>;
  listDeals(projectId: string): Promise<DealRow[]>;
  /** False when the ticket already has a deal. */
  insertDeal(projectId: string, issueId: string, deal: Deal, by: string): Promise<boolean>;
  /** A project id moves the deal along with a ticket that changed project. */
  updateDeal(issueId: string, version: number, deal: Deal, by: string, projectId?: string): Promise<boolean>;

  /** Newest first. */
  listAcknowledgements(dealId: string): Promise<AcknowledgementRow[]>;
  insertAcknowledgement(row: { dealId: string; accountId: string; fingerprint: string; totalCents: bigint; obligationCount: number; commentId: string | null }): Promise<void>;
  /** Only one caller at a time may write the note for a fingerprint. */
  claimNote(dealId: string, fingerprint: string): Promise<boolean>;
  releaseNote(dealId: string, fingerprint: string): Promise<void>;

  /** Applies that were not undone, newest first. */
  listApplied(projectId: string): Promise<AppliedRow[]>;
  /** False when the deal is already applied, or another apply or undo in the project is unfinished. */
  insertApplied(row: Pick<AppliedRow, 'id' | 'projectId' | 'dealId' | 'issueKey' | 'appliedBy' | 'appliedAt' | 'plan'>): Promise<boolean>;
  finishApplied(id: string, registerVersion: number): Promise<boolean>;
  /** False when another apply or undo in the project is unfinished. */
  startUndo(projectId: string, id: string): Promise<boolean>;
  finishUndo(id: string, by: string): Promise<boolean>;
  /** Sets the match to exactly this. Null takes it away. */
  setMatch(projectId: string, promiseId: string, match: PromiseMatch | null): Promise<void>;

  insertJob(job: { projectId: string; contractId: string; requestedBy: string; charCount: number }): Promise<string>;
  getJob(id: string): Promise<JobRow | null>;
  /** False when another delivery of the same event already took the job. */
  moveJob(id: string, from: ReadingStatus, to: ReadingStatus, reference?: string | null): Promise<boolean>;
  insertDrafts(jobId: string, drafts: { promise: PromiseTerms; sourceQuote: string }[]): Promise<void>;
  listDrafts(jobId: string): Promise<DraftRow[]>;
  getDraft(id: string): Promise<DraftRow | null>;
  moveDraft(id: string, from: DraftRow['status'], to: DraftRow['status']): Promise<boolean>;

  addEvent(event: EventRow): Promise<void>;
}

export type BookContract = ContractTerms & { promises: PromiseTerms[] };
export type BookCustomer = CustomerDetails & { contracts: BookContract[] };

export function findContract(customers: Customer[], contractId: string): { customer: Customer; contract: Contract } | null {
  for (const customer of customers) {
    const contract = customer.contracts.find((c) => c.id === contractId);
    if (contract) return { customer, contract };
  }
  return null;
}
