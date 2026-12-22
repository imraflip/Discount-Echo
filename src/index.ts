/** Every handler named in manifest.yml. */
export { panelHandler } from './resolvers/panel';
export { registerHandler } from './resolvers/register';
export { approvalCheckHandler } from './validator/approvalCheck';
export { migrateTriggerHandler, migrateConsumerHandler } from './triggers/migrate';
export { readContractHandler } from './consumers/readContract';
export { privacyReportHandler } from './triggers/privacyReport';
