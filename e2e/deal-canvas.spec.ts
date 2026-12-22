import { expect, test } from '@playwright/test';
import { findDemoTicket, openTab, openTicket } from './helpers/chrome';

test('the demo deal shows who is owed and follows the sliders', async () => {
  const tab = await openTab('owner');
  try {
    const app = await openTicket(tab.page, await findDemoTicket(tab.page));
    await expect(app.getByText(/Owed back: \$104,000\.00 to 3 customers/).first()).toBeVisible();
    await tab.page.screenshot({ path: 'test-results/canvas.png' });

    const term = app.getByRole('slider', { name: /Term/ });
    await term.focus();
    await tab.page.keyboard.press('ArrowRight');
    await expect(app.getByText(/Owed back: \$95,000\.00 to 2 customers/).first()).toBeVisible();
    await tab.page.keyboard.press('ArrowLeft');

    await app.getByRole('button', { name: /Brightwater Logistics, Owed/ }).focus();
    await tab.page.keyboard.press('Enter');
    const drawer = app.getByRole('dialog');
    await expect(drawer.getByText(/\(\$480\.00 - \$420\.00\) x 500 x 22 \/ 12 = \$55,000\.00/)).toBeVisible();
    await tab.page.screenshot({ path: 'test-results/drawer.png' });
    await tab.page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    await app.getByRole('button', { name: 'Use lowest safe price' }).click();
    await expect(app.getByText('Nothing owed at these terms').first()).toBeVisible();
    expect(tab.errors).toEqual([]);
  } finally {
    await tab.close();
  }
});
