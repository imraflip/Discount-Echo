import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { decode } from '../../src/shared/codec';
import { formatMoney, type Evaluation, type EvaluationInput } from '../../src/engine';

export interface Expected {
  effectivePrice: string;
  total: string;
  lines: [string, string][];
  obligations: [string, string][];
  nearMisses: [string, string, string][];
  lowestSafePrice: { price: string; discountBp: string | null; met: boolean } | null;
}

export interface GoldenCase {
  name: string;
  input: EvaluationInput;
  expected: Expected;
}

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

export const goldenCases: GoldenCase[] = readdirSync(__dirname, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => ({
    name,
    input: decode(read(join(__dirname, name, 'input.json'))) as EvaluationInput,
    expected: read(join(__dirname, name, 'expected.json')) as Expected,
  }));

export function goldenCase(name: string): GoldenCase {
  const found = goldenCases.find((item) => item.name === name);
  if (!found) throw new Error(`No golden case named ${name}`);
  return found;
}

/** The parts of a result that the expectations were worked out for by hand. */
export function summarize(result: Evaluation): Expected {
  const safe = result.lowestSafePrice;
  return {
    effectivePrice: formatMoney(result.effectivePriceCents),
    total: formatMoney(result.totalCents),
    lines: result.lines.map((line) => [line.customerName, formatMoney(line.amountCents)]),
    obligations: result.obligations.map((item) => [item.customerName, item.text]),
    nearMisses: result.nearMisses.map((miss) => [miss.customerName, miss.rule, miss.reason]),
    lowestSafePrice: safe && {
      price: formatMoney(safe.priceCents),
      discountBp: safe.discountBp === null ? null : safe.discountBp.toString(),
      met: safe.met,
    },
  };
}
