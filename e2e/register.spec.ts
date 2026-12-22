import { expect, test, type Frame } from '@playwright/test';
import { findDemoTicket, openTab, openTicket } from './helpers/chrome';
import { findRegister, openCustomer } from './helpers/register';

const NAME = 'Juniper Rail';
const APPROVER = 'Alex Moreau';

async function removeCustomer(app: Frame): Promise<void> {
  await openCustomer(app, NAME);
  await app.getByRole('button', { name: 'Remove', exact: true }).click();
  await app.getByRole('region', { name: `Remove ${NAME}?` }).getByRole('button', { name: 'Remove' }).click();
  await expect(app.getByText(/of 12 customers/)).toBeVisible();
}

test('a promise added by hand reaches the open deal it previewed', async () => {
  test.setTimeout(150_000);
  const tab = await openTab('owner');
  const { page } = tab;
  let app = await findRegister(page);
  try {
    await expect(app.getByText('12 of 12 customers')).toBeVisible();
    await app.getByLabel('Segment').selectOption('SMB');
    await expect(app.getByText('1 of 12 customers')).toBeVisible();
    await app.getByLabel('Segment').selectOption('');

    await app.getByRole('button', { name: 'Add customer' }).click();
    await app.getByLabel('Name', { exact: true }).fill('Quill Studio');
    await app.getByRole('button', { name: 'Save' }).click();
    await expect(app.getByText('A customer with this name is already in the register.')).toBeVisible();
    await app.getByLabel('Name', { exact: true }).fill(NAME);
    await app.getByLabel('Region').selectOption('EMEA');
    await app.getByLabel('Account owner').fill('Ida Holm');
    await app.getByRole('button', { name: 'Save' }).click();

    await expect(app.getByRole('heading', { name: NAME })).toBeVisible();
    await app.getByRole('button', { name: 'Add contract' }).click();
    await app.getByLabel('Seats', { exact: true }).fill('200');
    await app.getByLabel('Term in months').fill('24');
    await app.getByLabel('Period 1 price per seat').fill('500.00');
    const signed = new Date();
    signed.setUTCDate(1);
    signed.setUTCFullYear(signed.getUTCFullYear() - 1);
    await app.getByLabel('Signed on').fill(signed.toISOString().slice(0, 10));
    await app.getByRole('button', { name: 'Save' }).click();

    await app.getByRole('button', { name: 'Add promise' }).click();
    await app.getByRole('checkbox', { name: 'Enterprise' }).check();
    await app.getByRole('checkbox', { name: 'EMEA' }).check();
    await app.getByRole('checkbox', { name: 'Core' }).check();
    const preview = app.getByRole('region', { name: 'Open deals this would hit' });
    await expect(preview.locator('.de-money').first()).toBeVisible();
    await page.screenshot({ path: 'test-results/promise-preview.png' });
    const demo = preview.getByRole('listitem').filter({ hasText: 'Renewal: Halden Freight' }).first();
    const amount = await demo.locator('.de-money').innerText();
    await app.getByRole('button', { name: 'Save promise' }).click();
    await expect(app.getByText('Promise saved')).toBeVisible();

    const panel = await openTicket(page, await findDemoTicket(page));
    await expect(panel.getByRole('button', { name: new RegExp(`${NAME}, Owed`) })).toHaveAccessibleName(new RegExp(amount.replace(/[$.]/g, '\\$&')));
    app = await findRegister(page);
    await removeCustomer(app);
    // The browser logs this about any page inside a frame that has not been clicked yet.
    expect(tab.errors.filter((e) => !e.includes('focus-without-user-activation'))).toEqual([]);
  } finally {
    app = await findRegister(page);
    if (await app.getByRole('button', { name: NAME, exact: true }).isVisible()) await removeCustomer(app);
    await tab.close();
  }
});

test('settings add and remove a finance approver', async () => {
  const tab = await openTab('owner');
  const app = await findRegister(tab.page);
  const remove = app.getByRole('button', { name: `Remove ${APPROVER}` });
  try {
    await app.getByRole('button', { name: 'Settings' }).click();
    await app.getByRole('button', { name: 'Edit' }).click();
    await app.getByLabel('Add a person').fill('Alex');
    await app.getByRole('button', { name: `Add ${APPROVER}` }).click();
    await expect(remove).toBeVisible();
    await remove.click();
    await expect(remove).toBeHidden();
    await app.getByRole('button', { name: 'Save' }).click();
    await expect(app.getByText('Settings saved')).toBeVisible();
  } finally {
    if (await remove.isVisible()) await remove.click();
    await tab.close();
  }
});

test('someone who cannot administer the space can only look', async () => {
  const tab = await openTab('second');
  try {
    const app = await findRegister(tab.page);
    await expect(app.getByText('You can view the register.', { exact: false })).toBeVisible();
    await expect(app.getByRole('button', { name: 'Settings' })).toHaveCount(0);
    await openCustomer(app, 'Brightwater Logistics');
    await expect(app.getByText('Promises').first()).toBeVisible();
    await expect(app.getByRole('button', { name: /^(Edit|Remove|Add)/ })).toHaveCount(0);
  } finally {
    await tab.close();
  }
});
