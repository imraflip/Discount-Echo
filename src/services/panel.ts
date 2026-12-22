import { hasErrors, validateDeal, type Deal } from '../engine';
import type { PanelData } from '../shared/api';
import { getAccess, toPermissions, type Access, type Caller, type Services } from './access';
import { describeApply } from './applyDeal';
import { checkDeal, owesNothing, todayUtc } from './approval';
import { buildDecisionNote } from './decisionNote';
import { buildDemoBook, DEMO_DEAL, DEMO_TICKET_SUMMARY } from './demoBook';
import { AppError, badInput, conflict, notFound, stale } from './errors';
import { JiraError } from './jira';

function issueOf(caller: Caller): string {
  if (!caller.issueId) throw notFound('This ticket');
  return caller.issueId;
}

async function buildPanel(services: Services, caller: Caller, access: Access): Promise<PanelData> {
  const { store, jira } = services;
  const found = await checkDeal(store, issueOf(caller));
  // A ticket moved here from another project starts again, so that project's register is never shown.
  const checked = found?.projectId === caller.projectId ? found : null;
  if (!checked) {
    const [registerVersion, settings, customers] = await Promise.all([
      store.getRegisterVersion(caller.projectId),
      store.getSettings(caller.projectId),
      store.listCustomers(caller.projectId),
    ]);
    return {
      deal: null,
      customers,
      baseCurrency: settings.baseCurrency,
      today: todayUtc(),
      registerVersion,
      permissions: toPermissions(access),
      approval: { state: 'no_deal', refusal: null, acknowledgedBy: null, acknowledgedAt: null },
      apply: null,
    };
  }
  const { approval } = checked;
  const [names, apply] = await Promise.all([
    approval.acknowledgedBy ? jira.getNames([approval.acknowledgedBy]) : null,
    describeApply(services, caller, access, checked),
  ]);
  return {
    deal: { ...checked.deal, version: checked.version, fingerprint: checked.fingerprint },
    customers: checked.customers,
    baseCurrency: checked.baseCurrency,
    today: checked.today,
    registerVersion: checked.registerVersion,
    permissions: toPermissions(access),
    approval: {
      ...approval,
      acknowledgedBy: approval.acknowledgedBy ? (names?.get(approval.acknowledgedBy) ?? 'A finance approver') : null,
    },
    apply,
  };
}

export async function getPanel(services: Services, caller: Caller): Promise<PanelData> {
  return buildPanel(services, caller, await getAccess(services, caller));
}

/** Copies only the fields we know, so nothing else in a request reaches storage. */
function readDeal(input: Deal | undefined): Deal {
  const d = (input ?? {}) as Deal;
  return {
    customerName: typeof d.customerName === 'string' ? d.customerName.trim() : d.customerName,
    segment: d.segment, region: d.region, product: d.product, listPriceCents: d.listPriceCents, discountBp: d.discountBp,
    seats: d.seats, termMonths: d.termMonths, freeMonths: d.freeMonths, paymentDays: d.paymentDays, currency: d.currency, ratePpm: d.ratePpm,
  };
}

export async function saveDeal(
  services: Services,
  caller: Caller,
  input: { deal: Deal; expectedVersion: number; registerVersion: number },
): Promise<PanelData> {
  const { store } = services;
  const issueId = issueOf(caller);
  const access = await getAccess(services, caller);
  if (!access.canEdit) {
    throw new AppError('PERMISSION_DENIED', 'You need permission to edit this ticket to save its deal terms. Ask a project admin.');
  }
  const deal = readDeal(input.deal);
  const errors = validateDeal(deal, (await store.getSettings(caller.projectId)).baseCurrency);
  if (hasErrors(errors)) throw badInput(errors);
  if ((await store.getRegisterVersion(caller.projectId)) !== input.registerVersion) throw stale();
  const row = await store.getDeal(issueId);
  const moved = row !== null && row.projectId !== caller.projectId;
  if (row && !moved && (await store.listApplied(caller.projectId)).some((a) => a.dealId === row.id)) {
    throw new AppError('BAD_INPUT', 'This deal is applied to the register. Undo apply before changing its terms.');
  }
  const saved = moved
    ? await store.updateDeal(issueId, row.version, deal, caller.accountId, caller.projectId)
    : input.expectedVersion === 0
      ? await store.insertDeal(caller.projectId, issueId, deal, caller.accountId)
      : await store.updateDeal(issueId, Number(input.expectedVersion), deal, caller.accountId);
  if (!saved) throw conflict();
  await store.addEvent({ projectId: caller.projectId, issueId, accountId: caller.accountId, kind: 'deal_saved', detail: {} });
  return buildPanel(services, caller, access);
}

export async function acknowledge(services: Services, caller: Caller, input: { fingerprint: string }): Promise<PanelData> {
  const { store, jira } = services;
  const issueId = issueOf(caller);
  const access = await getAccess(services, caller);
  if (!access.isFinanceApprover) {
    throw new AppError('PERMISSION_DENIED', 'Only a finance approver can acknowledge this cost.');
  }
  const checked = await checkDeal(store, issueId);
  if (!checked || checked.projectId !== caller.projectId) throw notFound('This deal');
  if (checked.fingerprint !== input.fingerprint) throw stale();
  if (checked.approval.state === 'wrong_rate') throw new AppError('BAD_INPUT', checked.approval.refusal!);
  if (checked.approval.state === 'acknowledged' || owesNothing(checked.evaluation)) return buildPanel(services, caller, access);

  const { dealId, fingerprint, evaluation, baseCurrency } = checked;
  const noted = (await store.listAcknowledgements(dealId)).some((a) => a.fingerprint === fingerprint);
  let commentId: string | null = null;
  if (!noted) {
    if (!(await store.claimNote(dealId, fingerprint))) {
      throw new AppError('CONFLICT', 'This cost is being acknowledged right now. Reload in a moment to see it.');
    }
    try {
      const names = await jira.getNames([caller.accountId]);
      commentId = await jira.addComment(
        issueId,
        buildDecisionNote({
          evaluation, baseCurrency, fingerprint, accountId: caller.accountId,
          approverName: names.get(caller.accountId) ?? 'Finance approver', acknowledgedAt: new Date().toISOString(),
        }),
      );
    } catch (error) {
      await store.releaseNote(dealId, fingerprint);
      if (error instanceof JiraError && [401, 403, 404].includes(error.status)) {
        throw new AppError('PERMISSION_DENIED', 'The decision note could not be added, so nothing was acknowledged. You need permission to add comments on this ticket.');
      }
      throw error;
    }
  }
  await store.insertAcknowledgement({
    dealId, accountId: caller.accountId, fingerprint, totalCents: evaluation.totalCents, obligationCount: evaluation.obligations.length, commentId,
  });
  await store.addEvent({ projectId: caller.projectId, issueId, accountId: caller.accountId, kind: 'cost_acknowledged', detail: { fingerprint: fingerprint.slice(0, 8) } });
  return buildPanel(services, caller, access);
}

const DEMO_REFUSAL = 'The register already has customers, so the demo book was not added.';

export async function setUpDemoBook(services: Services, caller: Caller, input: { addMeAsApprover: boolean }): Promise<{ issueKey: string }> {
  const { store, jira } = services;
  const { projectId, accountId } = caller;
  const access = await getAccess(services, caller);
  if (!access.canSetUpDemo) {
    throw new AppError('PERMISSION_DENIED', 'You need permission to administer this project and create issues in it to set up the demo book.');
  }
  if ((await store.listCustomers(projectId)).length > 0) throw new AppError('CONFLICT', DEMO_REFUSAL);
  let issue: { id: string; key: string };
  try {
    issue = await jira.createIssue(projectId, DEMO_TICKET_SUMMARY);
  } catch (error) {
    if (error instanceof JiraError && error.status < 500) {
      throw new AppError('BAD_INPUT', 'Jira would not create the demo ticket, so nothing was added. Check that a new issue here needs no other required fields.');
    }
    throw error;
  }
  await store.raiseRegisterVersion(projectId);
  await store.insertDeal(projectId, issue.id, DEMO_DEAL, accountId);
  if (input.addMeAsApprover === true) await store.addApprover(projectId, accountId, accountId);
  await store.insertBook(projectId, buildDemoBook(todayUtc()), accountId);
  await store.addEvent({ projectId, issueId: issue.id, accountId, kind: 'demo_book_added', detail: { addedAsApprover: input.addMeAsApprover === true } });
  return { issueKey: issue.key };
}
