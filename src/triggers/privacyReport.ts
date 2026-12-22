import { privacy } from '@forge/api';
import { reportStoredAccounts } from '../privacy/report';
import { eraseStoredAccount, listStoredAccounts } from '../storage/personalData';

/** Runs once a week, the reporting period Atlassian sets for stored account IDs. */
export async function privacyReportHandler(): Promise<void> {
  const { reported, erased } = await reportStoredAccounts({
    listAccounts: listStoredAccounts,
    eraseAccount: eraseStoredAccount,
    report: (accounts) => privacy.reportPersonalData(accounts),
  });
  console.info('Stored accounts reported', { reported, erased });
}
