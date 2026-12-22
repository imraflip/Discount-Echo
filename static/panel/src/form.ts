import {
  formatPercent,
  formatRate,
  hasErrors,
  parseMoney,
  parsePercent,
  parseRate,
  sameName,
  validateDeal,
  type Deal,
  type FieldErrors,
  type Product,
  type Region,
  type Segment,
} from '../../../src/engine';

/** The deal as typed. Every value is text until it is checked. */
export type DealForm = Record<keyof Deal, string>;

export function emptyForm(baseCurrency: string): DealForm {
  return {
    customerName: '',
    segment: 'Enterprise',
    region: 'EMEA',
    product: 'Core',
    listPriceCents: '600.00',
    discountBp: '0',
    seats: '100',
    termMonths: '12',
    freeMonths: '0',
    paymentDays: '30',
    currency: baseCurrency,
    ratePpm: '1.000000',
  };
}

export function centsToText(cents: bigint): string {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;
}

export const percentToText = (basisPoints: bigint): string => formatPercent(basisPoints).replace('%', '');

export function formFromDeal(deal: Deal): DealForm {
  return {
    customerName: deal.customerName,
    segment: deal.segment,
    region: deal.region,
    product: deal.product,
    listPriceCents: centsToText(deal.listPriceCents),
    discountBp: percentToText(deal.discountBp),
    seats: String(deal.seats),
    termMonths: String(deal.termMonths),
    freeMonths: String(deal.freeMonths),
    paymentDays: String(deal.paymentDays),
    currency: deal.currency,
    ratePpm: formatRate(deal.ratePpm),
  };
}

const count = (text: string): number => (/^\d{1,9}$/.test(text.trim()) ? Number(text) : Number.NaN);

export function readForm(form: DealForm, baseCurrency?: string): { deal: Deal | null; errors: FieldErrors } {
  // An amount that cannot be read becomes -1, which the shared checks refuse with their own message.
  const deal: Deal = {
    customerName: form.customerName.trim(),
    segment: form.segment as Segment,
    region: form.region as Region,
    product: form.product as Product,
    listPriceCents: parseMoney(form.listPriceCents) ?? -1n,
    discountBp: parsePercent(form.discountBp) ?? -1n,
    seats: count(form.seats),
    termMonths: count(form.termMonths),
    freeMonths: count(form.freeMonths),
    paymentDays: count(form.paymentDays),
    currency: form.currency.trim().toUpperCase(),
    ratePpm: parseRate(form.ratePpm) ?? -1n,
  };
  const errors = validateDeal(deal, baseCurrency);
  return { deal: hasErrors(errors) ? null : deal, errors };
}

export function sameDeal(a: Deal, b: Deal): boolean {
  const { customerName: nameA, ...restA } = formFromDeal(a);
  const { customerName: nameB, ...restB } = formFromDeal(b);
  return sameName(nameA, nameB) && JSON.stringify(restA) === JSON.stringify(restB);
}
