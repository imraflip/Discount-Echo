export interface MigrationStep {
  name: string;
  statement: string;
}

/** Forge SQL has no foreign keys, so the services check that parent rows exist. */
export const V001: readonly MigrationStep[] = [
  {
    name: 'v001_settings',
    statement: `CREATE TABLE IF NOT EXISTS settings (
      project_id VARCHAR(64) PRIMARY KEY,
      base_currency CHAR(3) NOT NULL,
      contract_reading_on TINYINT NOT NULL,
      version INT NOT NULL,
      updated_by VARCHAR(128) NOT NULL,
      updated_at VARCHAR(32) NOT NULL
    )`,
  },
  {
    name: 'v001_finance_approvers',
    statement: `CREATE TABLE IF NOT EXISTS finance_approvers (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      account_id VARCHAR(128) NOT NULL,
      added_by VARCHAR(128) NOT NULL,
      created_at VARCHAR(32) NOT NULL,
      UNIQUE KEY uq_approver (project_id, account_id)
    )`,
  },
  {
    name: 'v001_register_meta',
    statement: `CREATE TABLE IF NOT EXISTS register_meta (
      project_id VARCHAR(64) PRIMARY KEY,
      register_version INT NOT NULL
    )`,
  },
  {
    name: 'v001_accounts',
    statement: `CREATE TABLE IF NOT EXISTS accounts (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      name VARCHAR(200) NOT NULL,
      name_key VARCHAR(200) NOT NULL,
      segment VARCHAR(16) NOT NULL,
      region VARCHAR(16) NOT NULL,
      status VARCHAR(16) NOT NULL,
      owner_name VARCHAR(200) NOT NULL,
      currency CHAR(3) NOT NULL,
      is_demo TINYINT NOT NULL,
      version INT NOT NULL,
      updated_by VARCHAR(128) NOT NULL,
      updated_at VARCHAR(32) NOT NULL,
      UNIQUE KEY uq_account_name (project_id, name_key)
    )`,
  },
  {
    name: 'v001_contracts',
    statement: `CREATE TABLE IF NOT EXISTS contracts (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      account_id VARCHAR(64) NOT NULL,
      product VARCHAR(16) NOT NULL,
      seats INT NOT NULL,
      term_months INT NOT NULL,
      signed_on CHAR(10) NOT NULL,
      free_months INT NOT NULL,
      payment_days INT NOT NULL,
      currency CHAR(3) NOT NULL,
      rate_ppm BIGINT NOT NULL,
      periods_json TEXT NOT NULL,
      version INT NOT NULL,
      updated_by VARCHAR(128) NOT NULL,
      updated_at VARCHAR(32) NOT NULL,
      KEY ix_contract_project (project_id),
      KEY ix_contract_account (account_id)
    )`,
  },
  {
    name: 'v001_promises',
    statement: `CREATE TABLE IF NOT EXISTS promises (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      contract_id VARCHAR(64) NOT NULL,
      kind VARCHAR(16) NOT NULL,
      scope_json TEXT NOT NULL,
      active_only TINYINT NOT NULL,
      window_months INT NOT NULL,
      tolerance_bp INT NOT NULL,
      remedy VARCHAR(16) NOT NULL,
      rebate_months INT NOT NULL,
      cap_cents BIGINT NULL,
      rounding VARCHAR(16) NOT NULL,
      stacks TINYINT NOT NULL,
      term_key VARCHAR(16) NULL,
      source VARCHAR(16) NOT NULL,
      source_quote TEXT NULL,
      version INT NOT NULL,
      updated_by VARCHAR(128) NOT NULL,
      updated_at VARCHAR(32) NOT NULL,
      KEY ix_promise_project (project_id),
      KEY ix_promise_contract (contract_id)
    )`,
  },
  {
    name: 'v001_deals',
    statement: `CREATE TABLE IF NOT EXISTS deals (
      id VARCHAR(64) PRIMARY KEY,
      issue_id VARCHAR(64) NOT NULL,
      project_id VARCHAR(64) NOT NULL,
      account_name VARCHAR(200) NOT NULL,
      segment VARCHAR(16) NOT NULL,
      region VARCHAR(16) NOT NULL,
      product VARCHAR(16) NOT NULL,
      list_price_cents BIGINT NOT NULL,
      discount_bp INT NOT NULL,
      seats INT NOT NULL,
      term_months INT NOT NULL,
      free_months INT NOT NULL,
      payment_days INT NOT NULL,
      currency CHAR(3) NOT NULL,
      rate_ppm BIGINT NOT NULL,
      version INT NOT NULL,
      updated_by VARCHAR(128) NOT NULL,
      updated_at VARCHAR(32) NOT NULL,
      UNIQUE KEY uq_deal_issue (issue_id),
      KEY ix_deal_project (project_id)
    )`,
  },
  {
    name: 'v001_acknowledgements',
    statement: `CREATE TABLE IF NOT EXISTS acknowledgements (
      id VARCHAR(64) PRIMARY KEY,
      deal_id VARCHAR(64) NOT NULL,
      account_id VARCHAR(128) NOT NULL,
      fingerprint CHAR(64) NOT NULL,
      total_owed_cents BIGINT NOT NULL,
      obligation_count INT NOT NULL,
      comment_id VARCHAR(64) NULL,
      created_at VARCHAR(32) NOT NULL,
      UNIQUE KEY uq_ack (deal_id, fingerprint, account_id)
    )`,
  },
  {
    name: 'v001_note_claims',
    statement: `CREATE TABLE IF NOT EXISTS note_claims (
      deal_id VARCHAR(64) NOT NULL,
      fingerprint CHAR(64) NOT NULL,
      claimed_at VARCHAR(32) NOT NULL,
      PRIMARY KEY (deal_id, fingerprint)
    )`,
  },
  {
    name: 'v001_reading_jobs',
    statement: `CREATE TABLE IF NOT EXISTS reading_jobs (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      contract_id VARCHAR(64) NOT NULL,
      requested_by VARCHAR(128) NOT NULL,
      status VARCHAR(16) NOT NULL,
      reference VARCHAR(16) NULL,
      char_count INT NOT NULL,
      created_at VARCHAR(32) NOT NULL,
      updated_at VARCHAR(32) NOT NULL
    )`,
  },
  {
    name: 'v001_drafts',
    statement: `CREATE TABLE IF NOT EXISTS drafts (
      id VARCHAR(64) PRIMARY KEY,
      job_id VARCHAR(64) NOT NULL,
      position INT NOT NULL,
      promise_json TEXT NOT NULL,
      source_quote TEXT NOT NULL,
      status VARCHAR(16) NOT NULL,
      updated_at VARCHAR(32) NOT NULL,
      KEY ix_draft_job (job_id)
    )`,
  },
  {
    name: 'v001_events',
    statement: `CREATE TABLE IF NOT EXISTS events (
      id VARCHAR(64) PRIMARY KEY,
      project_id VARCHAR(64) NOT NULL,
      issue_id VARCHAR(64) NULL,
      account_id VARCHAR(128) NULL,
      kind VARCHAR(48) NOT NULL,
      detail_json TEXT NOT NULL,
      created_at VARCHAR(32) NOT NULL,
      KEY ix_event_project (project_id)
    )`,
  },
];
