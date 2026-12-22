import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PRODUCTS,
  REGIONS,
  SEGMENTS,
  STATUSES,
  TERM_TYPES,
  addMonths,
  evaluate,
  monthsBetween,
  type Contract,
  type Customer,
  type CustomerPromise,
  type EvaluationInput,
} from '../../src/engine';
import { goldenCases } from '../golden/golden';
import { monthsPassed, oracle } from './oracle';

// Half of all scopes cover everything, so plenty of promises reach the price rules.
const choice = <T>(all: readonly T[]): fc.Arbitrary<T[]> =>
  fc.oneof(fc.constant<T[]>([...all]), fc.subarray([...all], { minLength: 1 }).map((some) => [...some]));
const rate = fc.oneof(fc.constant(1_000_000n), fc.bigInt(500_000n, 1_500_000n));
const seatLimit = fc.option(fc.integer({ min: 1, max: 12 }), { nil: null, freq: 3 });
const date = fc
  .date({ min: new Date('2022-01-01T00:00:00Z'), max: new Date('2026-12-31T00:00:00Z'), noInvalidDate: true })
  .map((value) => value.toISOString().slice(0, 10));

const promise: fc.Arbitrary<CustomerPromise> = fc.record({
  id: fc.constant(''),
  version: fc.constant(1),
  source: fc.constant('manual' as const),
  sourceQuote: fc.constant(null),
  kind: fc.constantFrom('best_price' as const, 'best_price' as const, 'best_price' as const, 'terms_match' as const),
  scope: fc.record({
    segments: choice(SEGMENTS),
    regions: choice(REGIONS),
    products: choice(PRODUCTS),
    minSeats: seatLimit,
    maxSeats: seatLimit,
    termType: fc.constantFrom('any' as const, ...TERM_TYPES),
  }),
  activeOnly: fc.boolean(),
  windowMonths: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 60 })),
  toleranceBp: fc.oneof(fc.constant(0n), fc.bigInt(0n, 3_000n)),
  remedy: fc.constantFrom('forward' as const, 'rebate' as const),
  rebateMonths: fc.integer({ min: 1, max: 24 }),
  capCents: fc.option(fc.bigInt(1n, 5_000n), { nil: null }),
  rounding: fc.constantFrom('half_up' as const, 'half_even' as const, 'down' as const),
  stacks: fc.boolean(),
  termKey: fc.constantFrom('free_months' as const, 'payment_days' as const),
});

const contract: fc.Arbitrary<Contract> = fc
  .record({
    id: fc.constant(''),
    version: fc.constant(1),
    product: fc.constantFrom(...PRODUCTS),
    seats: fc.integer({ min: 1, max: 12 }),
    signedOn: date,
    freeMonths: fc.integer({ min: 0, max: 6 }),
    paymentDays: fc.integer({ min: 0, max: 60 }),
    currency: fc.constant('USD'),
    ratePpm: rate,
    // Terms that divide the oracle's price unit exactly.
    periods: fc.constantFrom([12], [24], [36], [48], [6, 6], [12, 12], [12, 12, 12], [6, 18]).chain((months) =>
      fc.tuple(...months.map((m) => fc.record({ months: fc.constant(m), priceCents: fc.bigInt(0n, 800n) }))),
    ),
    promises: fc.array(promise, { minLength: 1, maxLength: 3 }),
  })
  .map((c) => ({ ...c, termMonths: c.periods.reduce((sum, p) => sum + p.months, 0) }));

const customer: fc.Arbitrary<Customer> = fc.record({
  id: fc.constant(''),
  version: fc.constant(1),
  name: fc.constant(''),
  segment: fc.constantFrom(...SEGMENTS),
  region: fc.constantFrom(...REGIONS),
  status: fc.constantFrom('active' as const, ...STATUSES),
  ownerName: fc.constant('Owner'),
  currency: fc.constant('USD'),
  isDemo: fc.constant(false),
  contracts: fc.array(contract, { minLength: 1, maxLength: 2 }),
});

const book: fc.Arbitrary<EvaluationInput> = fc
  .record({
    deal: fc.record({
      customerName: fc.constantFrom('New customer', 'New customer', 'New customer', 'Customer 0'),
      segment: fc.constantFrom(...SEGMENTS),
      region: fc.constantFrom(...REGIONS),
      product: fc.constantFrom(...PRODUCTS),
      listPriceCents: fc.bigInt(1n, 800n),
      discountBp: fc.bigInt(0n, 10_000n),
      seats: fc.integer({ min: 1, max: 12 }),
      termMonths: fc.constantFrom(12, 24, 36, 48),
      freeMonths: fc.integer({ min: 0, max: 6 }),
      paymentDays: fc.integer({ min: 0, max: 60 }),
      currency: fc.constant('USD'),
      ratePpm: rate,
    }),
    customers: fc.array(customer, { minLength: 1, maxLength: 4 }),
    baseCurrency: fc.constant('USD'),
    today: fc.constant('2026-12-31'),
  })
  .map((input) => ({
    ...input,
    customers: input.customers.map((c, i) => ({
      ...c,
      id: `c${i}`,
      name: `Customer ${i}`,
      contracts: c.contracts.map((k, j) => ({
        ...k,
        id: `c${i}k${j}`,
        promises: k.promises.map((p, n) => ({ ...p, id: `c${i}k${j}p${n}` })),
      })),
    })),
  }));

const seen: Record<string, number> = {};
const count = (key: string): void => void (seen[key] = (seen[key] ?? 0) + 1);

function compareWithOracle(input: EvaluationInput): void {
  const result = evaluate(input);
  const plain = oracle(input);
  expect(result.totalCents).toBe(plain.totalCents);
  expect(Object.fromEntries(result.lines.map((line) => [line.customerId, line.amountCents]))).toEqual(plain.owed);
  expect(result.obligations.map((item) => item.promiseId)).toEqual(plain.obligations);
  expect(Object.fromEntries(result.nearMisses.map((miss) => [miss.promiseId, miss.rule]))).toEqual(plain.stops);
  expect(result.lowestSafePrice?.priceCents ?? null).toBe(plain.lowestSafeCents);

  Object.values(plain.stops).forEach(count);
  if (result.obligations.length > 0) count('obligation');
  for (const line of result.lines) {
    if (line.promises.filter((p) => p.counted).length > 1) count('stacked');
    if (line.promises.some((p) => !p.counted)) count('largest wins');
    if (line.steps.some((step) => step.numbers.startsWith('Capped'))) count('capped');
  }
}

describe('the engine against a plain second implementation', () => {
  it('agrees on every random book', () => {
    fc.assert(fc.property(book, compareWithOracle), { numRuns: 8_000 });
    // The run is only worth something if it reached every rule. Rounding to zero is too rare here and has its own unit test.
    const rules = ['own_deal', 'segment', 'region', 'product', 'seats', 'term', 'inactive', 'window', 'already_lower', 'tolerance', 'not_better'];
    for (const key of [...rules, 'obligation', 'stacked', 'largest wins', 'capped']) {
      expect(seen[key] ?? 0, key).toBeGreaterThanOrEqual(20);
    }
  }, 60_000);

  it.each(goldenCases)('agrees on the golden case $name', ({ input }) => compareWithOracle(input));

  it('fires something one cent below the lowest safe price, and nothing at it', () => {
    fc.assert(
      fc.property(book, (input) => {
        const safe = evaluate(input).lowestSafePrice;
        if (!safe || safe.priceCents < 1n) return;
        // With no discount, free months or conversion the list price is the effective price.
        const at = (listPriceCents: bigint) => {
          const deal = { ...input.deal, listPriceCents, discountBp: 0n, freeMonths: 0, ratePpm: 1_000_000n };
          return evaluate({ ...input, deal });
        };
        expect(at(safe.priceCents)).toMatchObject({ totalCents: 0n, lowestSafePrice: { met: true } });
        if (safe.priceCents > 1n) expect(at(safe.priceCents - 1n).lowestSafePrice!.met).toBe(false);
      }),
      { numRuns: 2_000 },
    );
  });

  it('counts months the same way, and undoes adding them', () => {
    fc.assert(
      fc.property(date, fc.integer({ min: 0, max: 60 }), date, (from, months, to) => {
        expect(monthsBetween(from, addMonths(from, months))).toBe(months);
        if (to >= from) expect(monthsBetween(from, to)).toBe(monthsPassed(from, to));
      }),
      { numRuns: 2_000 },
    );
  });

  it('never owes more as months pass with nothing else changed', () => {
    fc.assert(
      fc.property(book, fc.integer({ min: 1, max: 24 }), (input, months) => {
        const later = evaluate({ ...input, today: addMonths(input.today, months) });
        expect(later.totalCents <= evaluate(input).totalCents).toBe(true);
      }),
      { numRuns: 1_000 },
    );
  });
});
