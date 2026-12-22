/**
 * A second, deliberately plain way to reach the same answers. It shares only types with the
 * engine: contracts are added up month by month, months are counted one at a time, rounding
 * is a remainder check, and the lowest safe price is found by trying every cent.
 */
import type { Contract, Customer, CustomerPromise, Deal, EvaluationInput, StopRule } from '../../src/engine';

/** Prices are whole numbers of 1 / (12 * 24 * 36 * 48 * 10^4 * 10^6) cents here. */
const UNIT = 12n * 24n * 36n * 48n * 10_000n * 1_000_000n;

function dealPrice(deal: Deal): bigint {
  let paid = 0n;
  for (let month = 1; month <= deal.termMonths; month += 1) if (month > deal.freeMonths) paid += deal.listPriceCents;
  return (paid * (10_000n - deal.discountBp) * deal.ratePpm * (UNIT / 10_000n / 1_000_000n)) / BigInt(deal.termMonths);
}

function contractPrice(contract: Contract): bigint {
  const monthly = contract.periods.flatMap((period) => Array<bigint>(period.months).fill(period.priceCents));
  const paid = monthly.slice(contract.freeMonths).reduce((sum, price) => sum + price, 0n);
  return (paid * contract.ratePpm * (UNIT / 1_000_000n)) / BigInt(contract.termMonths);
}

/** Counts the monthly anniversaries that have passed. */
export function monthsPassed(from: string, to: string): number {
  const [year, month, day] = from.split('-').map(Number) as [number, number, number];
  let count = 0;
  for (;;) {
    const lastDay = new Date(Date.UTC(year, month + count + 1, 0)).getUTCDate();
    const next = new Date(Date.UTC(year, month + count, Math.min(day, lastDay))).toISOString().slice(0, 10);
    if (next > to) return count;
    count += 1;
  }
}

function round(numerator: bigint, denominator: bigint, mode: CustomerPromise['rounding']): bigint {
  const whole = numerator / denominator;
  const twice = (numerator % denominator) * 2n;
  if (mode === 'down' || twice < denominator) return whole;
  if (twice > denominator || mode === 'half_up') return whole + 1n;
  return whole % 2n === 0n ? whole : whole + 1n;
}

function outOfScope(input: EvaluationInput, customer: Customer, contract: Contract, p: CustomerPromise): StopRule | null {
  const { deal } = input;
  const passed = monthsPassed(contract.signedOn, input.today);
  const checks: [StopRule, boolean][] = [
    ['own_deal', customer.name.toUpperCase().trim() === deal.customerName.toUpperCase().trim()],
    ['segment', !p.scope.segments.some((s) => s === deal.segment)],
    ['region', !p.scope.regions.some((r) => r === deal.region)],
    ['product', !p.scope.products.some((x) => x === deal.product)],
    ['seats', deal.seats < (p.scope.minSeats ?? 0) || deal.seats > (p.scope.maxSeats ?? Infinity)],
    ['term', (p.scope.termType === '12-month' && deal.termMonths > 12) || (p.scope.termType === 'multi-year' && deal.termMonths === 12)],
    ['inactive', p.activeOnly && customer.status !== 'active'],
    ['window', passed >= contract.termMonths || (p.windowMonths > 0 && passed >= p.windowMonths)],
  ];
  return checks.find(([, stops]) => stops)?.[0] ?? null;
}

const fires = (price: bigint, protectedPrice: bigint, p: CustomerPromise): boolean =>
  price * 10_000n < protectedPrice * (10_000n - p.toleranceBp);

export interface OracleResult {
  totalCents: bigint;
  owed: Record<string, bigint>;
  obligations: string[];
  stops: Record<string, StopRule>;
  lowestSafeCents: bigint | null;
}

export function oracle(input: EvaluationInput): OracleResult {
  const { deal } = input;
  const price = dealPrice(deal);
  const result: OracleResult = { totalCents: 0n, owed: {}, obligations: [], stops: {}, lowestSafeCents: null };
  const covering: { protectedPrice: bigint; promise: CustomerPromise }[] = [];

  for (const customer of input.customers) {
    let stacked = 0n;
    let largestAlone = 0n;
    for (const contract of customer.contracts) {
      const protectedPrice = contractPrice(contract);
      for (const promise of contract.promises) {
        const stop = outOfScope(input, customer, contract, promise);
        if (stop) {
          result.stops[promise.id] = stop;
          continue;
        }
        if (promise.kind === 'terms_match') {
          const better = promise.termKey === 'free_months' ? deal.freeMonths > contract.freeMonths : deal.paymentDays > contract.paymentDays;
          if (better) result.obligations.push(promise.id);
          else result.stops[promise.id] = 'not_better';
          continue;
        }
        covering.push({ protectedPrice, promise });
        if (!fires(price, protectedPrice, promise)) {
          result.stops[promise.id] = price >= protectedPrice ? 'already_lower' : 'tolerance';
          continue;
        }
        const months = promise.remedy === 'rebate' ? promise.rebateMonths : contract.termMonths - monthsPassed(contract.signedOn, input.today);
        const numerator = (protectedPrice - price) * BigInt(contract.seats * months);
        const denominator = UNIT * 12n;
        const overCap = promise.capCents !== null && numerator > promise.capCents * denominator;
        const amount = overCap ? promise.capCents! : round(numerator, denominator, promise.rounding);
        if (amount === 0n) result.stops[promise.id] = 'rounds_to_zero';
        else if (promise.stacks) stacked += amount;
        else if (amount > largestAlone) largestAlone = amount;
      }
    }
    const owed = stacked > largestAlone ? stacked : largestAlone;
    if (owed > 0n) result.owed[customer.id] = owed;
    result.totalCents += owed;
  }

  if (covering.length > 0) {
    let cents = 0n;
    while (covering.some(({ protectedPrice, promise }) => fires(cents * UNIT, protectedPrice, promise))) cents += 1n;
    result.lowestSafeCents = cents;
  }
  return result;
}
