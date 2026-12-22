import { randomBytes } from 'node:crypto';
import type { FieldErrors } from '../engine';
import type { ErrorCode, Result } from '../shared/api';
import type { Store } from '../storage/store';

/** A failure we expect, with words a person can act on. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields?: FieldErrors,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const conflict = (): AppError =>
  new AppError('CONFLICT', 'Someone else changed this since you opened it. Reload to see their version.');
export const stale = (): AppError =>
  new AppError('STALE', 'The register or this deal changed since you opened it. Reload to see the latest.');
export const notFound = (what: string): AppError => new AppError('NOT_FOUND', `${what} no longer exists. Reload to see the latest.`);
export const badInput = (fields: FieldErrors): AppError =>
  new AppError('BAD_INPUT', 'Some fields need fixing before this can be saved.', fields);

export const newReference = (): string => randomBytes(4).toString('hex').toUpperCase();

/** Names and codes only: a message or a query could hold what a customer typed. */
export function describeError(error: unknown): Record<string, string | number> {
  const e = error as { name?: unknown; code?: unknown; status?: unknown; debug?: { code?: unknown }; stack?: unknown } | null;
  const detail: Record<string, string | number> = { name: String(e?.name ?? 'Unknown') };
  if (e?.code) detail.code = String(e.code);
  if (e?.debug?.code) detail.databaseCode = String(e.debug.code);
  if (typeof e?.status === 'number') detail.status = e.status;
  return detail;
}

export interface FailureContext {
  store: Store;
  projectId: string;
  issueId?: string | null;
  accountId?: string | null;
  action: string;
}

/** Writes the failure down under a short code that the person also sees. */
export async function recordFailure(error: unknown, context: FailureContext): Promise<string> {
  const reference = newReference();
  const detail = { reference, action: context.action, ...describeError(error) };
  const frame = error instanceof Error ? (error.stack ?? '').split('\n').find((line) => line.trim().startsWith('at ')) : undefined;
  console.error('Unexpected failure', { ...detail, frame: frame?.trim() });
  try {
    await context.store.addEvent({ projectId: context.projectId, issueId: context.issueId, accountId: context.accountId, kind: 'error', detail });
  } catch {
    console.error('The failure could not be written to the event list', { reference });
  }
  return reference;
}

export async function toResult<T>(context: FailureContext, work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof AppError) return { ok: false, code: error.code, message: error.message, fields: error.fields };
    const reference = await recordFailure(error, context);
    return {
      ok: false,
      code: 'SERVER_ERROR',
      message: 'Something went wrong and nothing more was changed. Try again. If it keeps happening, give your admin the reference code.',
      reference,
    };
  }
}
