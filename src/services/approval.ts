import { createHash } from 'node:crypto';
import { evaluate, formatMoney, hasErrors, hasWrongBaseRate, validateDeal, validatePromise, type Customer, type Deal, type Evaluation } from '../engine';
import type { Approval } from '../shared/api';
import type { AcknowledgementRow, Store } from '../storage/store';

export const COULD_NOT_CHECK =
  'Discount Echo could not check this deal, so approval is blocked. Try again, or ask a project admin.';
const OUT_OF_DATE = 'The last acknowledgement is out of date because the deal or the register changed.';

/** Ties an acknowledgement to these exact terms and this exact register. */
export function fingerprintOf(deal: Deal, baseCurrency: string, registerVersion: number): string {
  const fields = [
    deal.customerName, deal.segment, deal.region, deal.product, deal.listPriceCents, deal.discountBp, deal.seats,
    deal.termMonths, deal.freeMonths, deal.paymentDays, deal.currency, deal.ratePpm, baseCurrency, registerVersion,
  ];
  return createHash('sha256').update(JSON.stringify(fields.map(String))).digest('hex');
}

export const todayUtc = (): string => new Date().toISOString().slice(0, 10);

export const owesNothing = (evaluation: Evaluation): boolean =>
  evaluation.totalCents === 0n && evaluation.obligations.length === 0;

const customers = (count: number): string => (count === 1 ? '1 customer' : `${count} customers`);

function owedSentence(evaluation: Evaluation, baseCurrency: string): string {
  if (evaluation.totalCents > 0n) {
    return `Discount Echo: ${formatMoney(evaluation.totalCents, baseCurrency)} is owed to ${customers(evaluation.lines.length)}.`;
  }
  const named = evaluation.obligations.map((o) => `${o.customerName} (${o.text.charAt(0).toLowerCase()}${o.text.slice(1)})`);
  const shown = named.slice(0, 3).join(', ');
  return `Discount Echo: this deal owes terms to ${shown}${named.length > 3 ? ` and ${named.length - 3} more` : ''}.`;
}

export interface DecisionInput {
  evaluation: Evaluation;
  baseCurrency: string;
  fingerprint: string;
  acknowledgements: AcknowledgementRow[];
  approvers: string[];
}

/** The one rule for whether a deal may be approved. The panel and the workflow both use it. */
export function decide(input: DecisionInput): Approval {
  const { evaluation, acknowledgements, approvers, fingerprint, baseCurrency } = input;
  if (owesNothing(evaluation)) return { state: 'nothing_owed', refusal: null, acknowledgedBy: null, acknowledgedAt: null };
  // Someone who is no longer an approver does not count any more.
  const current = acknowledgements.find((a) => a.fingerprint === fingerprint && approvers.includes(a.accountId));
  if (current) return { state: 'acknowledged', refusal: null, acknowledgedBy: current.accountId, acknowledgedAt: current.createdAt };
  const base = `${owedSentence(evaluation, baseCurrency)} A finance approver must acknowledge it on this ticket first.`;
  const older = acknowledgements.find((a) => a.fingerprint !== fingerprint);
  return {
    state: older ? 'out_of_date' : 'needs_acknowledgement',
    refusal: older ? `${base} ${OUT_OF_DATE}` : base,
    acknowledgedBy: older?.accountId ?? null,
    acknowledgedAt: older?.createdAt ?? null,
  };
}

export interface CheckedDeal {
  dealId: string;
  projectId: string;
  version: number;
  deal: Deal;
  customers: Customer[];
  baseCurrency: string;
  registerVersion: number;
  today: string;
  evaluation: Evaluation;
  fingerprint: string;
  approvers: string[];
  approval: Approval;
}

/** Reads everything again and works the deal out from scratch. Null when the ticket has no deal. */
export async function checkDeal(store: Store, issueId: string, today = todayUtc()): Promise<CheckedDeal | null> {
  const row = await store.getDeal(issueId);
  if (!row) return null;
  // The version is read before the register, so a change in between makes the result stale, not wrong.
  const registerVersion = await store.getRegisterVersion(row.projectId);
  const [settings, approvers, book, acknowledgements] = await Promise.all([
    store.getSettings(row.projectId),
    store.listApprovers(row.projectId),
    store.listCustomers(row.projectId),
    store.listAcknowledgements(row.id),
  ]);
  const { baseCurrency } = settings;
  // A row that makes no sense must stop the check, never slip through it as "nothing owed".
  const promises = book.flatMap((customer) => customer.contracts.flatMap((contract) => contract.promises));
  if (hasErrors(validateDeal(row.deal)) || promises.some((p) => hasErrors(validatePromise(p)))) {
    throw new Error('A stored row is malformed');
  }
  const evaluation = evaluate({ deal: row.deal, customers: book, baseCurrency, today });
  const fingerprint = fingerprintOf(row.deal, baseCurrency, registerVersion);
  // Changing the base currency can leave an old rate on the new base, and amounts worked out with it cannot be trusted.
  const wrongRate = [row.deal, ...book.flatMap((customer) => customer.contracts)].some((item) => hasWrongBaseRate(item.currency, item.ratePpm, baseCurrency));
  return {
    dealId: row.id,
    projectId: row.projectId,
    version: row.version,
    deal: row.deal,
    customers: book,
    baseCurrency,
    registerVersion,
    today,
    evaluation,
    fingerprint,
    approvers,
    approval: wrongRate
      ? { state: 'wrong_rate', refusal: `Discount Echo: a deal or contract in ${baseCurrency} has a rate other than 1. Set its rate to 1, then try again.`, acknowledgedBy: null, acknowledgedAt: null }
      : decide({ evaluation, baseCurrency, fingerprint, acknowledgements, approvers }),
  };
}
