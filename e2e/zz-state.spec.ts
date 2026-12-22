import { test } from '@playwright/test';
import { openTab } from './helpers/chrome';
import { findRegister } from './helpers/register';

test('state', async () => {
  const tab = await openTab('owner');
  try {
    const app = await findRegister(tab.page);
    await app.getByRole('table').waitFor();
    console.log((await app.locator('body').innerText()).slice(0, 1500));
    await app.getByRole('navigation').getByRole('button', { name: 'Settings' }).click();
    console.log(await app.locator('dl').innerText());
  } finally {
    await tab.close();
  }
});
