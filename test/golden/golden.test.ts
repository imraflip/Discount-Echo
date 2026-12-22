import { describe, expect, it } from 'vitest';
import { evaluate, fraction, parseMoney, roundToCents, type CustomerPromise, type Step } from '../../src/engine';
import { decode, encode } from '../../src/shared/codec';
import { goldenCases, summarize } from './golden';

const FORMULA = /^\((\S+) - (\S+)\) x (\d+) x (\d+) \/ 12 = /;

/** Works an amount out again from nothing but the numbers printed in the drawer. */
function recompute(step: Step, promise: CustomerPromise): bigint {
  const [, high, low, seats, months] = FORMULA.exec(step.numbers)!;
  const exact = fraction((parseMoney(high!)! - parseMoney(low!)!) * BigInt(seats!) * BigInt(months!), 12n);
  const cap = promise.capCents;
  return cap !== null && exact.n > cap * exact.d ? cap : roundToCents(exact, promise.rounding);
}

describe.each(goldenCases)('golden case $name', ({ input, expected }) => {
  const result = evaluate(input);

  it('gives the amounts and reasons worked out by hand', () => {
    expect(summarize(result)).toEqual(expected);
  });

  it('gives the same answer after a trip over the wire', () => {
    const received = decode(JSON.parse(JSON.stringify(encode(input)))) as typeof input;
    expect(evaluate(received)).toEqual(result);
  });

  it('prints drawer steps that add up to each amount', () => {
    const promises = new Map(input.customers.flatMap((c) => c.contracts.flatMap((k) => k.promises)).map((p) => [p.id, p]));
    for (const line of result.lines) {
      const formulas = line.steps.filter((step) => FORMULA.test(step.numbers));
      expect(formulas).toHaveLength(line.promises.length);
      const amounts = line.promises.map((fired, i) => recompute(formulas[i]!, promises.get(fired.promiseId)!));
      expect(amounts).toEqual(line.promises.map((fired) => fired.amountCents));
      const counted = line.promises.reduce((sum, fired, i) => (fired.counted ? sum + amounts[i]! : sum), 0n);
      expect(counted).toBe(line.amountCents);
      expect(parseMoney(line.steps.at(-1)!.numbers)).toBe(line.amountCents);
    }
  });
});
