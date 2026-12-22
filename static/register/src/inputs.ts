import { formatMoney, formatPercent, formatRate, parseMoney, parsePercent, parseRate } from '../../../src/engine';

/** Text that is not a valid number becomes one of these, which the shared validation refuses. */
const BAD_NUMBER = Number.NaN;
const BAD_BIG = -1n;

export const readWhole = (text: string): number => (/^\d{1,9}$/.test(text.trim()) ? Number(text.trim()) : BAD_NUMBER);
export const readOptionalWhole = (text: string): number | null => (text.trim() === '' ? null : readWhole(text));
export const readMoney = (text: string): bigint => parseMoney(text) ?? BAD_BIG;
export const readOptionalMoney = (text: string): bigint | null => (text.trim() === '' ? null : readMoney(text));
export const readPercent = (text: string): bigint => parsePercent(text) ?? BAD_BIG;
export const readRate = (text: string): bigint => parseRate(text) ?? BAD_BIG;

/** Money as it sits in a field: 480.00, with no symbol, because the currency has its own field. */
export const moneyText = (cents: bigint): string => formatMoney(cents, 'USD').slice(1);
export const percentText = formatPercent;
export const rateText = formatRate;
