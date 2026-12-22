import Resolver from '@forge/resolver';
import type { Result } from '../shared/api';
import { decode, encode } from '../shared/codec';
import type { Caller, Services } from '../services/access';
import { jira } from '../services/jira';
import { AppError, toResult } from '../services/errors';
import { sqlStore } from '../storage/sqlStore';

export const services: Services = { store: sqlStore, jira };

interface ForgeRequest {
  payload?: unknown;
  context: { accountId?: string; extension?: { issue?: { id?: string }; project?: { id?: string } } };
}

/** The account and the place come from the Forge context. The request can never choose them. */
export function readCaller(context: ForgeRequest['context']): Caller {
  const projectId = context.extension?.project?.id;
  if (!context.accountId || !projectId) {
    throw new AppError('PERMISSION_DENIED', 'Sign in to Jira and open this from a project to use Discount Echo.');
  }
  const issueId = context.extension?.issue?.id;
  return { accountId: context.accountId, projectId: String(projectId), issueId: issueId ? String(issueId) : null };
}

type Action = (caller: Caller, input: never) => Promise<unknown>;

export function buildResolver(actions: Record<string, Action>) {
  const resolver = new Resolver();
  for (const [name, action] of Object.entries(actions)) {
    resolver.define(name, async (request: unknown) => {
      const { payload, context } = request as ForgeRequest;
      const result: Result<unknown> = await toResult(
        {
          store: sqlStore,
          projectId: String(context.extension?.project?.id ?? 'unknown'),
          issueId: context.extension?.issue?.id ?? null,
          accountId: context.accountId ?? null,
          action: name,
        },
        async () => action(readCaller(context), decode(payload ?? {}) as never),
      );
      return encode(result) as Record<string, unknown>;
    });
  }
  return resolver.getDefinitions();
}
