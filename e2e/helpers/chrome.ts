import { chromium, type Browser, type Frame, type Page } from '@playwright/test';

export const SITE = 'https://one-atlas-wwij.atlassian.net';
export const PROJECT = 'DEAL';
const APP_ID = '16777873-19f3-47a9-8fac-377b4cf80f13';
const PORTS = { owner: 9464, second: 9465 } as const;

export interface Tab {
  browser: Browser;
  page: Page;
  /** Errors logged by the app itself or by the browser's content rules. */
  errors: string[];
  close(): Promise<void>;
}

/** Opens one new tab in the running, signed-in Chrome and closes only that tab afterwards. */
export async function openTab(account: keyof typeof PORTS = 'owner'): Promise<Tab> {
  const browser = await chromium.connectOverCDP(`ws://127.0.0.1:${PORTS[account]}`, { timeout: 60_000 });
  const page = await browser.contexts()[0]!.newPage();
  const errors: string[] = [];
  page.on('console', (message) => {
    const fromApp = /atlassian-dev\.net/.test(message.location()?.url ?? '');
    if (message.type() === 'error' && (fromApp || /content security policy/i.test(message.text()))) errors.push(message.text().slice(0, 300));
  });
  return {
    browser, page, errors,
    close: async () => {
      await page.close();
      await browser.close();
    },
  };
}

/** Jira mounts the app only near the viewport, and hides it in the apps menu on a new ticket. */
export async function findApp(page: Page): Promise<Frame> {
  const find = (): Frame | undefined => page.frames().find((f) => f !== page.mainFrame() && f.url().includes(APP_ID));
  const started = Date.now();
  let opened = false;
  while (Date.now() - started < 45_000) {
    const frame = find();
    if (frame && (await frame.locator('#root > *').count().catch(() => 0)) > 0) return frame;
    await page.getByRole('heading', { name: 'Discount Echo' }).first().scrollIntoViewIfNeeded({ timeout: 500 }).catch(() => {});
    if (!frame && !opened && Date.now() - started > 6_000) {
      const menu = page.locator('[data-testid="issue-view-foundation.quick-add.quick-add-items-compact.apps-button-dropdown--trigger"]').first();
      if (await menu.isVisible().catch(() => false)) {
        await menu.click();
        await page.getByRole('menuitem', { name: /Discount Echo/ }).first().click({ timeout: 5_000 });
        opened = true;
      }
    }
    await page.waitForTimeout(400);
  }
  throw new Error('Discount Echo did not open on this page.');
}

export async function openTicket(page: Page, key: string): Promise<Frame> {
  await page.bringToFront();
  await page.goto(`${SITE}/browse/${key}`, { waitUntil: 'domcontentloaded' });
  return findApp(page);
}

/** The key of the demo deal ticket, found through Jira itself. */
export async function findDemoTicket(page: Page): Promise<string> {
  await page.goto(`${SITE}/jira/your-work`, { waitUntil: 'domcontentloaded' });
  const key = await page.evaluate(async (project) => {
    const jql = encodeURIComponent(`project = ${project} AND summary ~ "Halden Freight" ORDER BY created DESC`);
    const response = await fetch(`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=1`);
    return ((await response.json()) as { issues?: { key: string }[] }).issues?.[0]?.key ?? null;
  }, PROJECT);
  if (!key) throw new Error('Set up the demo book first.');
  return key;
}
