import type { Permissions } from '../shared/api';
import type { Store } from '../storage/store';
import { AppError } from './errors';
import type { Jira, JiraPermissions } from './jira';

export interface Services {
  store: Store;
  jira: Jira;
}

/** Who is asking and where, taken from the Forge context and never from the request. */
export interface Caller {
  accountId: string;
  projectId: string;
  issueId: string | null;
}

export interface Access extends Permissions {
  jira: JiraPermissions;
}

/** Every resolver starts here. Nothing is read or changed for someone who cannot browse. */
export async function getAccess({ store, jira }: Services, caller: Caller): Promise<Access> {
  const permissions = await jira.getPermissions(caller);
  if (!permissions.browse) {
    throw new AppError('PERMISSION_DENIED', 'You do not have permission to see this. Ask a project admin for access.');
  }
  const approvers = await store.listApprovers(caller.projectId);
  return {
    canEdit: permissions.edit,
    canAdminister: permissions.administer,
    canSetUpDemo: permissions.administer && permissions.createIssues,
    isFinanceApprover: approvers.includes(caller.accountId),
    jira: permissions,
  };
}

export const toPermissions = ({ canEdit, canAdminister, canSetUpDemo, isFinanceApprover }: Access): Permissions => ({
  canEdit, canAdminister, canSetUpDemo, isFinanceApprover,
});

export async function requireAdminister(services: Services, caller: Caller): Promise<Access> {
  const access = await getAccess(services, caller);
  if (!access.canAdminister) {
    throw new AppError('PERMISSION_DENIED', 'You need permission to administer this project to change the register. Ask a project admin.');
  }
  return access;
}
