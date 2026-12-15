/**
 * Phase 12 visual deliverables and interaction recordings (`CAPTURE=1` only).
 * Output: frontend/artifacts/phase12/ (git-ignored).
 */
import { renameSync, rmSync } from 'node:fs';

import { expect, test } from './fixtures.js';

const OUT = 'artifacts/phase12';
const LINES = [
  {
    productId: 'demo-ring-01',
    variantId: 'demo-ring-01--yellow-gold--12',
    options: {},
    quantity: 2,
    addedAt: 1,
  },
  {
    productId: 'demo-earrings-01',
    variantId: 'demo-earrings-01--white-gold',
    options: {},
    quantity: 1,
    addedAt: 2,
  },
];

test.skip(process.env.CAPTURE !== '1', 'Set CAPTURE=1 to capture Phase 12 screenshots.');
test.beforeEach(({ page }, info) => {
  void page;
  test.skip(info.project.name !== 'desktop-1440', 'Captures run once, in desktop-1440.');
});

async function context(browser, baseURL, viewport, recordDir) {
  const ctx = await browser.newContext({
    baseURL,
    viewport,
    ...(recordDir ? { recordVideo: { dir: recordDir, size: viewport } } : {}),
  });
  await ctx.addInitScript((lines) => {
    window.sessionStorage.setItem('storefront:opening-seen', '1');
    if (window.sessionStorage.getItem('capture-seeded')) return;
    window.sessionStorage.setItem('capture-seeded', '1');
    window.localStorage.setItem('ayra:bag:v2', JSON.stringify({ version: 2, lines }));
  }, LINES);
  return ctx;
}

async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

async function fillDetails(page) {
  const manual = page.getByRole('button', { name: 'Enter address manually' });
  if (await manual.isVisible()) await manual.click();
  await page.getByRole('textbox', { name: /Full name/ }).fill('Test Customer');
  await page.getByRole('textbox', { name: /Email/ }).fill('test@example.com');
  await page.getByRole('textbox', { name: /Mobile number/ }).fill('98765 43210');
  await page.getByRole('textbox', { name: /House/ }).fill('12 Test Street');
  await page.getByRole('textbox', { name: /City/ }).fill('Bengaluru');
  await page.getByRole('combobox', { name: /State/ }).selectOption('Karnataka');
  await page.getByRole('textbox', { name: /PIN code/ }).fill('560001');
}

test('Phase 12 screenshots', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  rmSync(OUT, { recursive: true, force: true });
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 390, height: 844 }],
  ]) {
    const ctx = await context(browser, baseURL, viewport);
    const page = await ctx.newPage();
    const shot = (name, full = false) =>
      page.screenshot({ path: `${OUT}/${label}-${name}.png`, fullPage: full });
    await page.goto('/checkout');
    await settle(page);
    await shot('01-checkout-details');
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.waitForTimeout(400);
    await shot('02-checkout-errors');
    await fillDetails(page);
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.waitForTimeout(400);
    await shot('03-checkout-delivery');
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await page.waitForTimeout(400);
    await shot('04-checkout-payment');
    await page.getByRole('button', { name: 'Continue to Review' }).click();
    await page.waitForTimeout(400);
    await shot('05-checkout-review', true);
    for (const [name, path] of [
      ['06-account-overview', '/account'],
      ['07-account-profile', '/account/profile'],
      ['08-account-addresses', '/account/addresses'],
      ['09-account-orders', '/account/orders'],
      ['10-sign-in', '/account/sign-in'],
      ['11-register', '/account/register'],
      ['12-forgot-password', '/account/forgot-password'],
      ['13-reset-password', '/account/reset-password'],
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settle(page);
      await shot(name);
    }
    await ctx.close();
  }
});

test('Phase 12 interaction recordings', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  for (const [name, viewport] of [
    ['desktop-interaction', { width: 1440, height: 900 }],
    ['mobile-interaction', { width: 390, height: 844 }],
  ]) {
    const dir = `${OUT}/video-tmp-${name}`;
    const ctx = await context(browser, baseURL, viewport, dir);
    const page = await ctx.newPage();
    await page.goto('/bag');
    await settle(page);
    await page.getByRole('link', { name: 'Proceed to Checkout' }).click();
    await settle(page);
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.waitForTimeout(900);
    await fillDetails(page);
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Continue to Review' }).click();
    await page.waitForTimeout(1500);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(1200);
    await page.goto('/account/sign-in');
    await settle(page);
    await page.getByRole('textbox', { name: /Email/ }).fill('test@example.com');
    await page.getByLabel(/^Password/).fill('example-password');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForTimeout(1500);
    const video = page.video();
    await ctx.close();
    renameSync(await video.path(), `${OUT}/${name}.webm`);
    rmSync(dir, { recursive: true, force: true });
  }
});
