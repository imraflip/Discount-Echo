import { InvocationError, InvocationErrorCode, Queue } from '@forge/events';
import { runMigrations } from '../storage/migrations';

export const MIGRATE_QUEUE = 'migrate-queue';

/** Installing and upgrading only queue the work, because a trigger has little time. */
export async function migrateTriggerHandler(): Promise<void> {
  await new Queue({ key: MIGRATE_QUEUE }).push({ body: { requestedAt: new Date().toISOString() } });
}

export async function migrateConsumerHandler(): Promise<InvocationError | void> {
  try {
    const applied = await runMigrations();
    console.info('Database is up to date', { applied: applied.length });
  } catch (error) {
    console.error('Database migration failed, trying again', { name: error instanceof Error ? error.name : 'Unknown' });
    return new InvocationError({ retryAfter: 30, retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST });
  }
}
