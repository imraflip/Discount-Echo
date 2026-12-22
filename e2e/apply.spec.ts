import { expect, test, type Page } from '@playwright/test';
import { findDemoTicket, openTab, openTicket } from './helpers/chrome';

async function moveTo(page: Page, key: string, status: string): Promise<void> {
  await page.evaluate(async ([issue, name]) => {
    const url = `/rest/api/3/issue/${issue}/transitions`;
    const { transitions } = (await (await fetch(url)).json()) as { transitions: { id: string; to: { name: string } }[] };
    const move = transitions.find((t) => t.to.name === name);
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transition: { id: move?.id } }) });
    if (response.status !== 204) throw new Error(`Jira refused the move to ${name}`);
  }, [key, status] as const);
}

test('applies the approved demo deal and undoes it', async () => {
  test.setTimeout(150_000);
  const tab = await openTab('owner');
  const { page } = tab;
  try {
    const key = await findDemoTicket(page);
    let app = await openTicket(page, key);
    const acknowledge = app.getByRole('button', { name: 'Acknowledge cost' });
    await expect(app.getByText(/Owed back: \$104,000\.00 to 3 customers/).first()).toBeVisible();
    if (await acknowledge.isEnabled().catch(() => false)) {
      await acknowledge.click();
      await expect(app.getByRole('group', { name: 'Confirm acknowledgement' })).toBeVisible();
      await acknowledge.click();
      await expect(app.getByText(/The decision note is in the comments/)).toBeVisible();
    }
    await moveTo(page, key, 'Approved');

    app = await openTicket(page, key);
    const card = app.getByRole('region', { name: 'Register' });
    await expect(card.getByText('$480.00 to $420.00')).toBeVisible();
    // The panel is still resizing when the card first appears, so the first click can be lost.
    await expect(async () => {
      await card.getByRole('button', { name: 'Apply to register' }).first().click();
      await expect(card.getByRole('group', { name: 'Confirm apply' })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    // A double click must apply once.
    await card.getByRole('group', { name: 'Confirm apply' }).getByRole('button', { name: 'Apply to register' }).dblclick();
    await expect(card.getByText('Applied to the register')).toBeVisible();
    await expect(app.getByText('Nothing owed at these terms').first()).toBeVisible();
    await page.screenshot({ path: 'test-results/applied.png' });

    // Undo with the keyboard alone.
    await card.getByRole('button', { name: 'Undo apply' }).focus();
    await page.keyboard.press('Enter');
    await card.getByRole('group', { name: 'Confirm undo' }).getByRole('button', { name: 'Undo apply' }).focus();
    await page.keyboard.press('Enter');
    await expect(app.getByText(/Owed back: \$104,000\.00 to 3 customers/).first()).toBeVisible();
    await moveTo(page, key, 'To Do');
    expect(tab.errors).toEqual([]);
  } finally {
    await tab.close();
  }
});
