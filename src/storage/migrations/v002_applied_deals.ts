import type { MigrationStep } from './v001_initial';

/**
 * live_key holds the deal id until the apply is undone, so a deal can only be applied once.
 * busy_key holds the project id while an apply or undo is running, so only one runs at a time.
 * Matches live in their own table, so removing one puts a promise back exactly as it was.
 */
export const V002: readonly MigrationStep[] = [
  {
    name: 'v002_applied_deals',
    statement: `CREATE TABLE IF NOT EXISTS applied_deals (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      deal_id VARCHAR(64) NOT NULL,
      issue_key VARCHAR(64) NOT NULL,
      applied_by VARCHAR(128) NOT NULL,
      applied_at VARCHAR(32) NOT NULL,
      finished_at VARCHAR(32) NULL,
      register_version INT NULL,
      plan_json MEDIUMTEXT NOT NULL,
      undo_started_at VARCHAR(32) NULL,
      undone_by VARCHAR(128) NULL,
      undone_at VARCHAR(32) NULL,
      live_key VARCHAR(64) NULL,
      busy_key VARCHAR(64) NULL,
      UNIQUE KEY uq_applied_live (live_key),
      UNIQUE KEY uq_applied_busy (busy_key),
      KEY ix_applied_project (project_id)
    )`,
  },
  {
    name: 'v002_promise_matches',
    statement: `CREATE TABLE IF NOT EXISTS promise_matches (
      promise_id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      applied_id VARCHAR(64) NOT NULL,
      issue_key VARCHAR(64) NOT NULL,
      matched_on CHAR(10) NOT NULL,
      price_cents BIGINT NULL,
      term_value INT NULL,
      KEY ix_match_project (project_id)
    )`,
  },
];
