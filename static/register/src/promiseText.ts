import { hasErrors, validatePromise, type Product, type PromiseTerms, type Region, type Segment } from '../../../src/engine';
import { moneyText, percentText, readOptionalMoney, readOptionalWhole, readPercent, readWhole } from './inputs';

/** A promise as it sits in the form: every number is still text. */
export interface PromiseText {
  kind: PromiseTerms['kind'];
  segments: Segment[];
  regions: Region[];
  products: Product[];
  minSeats: string;
  maxSeats: string;
  termType: PromiseTerms['scope']['termType'];
  activeOnly: boolean;
  windowMonths: string;
  tolerance: string;
  remedy: PromiseTerms['remedy'];
  rebateMonths: string;
  cap: string;
  rounding: PromiseTerms['rounding'];
  stacks: boolean;
  termKey: NonNullable<PromiseTerms['termKey']>;
}

export const EMPTY_PROMISE: PromiseText = {
  kind: 'best_price', segments: [], regions: [], products: [], minSeats: '', maxSeats: '', termType: 'any', activeOnly: true,
  windowMonths: '0', tolerance: '0%', remedy: 'forward', rebateMonths: '', cap: '', rounding: 'half_up', stacks: false, termKey: 'free_months',
};

export const promiseToText = (p: PromiseTerms): PromiseText => ({
  kind: p.kind,
  segments: p.scope.segments,
  regions: p.scope.regions,
  products: p.scope.products,
  minSeats: p.scope.minSeats === null ? '' : String(p.scope.minSeats),
  maxSeats: p.scope.maxSeats === null ? '' : String(p.scope.maxSeats),
  termType: p.scope.termType,
  activeOnly: p.activeOnly,
  windowMonths: String(p.windowMonths),
  tolerance: percentText(p.toleranceBp),
  remedy: p.remedy,
  rebateMonths: p.rebateMonths > 0 ? String(p.rebateMonths) : '',
  cap: p.capCents === null ? '' : moneyText(p.capCents),
  rounding: p.rounding,
  stacks: p.stacks,
  termKey: p.termKey ?? 'free_months',
});

export function textToPromise(text: PromiseText): PromiseTerms {
  const bestPrice = text.kind === 'best_price';
  const rebate = bestPrice && text.remedy === 'rebate';
  return {
    kind: text.kind,
    scope: {
      segments: text.segments,
      regions: text.regions,
      products: text.products,
      minSeats: readOptionalWhole(text.minSeats),
      maxSeats: readOptionalWhole(text.maxSeats),
      termType: text.termType,
    },
    activeOnly: text.activeOnly,
    windowMonths: readWhole(text.windowMonths),
    // A terms match owes no money, so the money fields go back to neutral values.
    toleranceBp: bestPrice ? readPercent(text.tolerance) : 0n,
    remedy: rebate ? 'rebate' : 'forward',
    rebateMonths: rebate ? readWhole(text.rebateMonths) : 0,
    capCents: bestPrice ? readOptionalMoney(text.cap) : null,
    rounding: bestPrice ? text.rounding : 'half_up',
    stacks: bestPrice && text.stacks,
    termKey: bestPrice ? null : text.termKey,
  };
}

export const isValidPromise = (promise: PromiseTerms): boolean => !hasErrors(validatePromise(promise));
