import { evaluate, type Customer, type CustomerPromise, type PromiseTerms } from '../../../src/engine';
import type { RegisterData } from '../../../src/shared/api';

const DRAFT_ID = 'draft';

export interface PreviewHit {
  issueKey: string;
  summary: string;
  /** What the customer would be owed on that deal, or the obligation in words. */
  amountCents: bigint | null;
  obligation: string | null;
  /** False when a larger promise for the same customer already sets the amount. */
  counted: boolean;
}

/** Runs the real engine with the draft in place, so the preview matches what saving would do. */
export function previewPromise(data: RegisterData, contractId: string, promiseId: string | null, terms: PromiseTerms): PreviewHit[] {
  // An edit keeps what an applied deal already matched, so the preview must too.
  const matched = data.customers.flatMap((c) => c.contracts.flatMap((k) => k.promises)).find((p) => p.id === promiseId)?.matched;
  const draft: CustomerPromise = { ...terms, id: DRAFT_ID, version: 0, source: 'manual', sourceQuote: null, ...(matched ? { matched } : {}) };
  const customers: Customer[] = data.customers.map((customer) => ({
    ...customer,
    contracts: customer.contracts.map((contract) =>
      contract.id === contractId ? { ...contract, promises: [...contract.promises.filter((p) => p.id !== promiseId), draft] } : contract,
    ),
  }));
  return data.openDeals.flatMap(({ issueKey, summary, deal }): PreviewHit[] => {
    const result = evaluate({ deal, customers, baseCurrency: data.baseCurrency, today: data.today });
    const obligation = result.obligations.find((o) => o.promiseId === DRAFT_ID);
    if (obligation) return [{ issueKey, summary, amountCents: null, obligation: obligation.text, counted: true }];
    for (const line of result.lines) {
      const fired = line.promises.find((p) => p.promiseId === DRAFT_ID);
      if (fired) return [{ issueKey, summary, amountCents: line.amountCents, obligation: null, counted: fired.counted }];
    }
    return [];
  });
}
