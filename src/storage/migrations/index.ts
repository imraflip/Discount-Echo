import { migrationRunner } from '@forge/sql';
import { V001 } from './v001_initial';
import { V002 } from './v002_applied_deals';

/** Append new steps only. A step that has run on a site is never edited. */
export const ALL_MIGRATIONS = [...V001, ...V002];

export async function runMigrations(): Promise<string[]> {
  for (const step of ALL_MIGRATIONS) migrationRunner.enqueue(step.name, step.statement);
  return migrationRunner.run();
}

let running: Promise<string[]> | null = null;

/** Several calls at once share one run. */
export function ensureMigrated(): Promise<string[]> {
  running ??= runMigrations().finally(() => {
    running = null;
  });
  return running;
}
