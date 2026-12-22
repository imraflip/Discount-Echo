/**
 * Money is always bigint cents, currency rates are bigint parts per million and
 * percentages are bigint basis points. Counts (seats, months, days) are plain integers.
 */
export const SEGMENTS = ['SMB', 'Mid-market', 'Enterprise'] as const;
export const REGIONS = ['NA', 'EMEA', 'APAC', 'LATAM'] as const;
export const PRODUCTS = ['Core', 'Insights'] as const;
export const STATUSES = ['active', 'lapsed', 'terminated'] as const;
export const TERM_TYPES = ['any', '12-month', 'multi-year'] as const;
export const DEAL_TERMS = [12, 24, 36, 48] as const;

export type Segment = (typeof SEGMENTS)[number];
export type Region = (typeof REGIONS)[number];
export type Product = (typeof PRODUCTS)[number];
export type CustomerStatus = (typeof STATUSES)[number];
export type TermType = (typeof TERM_TYPES)[number];
export type PromiseKind = 'best_price' | 'terms_match';
export type Remedy = 'forward' | 'rebate';
export type Rounding = 'half_up' | 'half_even' | 'down';
export type TermKey = 'free_months' | 'payment_days';

export interface Deal {
  customerName: string;
  segment: Segment;
  region: Region;
  product: Product;
  listPriceCents: bigint;
  discountBp: bigint;
  seats: number;
  termMonths: number;
  freeMonths: number;
  paymentDays: number;
  currency: string;
  ratePpm: bigint;
}

export interface Scope {
  segments: Segment[];
  regions: Region[];
  products: Product[];
  minSeats: number | null;
  maxSeats: number | null;
  termType: TermType;
}

export interface PromiseTerms {
  kind: PromiseKind;
  scope: Scope;
  activeOnly: boolean;
  /** 0 means the promise lasts for the whole contract term. */
  windowMonths: number;
  toleranceBp: bigint;
  remedy: Remedy;
  rebateMonths: number;
  capCents: bigint | null;
  rounding: Rounding;
  stacks: boolean;
  /** Only for a terms match. */
  termKey: TermKey | null;
}

/** What an applied deal already brought this promise down to. One of the two values is set. */
export interface PromiseMatch {
  appliedId: string;
  issueKey: string;
  /** Calendar date, YYYY-MM-DD. */
  on: string;
  /** Base currency, rounded down to the cent so the same terms never owe twice. */
  priceCents: bigint | null;
  termValue: number | null;
}

export interface CustomerPromise extends PromiseTerms {
  id: string;
  version: number;
  source: 'manual' | 'reading';
  sourceQuote: string | null;
  matched?: PromiseMatch;
}

export interface PricePeriod {
  months: number;
  priceCents: bigint;
}

export interface ContractTerms {
  product: Product;
  seats: number;
  termMonths: number;
  /** Calendar date, YYYY-MM-DD. */
  signedOn: string;
  freeMonths: number;
  paymentDays: number;
  currency: string;
  ratePpm: bigint;
  periods: PricePeriod[];
}

export interface Contract extends ContractTerms {
  id: string;
  version: number;
  promises: CustomerPromise[];
}

export interface CustomerDetails {
  name: string;
  segment: Segment;
  region: Region;
  status: CustomerStatus;
  ownerName: string;
  currency: string;
}

export interface Customer extends CustomerDetails {
  id: string;
  version: number;
  isDemo: boolean;
  contracts: Contract[];
}

/** One line of the money drawer: what happened in words, then the numbers. */
export interface Step {
  words: string;
  numbers: string;
}

export interface FiredPromise {
  promiseId: string;
  remedy: Remedy;
  amountCents: bigint;
  /** False when a larger promise for the same customer won. */
  counted: boolean;
}

export interface OwedLine {
  customerId: string;
  customerName: string;
  ownerName: string;
  amountCents: bigint;
  promises: FiredPromise[];
  steps: Step[];
}

export interface Obligation {
  customerId: string;
  customerName: string;
  ownerName: string;
  promiseId: string;
  termKey: TermKey;
  /** For example "Match 2 free months". */
  text: string;
  steps: Step[];
}

export type StopRule =
  | 'own_deal'
  | 'segment'
  | 'region'
  | 'product'
  | 'seats'
  | 'term'
  | 'inactive'
  | 'window'
  | 'already_lower'
  | 'tolerance'
  | 'not_better'
  | 'rounds_to_zero';

export interface NearMiss {
  customerId: string;
  customerName: string;
  promiseId: string;
  rule: StopRule;
  reason: string;
}

export interface LowestSafePrice {
  /** Lowest effective annual price per seat, base currency, at which nothing fires. */
  priceCents: bigint;
  /** Discount that reaches it, or null when even the list price is below it. */
  discountBp: bigint | null;
  /** True when the deal is already at or above it. */
  met: boolean;
}

export interface Evaluation {
  /** The deal's effective annual price per seat in the base currency, rounded for display. */
  effectivePriceCents: bigint;
  totalCents: bigint;
  /** Largest first. */
  lines: OwedLine[];
  obligations: Obligation[];
  nearMisses: NearMiss[];
  /** Null when no best-price promise covers this deal. */
  lowestSafePrice: LowestSafePrice | null;
}

export interface EvaluationInput {
  deal: Deal;
  customers: Customer[];
  baseCurrency: string;
  /** UTC calendar date, YYYY-MM-DD, always supplied by the server. */
  today: string;
}
