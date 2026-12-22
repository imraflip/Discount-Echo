import type { Frame, Page } from '@playwright/test';
import { findApp, PROJECT, SITE } from './chrome';

/** Opens the register the way a person does: the Discount Echo tab of the space, or the More menu when it does not fit. */
export async function findRegister(page: Page): Promise<Frame> {
  await page.bringToFront();
  await page.goto(`${SITE}/jira/core/projects/${PROJECT}/board`, { waitUntil: 'domcontentloaded' });
  const more = page.getByTestId('navigation-kit-ui-tab-list.ui.more-trigger.more-tab');
  const tab = page.locator('a[href*="16777873-19f3-47a9-8fac-377b4cf80f13"]').first();
  await more.or(tab).first().waitFor({ timeout: 30_000 });
  // The tabs settle after a moment: the app either gets its own tab or sits in the More menu.
  await tab.waitFor({ timeout: 4_000 }).catch(() => {});
  const href = (await tab.count()) > 0 ? await tab.getAttribute('href') : null;
  if (href) {
    await page.goto(new URL(href, SITE).href, { waitUntil: 'domcontentloaded' });
  } else {
    await more.click();
    await page.locator('[role=menu],[role=dialog],[data-testid*=more]').getByText(/Discount Echo/).first().click();
  }
  const app = await findApp(page);
  await app.getByRole('navigation', { name: 'Discount Echo' }).waitFor({ timeout: 20_000 });
  return app;
}

/** Opens one customer from the list. */
export async function openCustomer(app: Frame, name: string): Promise<void> {
  await app.getByRole('navigation').getByRole('button', { name: 'Customers' }).click();
  await app.getByRole('button', { name, exact: true }).click();
  await app.getByRole('heading', { name, exact: true }).waitFor();
}
