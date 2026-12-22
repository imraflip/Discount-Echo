import { describe, expect, it } from 'vitest';
import {
  combinePromises,
  compare,
  dealEffectivePrice,
  evaluate,
  fraction,
  validateContract,
  validateCustomer,
  validateDeal,
  validatePromise,
  type Customer,
  type CustomerPromise,
  type Deal,
  type EvaluationInput,
} from '../../src/engine';
import { goldenCase } from '../golden/golden';

const demo = goldenCase('demo-deal').input;

function brightwater(change: Partial<CustomerPromise>, customer: Partial<Customer> = {}, deal: Partial<Deal> = {}): EvaluationInput {
  const base = demo.customers[0]!;
  const contract = base.contracts[0]!;
  const promise = { ...contract.promises[0]!, ...change };
  return {
    ...demo,
    deal: { ...demo.deal, ...deal },
    customers: [{ ...base, ...customer, contracts: [{ ...contract, promises: [promise] }] }],
  };
}

const ruleOf = (input: EvaluationInput) => evaluate(input).nearMisses[0]?.rule ?? null;

describe('the first rule that stops a promise is the reason', () => {
  const wide = demo.customers[0]!.contracts[0]!.promises[0]!.scope;
  // Every rule fails at first. Each row then repairs the one before it.
  const scope = { ...wide, segments: ['SMB' as const], regions: ['APAC' as const], products: ['Insights' as const], minSeats: 1000, termType: 'multi-year' as const };
  const lapsed = { status: 'lapsed' as const };
  const cheap = { discountBp: 0n };

  it('checks own deal, segment, region, product, seats, term, status, window, price, tolerance in that order', () => {
    const all = { scope, windowMonths: 1, toleranceBp: 9_000n };
    expect(ruleOf(brightwater(all, { ...lapsed, name: 'Halden Freight' }, cheap))).toBe('own_deal');
    expect(ruleOf(brightwater(all, lapsed, cheap))).toBe('segment');
    const regions = { ...scope, segments: wide.segments };
    expect(ruleOf(brightwater({ ...all, scope: regions }, lapsed, cheap))).toBe('region');
    const products = { ...regions, regions: wide.regions };
    expect(ruleOf(brightwater({ ...all, scope: products }, lapsed, cheap))).toBe('product');
    const seats = { ...products, products: wide.products };
    expect(ruleOf(brightwater({ ...all, scope: seats }, lapsed, cheap))).toBe('seats');
    const term = { ...seats, minSeats: null };
    expect(ruleOf(brightwater({ ...all, scope: term }, lapsed, cheap))).toBe('term');
    expect(ruleOf(brightwater({ ...all, scope: wide }, lapsed, cheap))).toBe('inactive');
    expect(ruleOf(brightwater({ ...all, scope: wide }, {}, cheap))).toBe('window');
    expect(ruleOf(brightwater({ toleranceBp: 9_000n }, {}, cheap))).toBe('already_lower');
    expect(ruleOf(brightwater({ toleranceBp: 9_000n }))).toBe('tolerance');
    expect(ruleOf(brightwater({}))).toBeNull();
  });

  it('includes both ends of a seat band', () => {
    const band = (minSeats: number, maxSeats: number) => ruleOf(brightwater({ scope: { ...wide, minSeats, maxSeats } }));
    expect([band(400, 400), band(401, 500), band(1, 399)]).toEqual([null, 'seats', 'seats']);
  });

  it('fires below the tolerance line but not on it', () => {
    // 480.00 less 12.5% is exactly 420.00.
    expect(ruleOf(brightwater({ toleranceBp: 1_250n }))).toBe('tolerance');
    expect(ruleOf(brightwater({ toleranceBp: 1_249n }))).toBeNull();
  });

  it('drops an amount that rounds to nothing', () => {
    // 5 cents x 1 seat x 1 month / 12 is under half a cent.
    const input = brightwater({ remedy: 'rebate', rebateMonths: 1 }, {}, { listPriceCents: 47_995n, discountBp: 0n });
    input.customers[0]!.contracts[0]!.seats = 1;
    const result = evaluate(input);
    expect([result.lines, result.totalCents, result.nearMisses[0]!.rule]).toEqual([[], 0n, 'rounds_to_zero']);
  });

  it('ends with the contract even when the window is longer', () => {
    const late = { ...brightwater({ windowMonths: 60 }), today: '2028-10-22' };
    expect(evaluate(late).nearMisses[0]).toMatchObject({ rule: 'window', reason: 'Window ended this month' });
  });

  it('keeps a lapsed customer protected when the promise is not for active customers only', () => {
    expect(ruleOf(brightwater({ activeOnly: false }, { status: 'terminated' }))).toBeNull();
  });
});

describe('combining promises', () => {
  const p = (amountCents: bigint, stacks: boolean) => ({ amountCents, stacks });
  it('adds stacking promises and then takes the largest', () => {
    expect(combinePromises([p(10n, true), p(16n, true), p(40n, false)])).toEqual({ amountCents: 40n, counted: [false, false, true] });
    expect(combinePromises([p(10n, true), p(16n, true), p(20n, false)])).toEqual({ amountCents: 26n, counted: [true, true, false] });
    expect(combinePromises([p(10n, false), p(16n, false)])).toEqual({ amountCents: 16n, counted: [false, true] });
  });
});

describe('lowest safe price', () => {
  it('rounds the discount down, so the price it gives is never below the safe one', () => {
    for (const listPriceCents of [60_000n, 59_999n, 71_111n, 48_001n]) {
      for (const freeMonths of [0, 1]) {
        const deal = { ...demo.deal, listPriceCents, freeMonths };
        const safe = evaluate({ ...demo, deal }).lowestSafePrice!;
        if (safe.discountBp === null) continue;
        expect(compare(dealEffectivePrice(deal, safe.discountBp), fraction(safe.priceCents))).toBeGreaterThanOrEqual(0);
        expect(compare(dealEffectivePrice(deal, safe.discountBp + 1n), fraction(safe.priceCents))).toBe(-1);
        expect(evaluate({ ...demo, deal: { ...deal, discountBp: safe.discountBp } }).totalCents).toBe(0n);
      }
    }
  });
});

describe('validation', () => {
  const contract = demo.customers[0]!.contracts[0]!;
  const promise = contract.promises[0]!;

  it('accepts the whole demo book', () => {
    expect(validateDeal(demo.deal)).toEqual({});
    for (const customer of demo.customers) {
      expect(validateCustomer(customer)).toEqual({});
      for (const item of customer.contracts) {
        expect(validateContract(item, demo.today)).toEqual({});
        for (const p of item.promises) expect(validatePromise(p)).toEqual({});
      }
    }
  });

  it.each([
    ['customerName', { customerName: '  ' }],
    ['listPriceCents', { listPriceCents: 0n }],
    ['listPriceCents', { listPriceCents: 60000 as unknown as bigint }],
    ['discountBp', { discountBp: 10_001n }],
    ['seats', { seats: 0 }],
    ['seats', { seats: 1.5 }],
    ['termMonths', { termMonths: 18 }],
    ['freeMonths', { freeMonths: 12 }],
    ['paymentDays', { paymentDays: -1 }],
    ['currency', { currency: 'usd' }],
    ['ratePpm', { ratePpm: 0n }],
  ])('names the bad deal field %s', (field, change) => {
    expect(Object.keys(validateDeal({ ...demo.deal, ...(change as Partial<Deal>) }))).toEqual([field]);
  });

  it('checks a contract', () => {
    const errors = (change: object) => Object.keys(validateContract({ ...contract, ...change }, demo.today));
    expect(errors({ periods: [{ months: 35, priceCents: 1n }] })).toEqual(['periods']);
    expect(errors({ periods: [] })).toEqual(['periods']);
    expect(errors({ signedOn: '2026-12-23' })).toEqual(['signedOn']);
    expect(errors({ signedOn: '2026-02-30' })).toEqual(['signedOn']);
  });

  it('checks a promise', () => {
    const errors = (change: object) => Object.keys(validatePromise({ ...promise, ...change }));
    expect(errors({ scope: { ...promise.scope, segments: [] } })).toEqual(['segments']);
    expect(errors({ scope: { ...promise.scope, minSeats: 10, maxSeats: 5 } })).toEqual(['maxSeats']);
    expect(errors({ toleranceBp: 14_000n })).toEqual(['toleranceBp']);
    expect(errors({ remedy: 'rebate', rebateMonths: 0 })).toEqual(['rebateMonths']);
    expect(errors({ capCents: 0n })).toEqual(['capCents']);
    expect(errors({ kind: 'terms_match', termKey: null })).toEqual(['termKey']);
  });
});
