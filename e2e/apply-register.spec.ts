import { expect, test, type Page } from '@playwright/test';
import { findDemoTicket, openTab, openTicket } from './helpers/chrome';
import { findRegister, openCustomer } from './helpers/register';

async function moveTo(page: Page, key: string, status: string): Promise<void> {
  await page.evaluate(async ([issue, name]) => {
    const url = `/rest/api/3/issue/${issue}/transitions`;
    const { transitions } = (await (await fetch(url)).json()) as { transitions: { id: string; to: { name: string } }[] };
    const move = transitions.find((t) => t.to.name === name);
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transition: { id: move?.id } }) });
    if (response.status !== 204) throw new Error(`Jira refused the move to ${name}`);
  }, [key, status] as const);
}

test('applies the approved demo deal from the Discount Echo tab and undoes it', async () => {
  test.setTimeout(150_000);
  const tab = await openTab('owner');
  const { page } = tab;
  try {
    const key = await findDemoTicket(page);
    const ticket = await openTicket(page, key);
    const acknowledge = ticket.getByRole('button', { name: 'Acknowledge cost' });
    await expect(ticket.getByText(/Owed back: \$104,000\.00 to 3 customers/).first()).toBeVisible();
    if (await acknowledge.isEnabled({ timeout: 3_000 }).catch(() => false)) {
      await acknowledge.click();
      await expect(ticket.getByRole('group', { name: 'Confirm acknowledgement' })).toBeVisible();
      await acknowledge.click();
      await expect(ticket.getByText(/The decision note is in the comments/)).toBeVisible();
    }
    await moveTo(page, key, 'Approved');

    const app = await findRegister(page);
    const waiting = app.getByRole('region', { name: /Approved deals waiting to apply/ });
    await expect(waiting.getByText('$104,000.00 owed to 3 customers')).toBeVisible();
    await page.screenshot({ path: 'test-results/register-waiting.png' });
    await waiting.getByRole('button', { name: 'Apply to register' }).click();
    await waiting.getByRole('group', { name: 'Confirm apply' }).getByRole('button', { name: 'Apply to register' }).click();
    const applied = app.getByRole('region', { name: 'Applied deals' });
    await expect(applied.getByRole('button', { name: 'Undo apply' })).toBeVisible();
    await page.screenshot({ path: 'test-results/register-applied.png' });

    await openCustomer(app, 'Brightwater Logistics');
    const owed = app.getByRole('region', { name: 'Owed from approved deals' });
    await expect(owed.getByText(/Matched to \$420\.00/)).toBeVisible();
    await page.screenshot({ path: 'test-results/register-owed.png' });

    await app.getByRole('navigation').getByRole('button', { name: 'Customers' }).click();
    await applied.getByRole('button', { name: 'Undo apply' }).click();
    await applied.getByRole('group', { name: 'Confirm undo' }).getByRole('button', { name: 'Undo apply' }).click();
    await expect(waiting.getByRole('button', { name: 'Apply to register' })).toBeVisible();
    await expect(app.getByText('12 of 12 customers')).toBeVisible();
    await moveTo(page, key, 'To Do');
    expect(tab.errors).toEqual([]);
  } finally {
    await tab.close();
  }
});
