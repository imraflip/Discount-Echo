import { monthsBetween } from './dates';
import {
  add,
  ceiling,
  compare,
  floor,
  formatMoney,
  formatPercent,
  formatRate,
  fraction,
  multiply,
  roundToCents,
  subtract,
  type Fraction,
} from './money';
import type {
  Contract,
  Customer,
  CustomerPromise,
  Deal,
  Evaluation,
  EvaluationInput,
  FiredPromise,
  LowestSafePrice,
  NearMiss,
  Obligation,
  OwedLine,
  Step,
  StopRule,
} from './types';

const ONE_MILLION = 1_000_000n;
const FULL_BP = 10_000n;

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;
/** Prices are kept as exact fractions, so the drawer says when the cents shown are rounded. */
const exactNote = (value: Fraction): string => (value.n % value.d === 0n ? '' : ' (shown to the cent, exact price used)');
const display = (value: Fraction, currency: string): string => formatMoney(roundToCents(value, 'half_up'), currency);

/** Two spellings of one customer name: case and outer spaces do not matter. */
export const nameKey = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();
export const sameName = (a: string, b: string): boolean => nameKey(a) === nameKey(b);

/** What a seat really costs per year over the whole term, in the base currency. */
export function dealEffectivePrice(deal: Deal, discountBp: bigint = deal.discountBp): Fraction {
  const paidMonths = BigInt(deal.termMonths - deal.freeMonths);
  return fraction(
    deal.listPriceCents * (FULL_BP - discountBp) * paidMonths * deal.ratePpm,
    FULL_BP * BigInt(deal.termMonths) * ONE_MILLION,
  );
}

export function contractEffectivePrice(contract: Contract): Fraction {
  let freeLeft = contract.freeMonths;
  let total = fraction(0n);
  for (const period of contract.periods) {
    const free = Math.min(freeLeft, period.months);
    freeLeft -= free;
    total = add(total, fraction(period.priceCents * BigInt(period.months - free)));
  }
  return multiply(total, fraction(contract.ratePpm, BigInt(contract.termMonths) * ONE_MILLION));
}

/** An applied deal's price wins over the price worked out from the contract. */
export function protectedPriceOf(contract: Contract, promise: CustomerPromise): Fraction {
  const matched = promise.matched?.priceCents;
  return matched === undefined || matched === null ? contractEffectivePrice(contract) : fraction(matched);
}

/** The free months or payment days a customer has now, after any applied deal. */
export function currentTermOf(contract: Contract, promise: CustomerPromise): number {
  return promise.matched?.termValue ?? (promise.termKey === 'free_months' ? contract.freeMonths : contract.paymentDays);
}

interface Stop {
  rule: StopRule;
  reason: string;
}

/** Every rule that does not depend on price or terms, in the order a person would check them. */
function scopeStop(
  deal: Deal,
  customer: Customer,
  contract: Contract,
  promise: CustomerPromise,
  today: string,
): Stop | null {
  const { scope } = promise;
  if (sameName(deal.customerName, customer.name)) {
    return { rule: 'own_deal', reason: 'This is their own deal' };
  }
  if (!scope.segments.includes(deal.segment)) {
    return { rule: 'segment', reason: `Segment out of scope: ${scope.segments.join(', ')} only` };
  }
  if (!scope.regions.includes(deal.region)) {
    return { rule: 'region', reason: `Region out of scope: ${scope.regions.join(', ')} only` };
  }
  if (!scope.products.includes(deal.product)) {
    return { rule: 'product', reason: `Product out of scope: ${scope.products.join(', ')} only` };
  }
  if (scope.minSeats !== null && deal.seats < scope.minSeats) {
    return { rule: 'seats', reason: `Seats out of scope: ${scope.minSeats} or more only` };
  }
  if (scope.maxSeats !== null && deal.seats > scope.maxSeats) {
    return { rule: 'seats', reason: `Seats out of scope: ${scope.maxSeats} or fewer only` };
  }
  if (scope.termType === '12-month' && deal.termMonths !== 12) {
    return { rule: 'term', reason: 'Term out of scope: 12-month deals only' };
  }
  if (scope.termType === 'multi-year' && deal.termMonths <= 12) {
    return { rule: 'term', reason: 'Term out of scope: multi-year deals only' };
  }
  if (promise.activeOnly && customer.status !== 'active') {
    return {
      rule: 'inactive',
      reason: customer.status === 'terminated' ? 'Contract terminated' : 'Customer is lapsed',
    };
  }
  const elapsed = monthsBetween(contract.signedOn, today);
  // A promise never outlasts its contract, whatever window was written down.
  const lasts = promise.windowMonths === 0 ? contract.termMonths : Math.min(promise.windowMonths, contract.termMonths);
  if (elapsed >= lasts) {
    const ago = elapsed - lasts;
    return { rule: 'window', reason: ago === 0 ? 'Window ended this month' : `Window ended ${plural(ago, 'month')} ago` };
  }
  return null;
}

function dealPriceStep(deal: Deal, effective: Fraction, baseCurrency: string): Step {
  const parts = [`${formatMoney(deal.listPriceCents, deal.currency)} less ${formatPercent(deal.discountBp)}`];
  if (deal.freeMonths > 0) {
    parts.push(`${deal.termMonths - deal.freeMonths} of ${deal.termMonths} months paid`);
  }
  if (deal.currency !== baseCurrency) parts.push(`at ${formatRate(deal.ratePpm)} ${baseCurrency} per ${deal.currency}`);
  return {
    words: "The new deal's effective price",
    numbers: `${parts.join(', ')} = ${display(effective, baseCurrency)} per seat per year${exactNote(effective)}`,
  };
}

function protectedPriceStep(customer: Customer, contract: Contract, promise: CustomerPromise, price: Fraction, baseCurrency: string): Step {
  const { matched } = promise;
  if (matched && matched.priceCents !== null) {
    return {
      words: `${customer.name}'s protected price`,
      numbers: `Matched to ${display(price, baseCurrency)} by ${matched.issueKey} on ${matched.on}`,
    };
  }
  const periods = contract.periods
    .map((period) => `${formatMoney(period.priceCents, contract.currency)} for ${plural(period.months, 'month')}`)
    .join(', then ');
  const parts = [`${contract.seats} seats at ${periods}`];
  if (contract.freeMonths > 0) parts.push(`first ${plural(contract.freeMonths, 'month')} free`);
  if (contract.currency !== baseCurrency) {
    parts.push(`at ${formatRate(contract.ratePpm)} ${baseCurrency} per ${contract.currency}`);
  }
  return {
    words: `${customer.name}'s protected price`,
    numbers: `${parts.join(', ')} = ${display(price, baseCurrency)} per seat per year${exactNote(price)}`,
  };
}

function scopeStep(deal: Deal, customer: Customer, contract: Contract, promise: CustomerPromise, today: string): Step {
  const elapsed = monthsBetween(contract.signedOn, today);
  const lasts = promise.windowMonths === 0 ? 'the whole term' : plural(promise.windowMonths, 'month');
  return {
    words: 'Scope: every check passed',
    numbers: [
      deal.segment,
      deal.region,
      deal.product,
      plural(deal.seats, 'seat'),
      `${deal.termMonths}-month deal`,
      `customer is ${customer.status}`,
      `signed ${plural(elapsed, 'month')} ago, lasts ${lasts}`,
    ].join(', '),
  };
}

interface PricedPromise {
  promise: CustomerPromise;
  contract: Contract;
  amountCents: bigint;
  steps: Step[];
}

function priceStop(effective: Fraction, protectedPrice: Fraction, threshold: Fraction, promise: CustomerPromise, currency: string): Stop | null {
  if (compare(effective, protectedPrice) >= 0) {
    return { rule: 'already_lower', reason: `Their price is already as low or lower, ${display(protectedPrice, currency)}` };
  }
  if (compare(effective, threshold) >= 0) {
    return { rule: 'tolerance', reason: `Inside the ${formatPercent(promise.toleranceBp)} tolerance` };
  }
  return null;
}

function priceOwed(
  input: EvaluationInput,
  customer: Customer,
  contract: Contract,
  promise: CustomerPromise,
  effective: Fraction,
  protectedPrice: Fraction,
  threshold: Fraction,
): PricedPromise {
  const { baseCurrency, deal, today } = input;
  const monthsLeft = contract.termMonths - monthsBetween(contract.signedOn, today);
  const months = promise.remedy === 'forward' ? monthsLeft : promise.rebateMonths;
  const exact = multiply(subtract(protectedPrice, effective), fraction(BigInt(contract.seats) * BigInt(months), 12n));
  const capped = promise.capCents !== null && compare(exact, fraction(promise.capCents)) > 0;
  const amountCents = roundToCents(capped ? fraction(promise.capCents!) : exact, promise.rounding);
  const roundingWords = { half_up: 'rounded half up', half_even: 'rounded half even', down: 'rounded down' }[promise.rounding];
  const capText =
    promise.capCents === null
      ? 'No cap'
      : capped
        ? `Capped at ${formatMoney(promise.capCents, baseCurrency)}`
        : `Cap ${formatMoney(promise.capCents, baseCurrency)} not reached`;
  return {
    promise,
    contract,
    amountCents,
    steps: [
      dealPriceStep(deal, effective, baseCurrency),
      protectedPriceStep(customer, contract, promise, protectedPrice, baseCurrency),
      scopeStep(deal, customer, contract, promise, today),
      {
        words: `Tolerance ${formatPercent(promise.toleranceBp)}: the promise fires`,
        numbers: `${display(effective, baseCurrency)} is below ${display(threshold, baseCurrency)}`,
      },
      {
        words:
          promise.remedy === 'forward'
            ? `Forward price match, ${plural(months, 'month')} left`
            : `Rebate of ${plural(months, 'month')}`,
        numbers: `(${display(protectedPrice, baseCurrency)} - ${display(effective, baseCurrency)}) x ${contract.seats} x ${months} / 12 = ${display(exact, baseCurrency)}`,
      },
      { words: `Cap and rounding: ${roundingWords}`, numbers: `${capText} = ${formatMoney(amountCents, baseCurrency)}` },
    ],
  };
}

/** Stacking promises add up. That sum then competes with each promise that does not stack. */
export function combinePromises(promises: { amountCents: bigint; stacks: boolean }[]): {
  amountCents: bigint;
  counted: boolean[];
} {
  const stackedTotal = promises.reduce((sum, p) => (p.stacks ? sum + p.amountCents : sum), 0n);
  let best = stackedTotal;
  let winner = -1;
  promises.forEach((p, index) => {
    if (!p.stacks && p.amountCents > best) {
      best = p.amountCents;
      winner = index;
    }
  });
  return { amountCents: best, counted: promises.map((p, index) => (winner === -1 ? p.stacks : index === winner)) };
}

function combineStep(fired: PricedPromise[], amountCents: bigint, counted: boolean[], currency: string): Step {
  if (fired.length === 1) return { words: 'Other promises', numbers: 'No other promise fires for this customer' };
  const amounts = fired.map((item) => formatMoney(item.amountCents, currency));
  const added = fired.filter((_, index) => counted[index]).map((item) => formatMoney(item.amountCents, currency));
  if (added.length > 1) {
    return { words: 'These promises stack, so they add up', numbers: `${added.join(' + ')} = ${formatMoney(amountCents, currency)}` };
  }
  return { words: 'These promises do not stack, so the largest is owed', numbers: `Largest of ${amounts.join(' and ')} = ${formatMoney(amountCents, currency)}` };
}

function buildLine(customer: Customer, fired: PricedPromise[], currency: string): OwedLine {
  const { amountCents, counted } = combinePromises(fired.map((f) => ({ amountCents: f.amountCents, stacks: f.promise.stacks })));
  // The deal's own price is the same for every promise, so it is explained once.
  const steps = fired.flatMap((item, index) => {
    const own = index === 0 ? item.steps : item.steps.slice(1);
    return fired.length === 1 ? own : own.map((step, i) => (index === 0 && i === 0 ? step : { ...step, words: `Promise ${index + 1}. ${step.words}` }));
  });
  steps.push(combineStep(fired, amountCents, counted, currency));
  steps.push({ words: `Total for ${customer.name}`, numbers: formatMoney(amountCents, currency) });
  const promises: FiredPromise[] = fired.map((item, index) => ({
    promiseId: item.promise.id,
    remedy: item.promise.remedy,
    amountCents: item.amountCents,
    counted: counted[index]!,
  }));
  return { customerId: customer.id, customerName: customer.name, ownerName: customer.ownerName, amountCents, promises, steps };
}

function matchTerms(input: EvaluationInput, customer: Customer, contract: Contract, promise: CustomerPromise): Obligation | Stop {
  const { deal, today } = input;
  const free = promise.termKey === 'free_months';
  const offered = free ? deal.freeMonths : deal.paymentDays;
  const own = currentTermOf(contract, promise);
  const matched = promise.matched && promise.matched.termValue !== null ? promise.matched : null;
  const unit = (count: number): string => (free ? plural(count, 'free month') : plural(count, 'payment day'));
  if (offered <= own) return { rule: 'not_better', reason: `Already has ${unit(own)}` };
  const text = `Match ${unit(offered)}`;
  return {
    customerId: customer.id,
    customerName: customer.name,
    ownerName: customer.ownerName,
    promiseId: promise.id,
    termKey: free ? 'free_months' : 'payment_days',
    text,
    steps: [
      { words: free ? "The new deal's free months" : "The new deal's payment days", numbers: unit(offered) },
      {
        words: `${customer.name}'s own contract`,
        numbers: matched ? `Matched to ${unit(own)} by ${matched.issueKey} on ${matched.on}` : unit(own),
      },
      scopeStep(deal, customer, contract, promise, today),
      { words: 'The new deal is better, so the promise fires', numbers: `${offered} is more than ${own}` },
      { words: `Obligation for ${customer.name}`, numbers: `${text}. No money is owed for this promise` },
    ],
  };
}

function findLowestSafePrice(deal: Deal, effective: Fraction, thresholds: Fraction[]): LowestSafePrice | null {
  if (thresholds.length === 0) return null;
  const highest = thresholds.reduce((a, b) => (compare(a, b) >= 0 ? a : b));
  const priceCents = ceiling(highest);
  const full = dealEffectivePrice(deal, 0n);
  let discountBp: bigint | null = null;
  if (full.n > 0n && compare(full, fraction(priceCents)) >= 0) {
    // Rounded down, so the price that results is never below the safe one.
    discountBp = floor(multiply(fraction(subtract(full, fraction(priceCents)).n * full.d, subtract(full, fraction(priceCents)).d * full.n), fraction(FULL_BP)));
  }
  return { priceCents, discountBp, met: compare(effective, highest) >= 0 };
}

export function evaluate(input: EvaluationInput): Evaluation {
  const { deal, customers, baseCurrency, today } = input;
  const effective = dealEffectivePrice(deal);
  const lines: OwedLine[] = [];
  const obligations: Obligation[] = [];
  const nearMisses: NearMiss[] = [];
  const thresholds: Fraction[] = [];

  for (const customer of customers) {
    const fired: PricedPromise[] = [];
    for (const contract of customer.contracts) {
      for (const promise of contract.promises) {
        const miss = (stop: Stop): void => {
          nearMisses.push({ customerId: customer.id, customerName: customer.name, promiseId: promise.id, ...stop });
        };
        const outside = scopeStop(deal, customer, contract, promise, today);
        if (outside) {
          miss(outside);
        } else if (promise.kind === 'terms_match') {
          const result = matchTerms(input, customer, contract, promise);
          if ('rule' in result) miss(result);
          else obligations.push(result);
        } else {
          const contractPrice = protectedPriceOf(contract, promise);
          const threshold = multiply(contractPrice, fraction(FULL_BP - promise.toleranceBp, FULL_BP));
          thresholds.push(threshold);
          const stop = priceStop(effective, contractPrice, threshold, promise, baseCurrency);
          if (stop) {
            miss(stop);
            continue;
          }
          const priced = priceOwed(input, customer, contract, promise, effective, contractPrice, threshold);
          if (priced.amountCents > 0n) fired.push(priced);
          else miss({ rule: 'rounds_to_zero', reason: `Owes less than one cent, so ${formatMoney(0n, baseCurrency)}` });
        }
      }
    }
    if (fired.length > 0) lines.push(buildLine(customer, fired, baseCurrency));
  }

  lines.sort((a, b) =>
    a.amountCents === b.amountCents ? a.customerName.localeCompare(b.customerName, 'en') : a.amountCents > b.amountCents ? -1 : 1,
  );
  return {
    effectivePriceCents: roundToCents(effective, 'half_up'),
    totalCents: lines.reduce((sum, line) => sum + line.amountCents, 0n),
    lines,
    obligations,
    nearMisses,
    lowestSafePrice: findLowestSafePrice(deal, effective, thresholds),
  };
}
