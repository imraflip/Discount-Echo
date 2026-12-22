import { expect, test } from '@playwright/test';
import { findDemoTicket, openTab, openTicket, PROJECT, SITE } from './helpers/chrome';

/** Needs an empty register and a spare ticket: E2E_EMPTY_TICKET=DEAL-2. Skipped otherwise. */
const spare = process.env.E2E_EMPTY_TICKET;

test.skip(!spare, 'Set E2E_EMPTY_TICKET to a ticket without a deal, in a project with an empty register.');

test('sets up the demo book from an empty panel', async () => {
  const tab = await openTab('owner');
  try {
    const app = await openTicket(tab.page, spare!);
    await expect(app.getByText('There is no deal on this ticket yet.')).toBeVisible();
    await tab.page.screenshot({ path: 'test-results/empty-panel.png' });
    await app.getByRole('button', { name: 'Set up the demo book' }).click();
    await expect(app.getByRole('checkbox', { name: 'Add me as a finance approver' })).toBeChecked();
    await app.getByRole('button', { name: 'Set up the demo book' }).last().click();
    await expect(app.getByText('The demo book is ready')).toBeVisible({ timeout: 40_000 });
    expect(await findDemoTicket(tab.page)).toMatch(new RegExp(`^${PROJECT}-`));
    expect(tab.page.url()).toContain(SITE);
    expect(tab.errors).toEqual([]);
  } finally {
    await tab.close();
  }
});
