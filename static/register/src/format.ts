import { formatMoney, formatPercent, monthsBetween, type Contract, type Customer, type PromiseTerms, type Scope } from '../../../src/engine';

export const STATUS_LABELS = { active: 'Active', lapsed: 'Lapsed', terminated: 'Terminated' } as const;
export const REMEDY_LABELS = { forward: 'Forward price match', rebate: 'Rebate' } as const;
export const ROUNDING_LABELS = { half_up: 'Half up', half_even: 'Half even', down: 'Down' } as const;
export const TERM_TYPE_LABELS = { any: 'Any term', '12-month': '12-month deals only', 'multi-year': 'Multi-year deals only' } as const;
export const TERM_KEY_LABELS = { free_months: 'Free months', payment_days: 'Payment days' } as const;

export const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export function formatDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export const signedText = (contract: Contract, today: string): string =>
  `signed ${formatDate(contract.signedOn)}, ${count(monthsBetween(contract.signedOn, today), 'month')} ago`;

export const countPromises = (customer: Customer): number =>
  customer.contracts.reduce((sum, contract) => sum + contract.promises.length, 0);

export function priceText(contract: Contract): string {
  const price = (cents: bigint) => formatMoney(cents, contract.currency);
  const [first] = contract.periods;
  if (contract.periods.length === 1 && first) return `${price(first.priceCents)} per seat per year`;
  return `${contract.periods.map((p) => `${price(p.priceCents)} for ${count(p.months, 'month')}`).join(', then ')}, per seat per year`;
}

function scopeText(scope: Scope): string {
  const { minSeats, maxSeats } = scope;
  const all = (chosen: string[], total: number, words: string) => (chosen.length === total ? words : chosen.join(' and '));
  let seats = 'any seats';
  if (minSeats !== null && maxSeats !== null) seats = `${minSeats} to ${maxSeats} seats`;
  else if (minSeats !== null) seats = `${minSeats} or more seats`;
  else if (maxSeats !== null) seats = `up to ${maxSeats} seats`;
  return [
    all(scope.segments, 3, 'All segments'),
    all(scope.regions, 4, 'all regions'),
    all(scope.products, 2, 'all products'),
    seats,
    { any: 'any term', '12-month': '12-month deals only', 'multi-year': 'multi-year deals only' }[scope.termType],
  ].join(', ');
}

/** A promise in up to three plain lines. */
export function promiseLines(promise: PromiseTerms, baseCurrency: string): string[] {
  const lasts = promise.windowMonths === 0 ? 'whole term' : `window ${count(promise.windowMonths, 'month')}`;
  const who = promise.activeOnly ? 'Active only' : 'Any customer status';
  if (promise.kind === 'terms_match') return [scopeText(promise.scope), `${who}, ${lasts}`];
  return [
    scopeText(promise.scope),
    `${who}, ${lasts}, tolerance ${formatPercent(promise.toleranceBp)}`,
    [
      promise.remedy === 'rebate' ? `Rebate of ${count(promise.rebateMonths, 'month')}` : REMEDY_LABELS.forward,
      promise.capCents === null ? 'no cap' : `cap ${formatMoney(promise.capCents, baseCurrency)}`,
      `rounds ${ROUNDING_LABELS[promise.rounding].toLowerCase()}`,
      promise.stacks ? 'stacks' : 'does not stack',
    ].join(', '),
  ];
}

export const promiseTitle = (promise: PromiseTerms): string =>
  promise.kind === 'best_price' ? 'Best price' : `Terms match: ${promise.termKey === 'payment_days' ? 'payment days' : 'free months'}`;
