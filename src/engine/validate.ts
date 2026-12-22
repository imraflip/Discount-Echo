import { isCalendarDate } from './dates';
import {
  DEAL_TERMS,
  PRODUCTS,
  REGIONS,
  SEGMENTS,
  STATUSES,
  TERM_TYPES,
  type ContractTerms,
  type CustomerDetails,
  type Deal,
  type PromiseTerms,
} from './types';

/** Field name to message. An empty object means the input is good. */
export type FieldErrors = Record<string, string>;

const MAX_MONEY_CENTS = 100_000_000_000n;
const MAX_SEATS = 1_000_000;

const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const isBig = (value: unknown, min: bigint, max: bigint): value is bigint =>
  typeof value === 'bigint' && value >= min && value <= max;
const isOneOf = (value: unknown, options: readonly unknown[]): boolean => options.includes(value);
const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;

function checkCurrency(errors: FieldErrors, currency: unknown, ratePpm: unknown): void {
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    errors.currency = 'Enter a three-letter currency code, for example USD.';
  }
  if (!isBig(ratePpm, 1n, 1_000_000_000_000n)) errors.ratePpm = 'Enter a rate above 0.';
}

/** The base currency is worth exactly 1 of itself. Any other rate would silently change what is owed. */
export const hasWrongBaseRate = (currency: string, ratePpm: bigint, baseCurrency: string): boolean =>
  currency === baseCurrency && ratePpm !== 1_000_000n;

function checkBaseRate(errors: FieldErrors, currency: string, ratePpm: bigint, baseCurrency: string | undefined): void {
  if (baseCurrency && hasWrongBaseRate(currency, ratePpm, baseCurrency)) errors.ratePpm = `The rate for ${baseCurrency}, the base currency, is 1.`;
}

export function validateDeal(deal: Deal, baseCurrency?: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!isText(deal.customerName, 200)) errors.customerName = 'Enter the customer name.';
  if (!isOneOf(deal.segment, SEGMENTS)) errors.segment = 'Choose a segment.';
  if (!isOneOf(deal.region, REGIONS)) errors.region = 'Choose a region.';
  if (!isOneOf(deal.product, PRODUCTS)) errors.product = 'Choose a product.';
  if (!isBig(deal.listPriceCents, 1n, MAX_MONEY_CENTS)) errors.listPriceCents = 'Enter a list price above $0.00.';
  if (!isBig(deal.discountBp, 0n, 10_000n)) errors.discountBp = 'Enter a discount from 0% to 100%.';
  if (!isWhole(deal.seats, 1, MAX_SEATS)) errors.seats = 'Enter at least 1 seat.';
  if (!isOneOf(deal.termMonths, DEAL_TERMS)) errors.termMonths = 'Choose a term of 12, 24, 36 or 48 months.';
  if (!isWhole(deal.freeMonths, 0, 47) || deal.freeMonths >= deal.termMonths) {
    errors.freeMonths = 'Enter fewer free months than the term.';
  }
  if (!isWhole(deal.paymentDays, 0, 365)) errors.paymentDays = 'Enter payment days from 0 to 365.';
  checkCurrency(errors, deal.currency, deal.ratePpm);
  checkBaseRate(errors, deal.currency, deal.ratePpm, baseCurrency);
  return errors;
}

export function validateCustomer(customer: CustomerDetails): FieldErrors {
  const errors: FieldErrors = {};
  if (!isText(customer.name, 200)) errors.name = 'Enter the customer name.';
  if (!isOneOf(customer.segment, SEGMENTS)) errors.segment = 'Choose a segment.';
  if (!isOneOf(customer.region, REGIONS)) errors.region = 'Choose a region.';
  if (!isOneOf(customer.status, STATUSES)) errors.status = 'Choose a status.';
  if (typeof customer.ownerName !== 'string' || customer.ownerName.length > 200) {
    errors.ownerName = 'Enter a shorter account owner name.';
  }
  if (typeof customer.currency !== 'string' || !/^[A-Z]{3}$/.test(customer.currency)) {
    errors.currency = 'Enter a three-letter currency code, for example USD.';
  }
  return errors;
}

export function validateContract(contract: ContractTerms, today: string, baseCurrency?: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!isOneOf(contract.product, PRODUCTS)) errors.product = 'Choose a product.';
  if (!isWhole(contract.seats, 1, MAX_SEATS)) errors.seats = 'Enter at least 1 seat.';
  if (!isWhole(contract.termMonths, 1, 120)) errors.termMonths = 'Enter a term from 1 to 120 months.';
  if (typeof contract.signedOn !== 'string' || !isCalendarDate(contract.signedOn)) {
    errors.signedOn = 'Enter the date it was signed.';
  } else if (contract.signedOn > today) {
    errors.signedOn = 'The signed date cannot be in the future.';
  }
  if (!isWhole(contract.freeMonths, 0, 119) || contract.freeMonths >= contract.termMonths) {
    errors.freeMonths = 'Enter fewer free months than the term.';
  }
  if (!isWhole(contract.paymentDays, 0, 365)) errors.paymentDays = 'Enter payment days from 0 to 365.';
  checkCurrency(errors, contract.currency, contract.ratePpm);
  checkBaseRate(errors, contract.currency, contract.ratePpm, baseCurrency);
  const periods = Array.isArray(contract.periods) ? contract.periods : [];
  if (
    periods.length === 0 ||
    periods.length > 20 ||
    !periods.every((p) => p && isWhole(p.months, 1, 120) && isBig(p.priceCents, 0n, MAX_MONEY_CENTS))
  ) {
    errors.periods = 'Give every price period its months and a price per seat.';
  } else if (periods.reduce((sum, p) => sum + p.months, 0) !== contract.termMonths) {
    errors.periods = 'The months of the price periods must add up to the term.';
  }
  return errors;
}

function isChoice(values: unknown, options: readonly string[]): boolean {
  return Array.isArray(values) && values.length > 0 && new Set(values).size === values.length && values.every((v) => options.includes(v));
}

export function validatePromise(promise: PromiseTerms): FieldErrors {
  const errors: FieldErrors = {};
  const scope = promise.scope ?? {};
  if (!isOneOf(promise.kind, ['best_price', 'terms_match'])) errors.kind = 'Choose the kind of promise.';
  if (!isChoice(scope.segments, SEGMENTS)) errors.segments = 'Choose at least one segment.';
  if (!isChoice(scope.regions, REGIONS)) errors.regions = 'Choose at least one region.';
  if (!isChoice(scope.products, PRODUCTS)) errors.products = 'Choose at least one product.';
  const { minSeats, maxSeats } = scope;
  if (minSeats !== null && !isWhole(minSeats, 1, MAX_SEATS)) errors.minSeats = 'Enter at least 1 seat, or leave it empty.';
  if (maxSeats !== null && !isWhole(maxSeats, 1, MAX_SEATS)) errors.maxSeats = 'Enter at least 1 seat, or leave it empty.';
  if (!errors.minSeats && !errors.maxSeats && minSeats !== null && maxSeats !== null && minSeats > maxSeats) {
    errors.maxSeats = 'The most seats cannot be fewer than the least.';
  }
  if (!isOneOf(scope.termType, TERM_TYPES)) errors.termType = 'Choose which terms it covers.';
  if (typeof promise.activeOnly !== 'boolean') errors.activeOnly = 'Choose whether it is for active customers only.';
  if (!isWhole(promise.windowMonths, 0, 120)) errors.windowMonths = 'Enter a window from 0 to 120 months.';
  if (promise.kind === 'terms_match') {
    if (!isOneOf(promise.termKey, ['free_months', 'payment_days'])) errors.termKey = 'Choose the term to match.';
    return errors;
  }
  if (!isBig(promise.toleranceBp, 0n, 10_000n)) errors.toleranceBp = 'Enter a tolerance from 0% to 100%.';
  if (!isOneOf(promise.remedy, ['forward', 'rebate'])) errors.remedy = 'Choose a remedy.';
  if (promise.remedy === 'rebate' && !isWhole(promise.rebateMonths, 1, 120)) errors.rebateMonths = 'Enter at least 1 month.';
  if (promise.capCents !== null && !isBig(promise.capCents, 1n, MAX_MONEY_CENTS)) {
    errors.capCents = 'Enter a cap above $0.00, or leave it empty.';
  }
  if (!isOneOf(promise.rounding, ['half_up', 'half_even', 'down'])) errors.rounding = 'Choose how to round.';
  if (typeof promise.stacks !== 'boolean') errors.stacks = 'Choose whether it stacks.';
  return errors;
}

export const hasErrors = (errors: FieldErrors): boolean => Object.keys(errors).length > 0;
