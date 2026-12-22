import type { RegisterApply } from '../shared/api';
import type { Access, Caller, Services } from './access';
import { describeApply } from './applyDeal';
import { checkDeal } from './approval';

/** The approved deals waiting to apply and the applied ones still standing, newest apply first. */
export async function listRegisterApplies(services: Services, caller: Caller, access: Access): Promise<RegisterApply[]> {
  const { store, jira } = services;
  const [deals, applied] = await Promise.all([store.listDeals(caller.projectId), store.listApplied(caller.projectId)]);
  const appliedDeals = new Map(applied.map((row, index) => [row.dealId, index]));
  // Only the tickets this person can see are listed. Approved can sit in any status category, so it is found by name.
  const issues = new Map((await jira.findIssues(caller.projectId, deals.map((d) => d.issueId))).map((i) => [i.id, i]));
  const rows = deals.filter((d) => {
    const issue = issues.get(d.issueId);
    return issue && (appliedDeals.has(d.id) || (access.canAdminister && issue.status === 'Approved'));
  });
  const listed = await Promise.all(
    rows.map(async (row) => {
      const checked = await checkDeal(store, row.issueId);
      const apply = checked && (await describeApply(services, { ...caller, issueId: row.issueId }, access, checked));
      if (!apply) return null;
      const issue = issues.get(row.issueId)!;
      return { issueId: row.issueId, issueKey: issue.key, summary: issue.summary, fingerprint: checked.fingerprint, apply, order: appliedDeals.get(row.id) ?? -1 };
    }),
  );
  return listed
    .filter((item) => item !== null)
    .sort((a, b) => a.order - b.order)
    .map(({ order: _order, ...item }) => item);
}
