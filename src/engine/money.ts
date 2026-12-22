import type { Rounding } from './types';

/** An exact amount. The denominator is always positive. */
export interface Fraction {
  n: bigint;
  d: bigint;
}

export function fraction(n: bigint, d: bigint = 1n): Fraction {
  if (d === 0n) throw new RangeError('A fraction needs a denominator other than zero.');
  return d < 0n ? { n: -n, d: -d } : { n, d };
}

export const add = (a: Fraction, b: Fraction): Fraction => fraction(a.n * b.d + b.n * a.d, a.d * b.d);
export const subtract = (a: Fraction, b: Fraction): Fraction => fraction(a.n * b.d - b.n * a.d, a.d * b.d);
export const multiply = (a: Fraction, b: Fraction): Fraction => fraction(a.n * b.n, a.d * b.d);

export function compare(a: Fraction, b: Fraction): -1 | 0 | 1 {
  const left = a.n * b.d;
  const right = b.n * a.d;
  return left < right ? -1 : left > right ? 1 : 0;
}

function floorDivide(n: bigint, d: bigint): bigint {
  const quotient = n / d;
  return n % d !== 0n && n < 0n ? quotient - 1n : quotient;
}

export const floor = (value: Fraction): bigint => floorDivide(value.n, value.d);
export const ceiling = (value: Fraction): bigint => -floorDivide(-value.n, value.d);

/** The only place an exact amount becomes whole cents. */
export function roundToCents(value: Fraction, rounding: Rounding): bigint {
  const whole = floor(value);
  if (rounding === 'down') return whole;
  const doubledRest = 2n * (value.n - whole * value.d);
  if (doubledRest > value.d) return whole + 1n;
  if (doubledRest < value.d) return whole;
  return rounding === 'half_up' || whole % 2n !== 0n ? whole + 1n : whole;
}

const SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£' };

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatMoney(cents: bigint, currency = 'USD'): string {
  const sign = cents < 0n ? '-' : '';
  const absolute = cents < 0n ? -cents : cents;
  const amount = `${groupThousands((absolute / 100n).toString())}.${(absolute % 100n).toString().padStart(2, '0')}`;
  const symbol = SYMBOLS[currency];
  return symbol ? `${sign}${symbol}${amount}` : `${sign}${currency} ${amount}`;
}

/** 3000n basis points is "30%", 1250n is "12.5%". */
export function formatPercent(basisPoints: bigint): string {
  const whole = basisPoints / 100n;
  const rest = (basisPoints % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return rest ? `${whole}.${rest}%` : `${whole}%`;
}

/** 1080000n parts per million is "1.080000". */
export function formatRate(ratePpm: bigint): string {
  return `${ratePpm / 1_000_000n}.${(ratePpm % 1_000_000n).toString().padStart(6, '0')}`;
}

function parseScaled(text: string, decimals: number): bigint | null {
  const typed = text.replace(/[\s$€£%]/g, '');
  // A comma only groups thousands, so "600,50" is refused instead of being read as 60050.
  if (typed.includes(',') && !/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(typed)) return null;
  const cleaned = typed.replace(/,/g, '');
  const match = /^(\d{1,12})(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return null;
  const places = match[2] ?? '';
  if (places.length > decimals) return null;
  return BigInt(match[1]! + places.padEnd(decimals, '0'));
}

/** These three read what a person typed. Null means it is not a valid number. */
export const parseMoney = (text: string): bigint | null => parseScaled(text, 2);
export const parsePercent = (text: string): bigint | null => parseScaled(text, 2);
/** A rate has no thousands to group, so "1,080" is not read as one thousand and eighty. */
export const parseRate = (text: string): bigint | null => (text.includes(',') ? null : parseScaled(text, 6));
