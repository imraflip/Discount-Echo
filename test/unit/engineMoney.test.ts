import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addMonths,
  ceiling,
  compare,
  floor,
  formatMoney,
  formatPercent,
  formatRate,
  fraction,
  isCalendarDate,
  monthsBetween,
  parseMoney,
  parsePercent,
  parseRate,
  roundToCents,
} from '../../src/engine';

describe('money', () => {
  it('rounds an exact half by the chosen rule', () => {
    expect([1n, 3n, 5n].map((n) => roundToCents(fraction(n, 2n), 'half_up'))).toEqual([1n, 2n, 3n]);
    expect([1n, 3n, 5n].map((n) => roundToCents(fraction(n, 2n), 'half_even'))).toEqual([0n, 2n, 2n]);
    expect([1n, 3n, 5n].map((n) => roundToCents(fraction(n, 2n), 'down'))).toEqual([0n, 1n, 2n]);
  });

  it('rounds anything other than a half to the nearest cent', () => {
    for (const mode of ['half_up', 'half_even'] as const) {
      expect(roundToCents(fraction(4n, 3n), mode)).toBe(1n);
      expect(roundToCents(fraction(5n, 3n), mode)).toBe(2n);
      expect(roundToCents(fraction(7n), mode)).toBe(7n);
    }
    expect(roundToCents(fraction(5n, 3n), 'down')).toBe(1n);
  });

  it('keeps floor, ceiling and comparison exact', () => {
    expect([floor(fraction(-1n, 2n)), ceiling(fraction(-1n, 2n))]).toEqual([-1n, 0n]);
    expect([floor(fraction(6n, 3n)), ceiling(fraction(6n, 3n))]).toEqual([2n, 2n]);
    expect(ceiling(fraction(1n, 1_000_000n))).toBe(1n);
    expect(compare(fraction(1n, 3n), fraction(33_333_333n, 100_000_000n))).toBe(1);
    expect(fraction(1n, -2n)).toEqual({ n: -1n, d: 2n });
    expect(() => fraction(1n, 0n)).toThrow(RangeError);
  });

  it('prints money, percentages and rates', () => {
    expect(formatMoney(10_400_000n)).toBe('$104,000.00');
    expect(formatMoney(5n)).toBe('$0.05');
    expect(formatMoney(-123_456n)).toBe('-$1,234.56');
    expect(formatMoney(41_000n, 'EUR')).toBe('€410.00');
    expect(formatMoney(100n, 'CHF')).toBe('CHF 1.00');
    expect([3000n, 1250n, 1255n, 0n].map(formatPercent)).toEqual(['30%', '12.5%', '12.55%', '0%']);
    expect(formatRate(1_080_000n)).toBe('1.080000');
  });

  it('reads what a person types and refuses the rest', () => {
    expect(['$600.00', '1,234.5', '7', '0.05', '7.'].map(parseMoney)).toEqual([60_000n, 123_450n, 700n, 5n, 700n]);
    expect(['', 'abc', '-5', '1.234', '1e5', '.5', '1.2.3'].map(parseMoney)).toEqual(Array(7).fill(null));
    expect(parsePercent('12.5%')).toBe(1250n);
    expect(parseRate('1.08')).toBe(1_080_000n);
  });
});

describe('dates', () => {
  it('moves by whole months and falls back to the last day of a short month', () => {
    expect(addMonths('2026-12-22', -14)).toBe('2025-10-22');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
  });

  it('counts whole months, treating a missing day as the last day', () => {
    expect(monthsBetween('2025-10-22', '2026-12-22')).toBe(14);
    expect(monthsBetween('2025-10-22', '2026-12-21')).toBe(13);
    expect(monthsBetween('2026-01-31', '2026-02-27')).toBe(0);
    expect(monthsBetween('2026-01-31', '2026-02-28')).toBe(1);
    expect(monthsBetween('2026-02-28', '2026-03-31')).toBe(1);
    expect(monthsBetween('2026-05-01', '2026-04-01')).toBe(0);
  });

  it('knows a real calendar date', () => {
    expect(['2024-02-29', '2026-12-31'].every(isCalendarDate)).toBe(true);
    expect(['2026-02-29', '2026-13-01', '2026-00-10', '2026-1-1', 'today', ''].some(isCalendarDate)).toBe(false);
  });
});

describe('engine source', () => {
  const folder = join(__dirname, '../../src/engine');
  const files = readdirSync(folder).map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8') }));

  it('imports nothing from the platform or from outside the engine', () => {
    for (const { text } of files) {
      for (const [, from] of text.matchAll(/from '([^']+)'/g)) expect(from).toMatch(/^\.\/\w+$/);
      expect(text).not.toMatch(/\brequire\(|\bimport\(/);
    }
  });

  it('never holds money, a rate or a percentage in a number', () => {
    for (const { name, text } of files) {
      expect(text, name).not.toMatch(/parseFloat|parseInt|toFixed|Math\.round/);
      expect(text, name).not.toMatch(/\w+(Cents|Bp|Ppm)\??: number/);
      if (name !== 'dates.ts') expect(text, name).not.toMatch(/\bNumber\(/);
    }
  });
});
