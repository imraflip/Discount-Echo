/** What the screens and the server say to each other. Always passed through encode and decode. */
import type { ContractTerms, Customer, CustomerDetails, Deal, FieldErrors, PromiseTerms } from '../engine';

export type ErrorCode =
  | 'PERMISSION_DENIED'
  | 'CONFLICT'
  | 'STALE'
  | 'BAD_INPUT'
  | 'NOT_FOUND'
  | 'READING_OFF'
  | 'LIMIT_REACHED'
  | 'SERVER_ERROR';

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; message: string; fields?: FieldErrors; reference?: string };

export interface Permissions {
  canEdit: boolean;
  canAdminister: boolean;
  canSetUpDemo: boolean;
  isFinanceApprover: boolean;
}

export type ApprovalState = 'no_deal' | 'nothing_owed' | 'needs_acknowledgement' | 'acknowledged' | 'out_of_date' | 'wrong_rate';

export interface Approval {
  state: ApprovalState;
  /** The words Jira would show when it refuses the move, or null when the move would pass. */
  refusal: string | null;
  acknowledgedBy: string | null;
  /** ISO time. */
  acknowledgedAt: string | null;
}

export interface SavedDeal extends Deal {
  version: number;
  fingerprint: string;
}

export interface OwedSummary {
  customerId: string;
  customerName: string;
  amountCents: bigint;
  /** For example "Forward price match" or "Match 2 free months". */
  reasons: string[];
}

export interface ApplyChange {
  customerName: string;
  what: 'Protected price' | 'Free months' | 'Payment days';
  before: string;
  after: string;
  /** How many of the customer's promises move together. */
  promises: number;
}

/** What applying the deal on this ticket did, or would do. */
export interface PanelApply {
  /** The last two are left behind by a failure and can be finished. */
  state: 'waiting' | 'applied' | 'applying' | 'undoing';
  baseCurrency: string;
  totalCents: bigint;
  owed: OwedSummary[];
  changes: ApplyChange[];
  addsCustomer: boolean;
  customerName: string;
  /** For example "Core, 400 seats, 12 months, $420.00". */
  contract: string;
  appliedBy: string | null;
  /** ISO time. */
  appliedAt: string | null;
  /** Why Apply to register would be refused now, or null. */
  applyRefusal: string | null;
  /** Why Undo apply would be refused now, or null. */
  undoRefusal: string | null;
}

export interface PanelData {
  deal: SavedDeal | null;
  customers: Customer[];
  baseCurrency: string;
  today: string;
  registerVersion: number;
  permissions: Permissions;
  approval: Approval;
  /** Null when there is nothing to apply or undo on this ticket. */
  apply: PanelApply | null;
}

export interface OpenDeal {
  issueKey: string;
  summary: string;
  deal: Deal;
}

export interface Person {
  accountId: string;
  name: string;
}

export interface Settings {
  approvers: Person[];
  baseCurrency: string;
  readingOn: boolean;
  version: number;
}

/** One approved deal as the Discount Echo tab shows it. */
export interface RegisterApply {
  issueId: string;
  issueKey: string;
  summary: string;
  fingerprint: string;
  apply: PanelApply;
}

export interface RegisterData {
  /** Waiting first, then applied ones, newest first. */
  applies: RegisterApply[];
  customers: Customer[];
  baseCurrency: string;
  today: string;
  registerVersion: number;
  permissions: Permissions;
  openDeals: OpenDeal[];
  settings: Settings;
}

export type ReadingStatus = 'queued' | 'reading' | 'done' | 'nothing_found' | 'failed' | 'limit_reached';

export interface Draft {
  id: string;
  status: 'suggested' | 'confirmed' | 'discarded';
  promise: PromiseTerms;
  sourceQuote: string;
}

export interface Reading {
  jobId: string;
  status: ReadingStatus;
  drafts: Draft[];
  reference: string | null;
}

/** Function name, then what it takes and gives back. */
export interface PanelApi {
  getPanel: { in: Record<string, never>; out: PanelData };
  saveDeal: { in: { deal: Deal; expectedVersion: number; registerVersion: number }; out: PanelData };
  acknowledge: { in: { fingerprint: string }; out: PanelData };
  applyDeal: { in: { fingerprint: string }; out: PanelData };
  undoApply: { in: Record<string, never>; out: PanelData };
  setUpDemoBook: { in: { addMeAsApprover: boolean }; out: { issueKey: string } };
}

/** id and version are null for something new. */
export interface Target {
  id: string | null;
  version: number | null;
}

export interface RegisterApi {
  getRegister: { in: Record<string, never>; out: RegisterData };
  applyRegisterDeal: { in: { issueId: string; fingerprint: string }; out: RegisterData };
  undoRegisterApply: { in: { issueId: string }; out: RegisterData };
  setUpDemoBook: { in: { addMeAsApprover: boolean }; out: { issueKey: string } };
  saveCustomer: { in: Target & { customer: CustomerDetails }; out: RegisterData & { savedId: string } };
  removeCustomer: { in: { id: string; version: number }; out: RegisterData };
  saveContract: { in: Target & { customerId: string; contract: ContractTerms }; out: RegisterData & { savedId: string } };
  removeContract: { in: { id: string; version: number }; out: RegisterData };
  savePromise: { in: Target & { contractId: string; promise: PromiseTerms }; out: RegisterData & { savedId: string } };
  removePromise: { in: { id: string; version: number }; out: RegisterData };
  searchPeople: { in: { query: string }; out: Person[] };
  addApprover: { in: { accountId: string }; out: RegisterData };
  removeApprover: { in: { accountId: string }; out: RegisterData };
  saveSettings: { in: { baseCurrency: string; readingOn: boolean; version: number }; out: RegisterData };
  startReading: { in: { contractId: string; text: string }; out: { jobId: string } };
  getReading: { in: { jobId: string }; out: Reading };
  confirmDraft: { in: { draftId: string; promise: PromiseTerms }; out: RegisterData };
  discardDraft: { in: { draftId: string }; out: Reading };
}

export const MAX_CONTRACT_CHARACTERS = 60_000;
export const MAX_CONTRACT_BYTES = 90_000;
