import { hasUnfinishedApply } from '../services/applyDeal';
import { checkDeal, COULD_NOT_CHECK } from '../services/approval';
import { recordFailure } from '../services/errors';
import { sqlStore } from '../storage/sqlStore';
import type { Store } from '../storage/store';

export interface TransitionEvent {
  issue?: { id?: string | number; key?: string };
}

export interface CheckResult {
  result: boolean;
  errorMessage?: string;
}

/** Jira calls this on every move into Approved. Anything it cannot read blocks the move. */
export async function checkTransition(store: Store, event: TransitionEvent): Promise<CheckResult> {
  try {
    const issueId = event?.issue?.id;
    if (!issueId) return { result: false, errorMessage: COULD_NOT_CHECK };
    const checked = await checkDeal(store, String(issueId));
    if (!checked) return { result: true };
    // A half-written apply or undo leaves prices that cannot be trusted.
    const row = await store.getDeal(String(issueId));
    if (!row || (await hasUnfinishedApply(store, row.projectId))) return { result: false, errorMessage: COULD_NOT_CHECK };
    if (checked.approval.refusal === null) return { result: true };
    return { result: false, errorMessage: checked.approval.refusal };
  } catch (error) {
    await recordFailure(error, { store, projectId: 'unknown', issueId: String(event?.issue?.id ?? ''), action: 'approvalCheck' });
    return { result: false, errorMessage: COULD_NOT_CHECK };
  }
}

export const approvalCheckHandler = (event: TransitionEvent): Promise<CheckResult> => checkTransition(sqlStore, event);
