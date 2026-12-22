import { expect, test, type Page } from '@playwright/test';
import { findDemoTicket, openTab, openTicket } from './helpers/chrome';

/** Moves the ticket the way Jira does and gives back the refusal, or null when it moved. */
async function moveTo(page: Page, key: string, status: string): Promise<string | null> {
  return page.evaluate(async ([issue, name]) => {
    const url = `/rest/api/3/issue/${issue}/transitions`;
    const { transitions } = (await (await fetch(url)).json()) as { transitions: { id: string; to: { name: string } }[] };
    const move = transitions.find((t) => t.to.name === name);
    if (!move) return `No way to ${name}`;
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transition: { id: move.id } }) });
    return response.status === 204 ? null : ((await response.json()) as { errorMessages: string[] }).errorMessages.join(' ');
  }, [key, status] as const);
}

const countNotes = (page: Page, key: string): Promise<number> =>
  page.evaluate(async (issue) => {
    const { comments } = (await (await fetch(`/rest/api/3/issue/${issue}/comment?maxResults=100`)).json()) as { comments: { body: unknown }[] };
    return comments.filter((c) => JSON.stringify(c.body).includes('Discount Echo decision note')).length;
  }, key);

test('Jira refuses the approval until a finance approver acknowledges the cost', async () => {
  const tab = await openTab('owner');
  const { page } = tab;
  try {
    const key = await findDemoTicket(page);
    const app = await openTicket(page, key);
    await expect(app.getByText(/Owed back: \$104,000\.00 to 3 customers/).first()).toBeVisible();

    // A new seat count makes sure no earlier acknowledgement counts.
    const seats = app.getByRole('textbox', { name: 'Seats, exact value' });
    const next = String(400 + (Date.now() % 90) + 1);
    await seats.fill(next);
    await seats.press('Tab');
    await app.getByRole('button', { name: 'Save terms' }).click();
    await expect(app.getByRole('button', { name: 'Save terms' })).toBeDisabled({ timeout: 20_000 });
    const before = await countNotes(page, key);

    const refusal = await moveTo(page, key, 'Approved');
    expect(refusal).toContain('Discount Echo: $104,000.00 is owed to 3 customers. A finance approver must acknowledge it on this ticket first.');

    await app.getByRole('button', { name: 'Acknowledge cost' }).click();
    await expect(app.getByRole('group', { name: 'Confirm acknowledgement' })).toBeVisible();
    await app.getByRole('button', { name: 'Acknowledge cost' }).click();
    await expect(app.getByText(/Acknowledged/).first()).toBeVisible();
    await page.screenshot({ path: 'test-results/acknowledged.png' });
    expect(await countNotes(page, key)).toBe(before + 1);

    expect(await moveTo(page, key, 'Approved')).toBeNull();
    expect(await moveTo(page, key, 'To Do')).toBeNull();
    expect(tab.errors).toEqual([]);
  } finally {
    await tab.close();
  }
});
