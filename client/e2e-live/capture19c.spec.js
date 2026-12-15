/* global fetch -- Node 22 test runner and browser-evaluated callbacks */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

import process from 'node:process';

import { expect, test } from '@playwright/test';

import { serveSyntheticMedia } from './syntheticMedia.js';

/**
 * Phase 19C review captures and local timings against the LIVE harness (PHASE19C_CAPTURE=1).
 * Synthetic `*.test` customers and addresses only; password fields stay masked. Screenshots go
 * to artifacts/phase19c/screenshots, recordings to artifacts/phase19c/recordings, timings to
 * artifacts/phase19c/perf.json. Local loopback timings: not a real-world performance claim.
 */
const CONTROL = `http://127.0.0.1:${process.env.AYRA_LIVE_CONTROL_PORT}`;
const ART = '../artifacts/phase19c';
const PASSWORD = 'synthetic commerce passphrase 1';
const control = (path) => fetch(`${CONTROL}${path}`, { method: 'POST' });

test.beforeEach(async ({ page }) => serveSyntheticMedia(page.context()));
test.afterEach(async () => {
  await control('/commerce/outage?on=0');
  await control('/catalogue/variant?variant=synthetic-earrings-07-standard&saleEnabled=true');
});

const shot = (page, name) =>
  page.screenshot({ path: `${ART}/screenshots/${test.info().project.name}-${name}.png` });

async function customer(page, label) {
  const email = `review-${label}-${randomUUID().slice(0, 6)}@ayra-live.test`;
  await control(
    `/customer?email=${encodeURIComponent(email)}&password=${encodeURIComponent(PASSWORD)}`,
  );
  return email;
}
async function signIn(page, email, returnTo = '/account') {
  await page.goto(`/account/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByRole('textbox', { name: /Email/ }).fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  // Mobile keeps the account link in the menu drawer: confirm the session itself.
  await expect(page).toHaveURL((url) => url.pathname === returnTo);
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await (await fetch('/api/v1/auth/session')).json()).data?.customer,
      ),
    )
    .toBeTruthy();
}
async function add(page, slug) {
  await page.goto(`/products/${slug}`);
  await page.getByTestId('add-to-bag').click();
  await expect(page.getByTestId('bag-confirmation')).toBeVisible();
}

test('recording 1 — guest bag merges into the account bag on sign-in', async ({ page }) => {
  const email = await customer(page, 'merge');
  await add(page, 'synthetic-earrings-05');
  await add(page, 'synthetic-earrings-07');
  await page.goto('/bag');
  await shot(page, '01-guest-bag');
  await control('/catalogue/variant?variant=synthetic-earrings-07-standard&saleEnabled=false');
  await signIn(page, email, '/bag');
  await expect(page.getByTestId('merge-notice')).toBeVisible();
  await shot(page, '02-account-bag-after-merge');
});

test('recording 2 — account bag changes, outage and recovery', async ({ page }) => {
  const email = await customer(page, 'bag');
  await signIn(page, email);
  await add(page, 'synthetic-earrings-06');
  await page.goto('/bag');
  await page.getByRole('button', { name: /Increase quantity/ }).click();
  await expect(page.getByTestId('bag-subtotal')).toHaveText('₹2,400');
  await shot(page, '03-account-bag');
  await control('/commerce/outage?on=1');
  await page.reload();
  await expect(page.getByTestId('account-bag-error')).toBeVisible();
  await shot(page, '04-account-bag-outage');
  await control('/commerce/outage?on=0');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('bag-line')).toBeVisible();
});

test('recording 3 — addresses, checkout review with server quote, orders', async ({ page }) => {
  const email = await customer(page, 'checkout');
  const order = await (
    await control(
      `/orders/seed?email=${encodeURIComponent(email)}&variant=synthetic-earrings-06-standard`,
    )
  ).json();
  await signIn(page, email, '/account/addresses');
  await page.getByRole('button', { name: 'Add an Address' }).click();
  await shot(page, '05-address-form');
  await page.getByRole('textbox', { name: /Full name/ }).fill('Review Customer');
  await page.getByRole('textbox', { name: /Mobile/ }).fill('98765 43210');
  await page.getByRole('textbox', { name: /House/ }).fill('7 Synthetic Close');
  await page.getByRole('textbox', { name: /City/ }).fill('Testpur');
  await page.getByRole('combobox', { name: /State/ }).selectOption('Karnataka');
  await page.getByRole('textbox', { name: /PIN code/ }).fill('560001');
  await page.getByRole('checkbox', { name: /confirm this is the delivery address/i }).check();
  await page.getByRole('button', { name: 'Save Address' }).click();
  await expect(page.getByTestId('address-card')).toBeVisible();
  await shot(page, '06-addresses');

  await add(page, 'synthetic-earrings-06');
  await page.goto('/checkout');
  await expect(page.getByRole('textbox', { name: /House/ })).toHaveValue('7 Synthetic Close');
  await page.getByRole('textbox', { name: /Email/ }).fill(email);
  await shot(page, '07-checkout-saved-address');
  await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
  await page.getByRole('button', { name: 'Continue to Payment' }).click();
  await page.getByRole('button', { name: 'Continue to Review' }).click();
  await expect(page.getByTestId('checkout-quote')).toBeVisible();
  await page.getByTestId('checkout-quote').scrollIntoViewIfNeeded();
  await shot(page, '08-checkout-review-quote');

  await page.goto('/account/orders');
  await expect(page.getByTestId('order-row')).toBeVisible();
  await shot(page, '09-orders');
  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByTestId('order-detail')).toBeVisible();
  await shot(page, '10-order-detail');
});

test.describe('timings', () => {
  // Timed contexts come from `browser.newContext()`, which records no video.
  test('local commerce timings (median of 5)', async ({ page, browser }, info) => {
    test.skip(info.project.name !== 'live-desktop', 'Measured once.');
    test.setTimeout(240_000);
    const email = await customer(page, 'perf');
    await signIn(page, email);
    await add(page, 'synthetic-earrings-06');
    const state = await page.context().storageState();
    const results = {};
    const measure = async (name, run) => {
      const runs = [];
      for (let i = 0; i < 5; i += 1) {
        const context = await browser.newContext({
          storageState: state,
          viewport: { width: 1440, height: 900 },
        });
        await serveSyntheticMedia(context);
        const p = await context.newPage();
        let api = 0;
        p.on('requestfinished', (request) => {
          if (request.url().includes('/api/v1/')) api += 1;
        });
        const ms = await run(p);
        runs.push({ ms, api });
        await context.close();
      }
      runs.sort((a, b) => a.ms - b.ms);
      results[name] = {
        medianMs: runs[2].ms,
        minMs: runs[0].ms,
        maxMs: runs[4].ms,
        apiRequests: runs[2].api,
      };
    };
    const timed = async (p, go, ready) => {
      const t0 = Date.now();
      await go();
      await ready.waitFor();
      return Date.now() - t0;
    };
    await measure('account bag page (cold load)', (p) =>
      timed(p, () => p.goto('/bag'), p.getByTestId('bag-line')),
    );
    await measure('account wishlist page (cold load)', (p) =>
      timed(
        p,
        () => p.goto('/wishlist'),
        p.getByTestId('empty-wishlist').or(p.getByText('Pieces You Love.')),
      ),
    );
    await measure('addresses page (cold load)', (p) =>
      timed(
        p,
        () => p.goto('/account/addresses'),
        p.getByTestId('addresses-empty').or(p.getByTestId('address-card').first()),
      ),
    );
    await measure('orders page (cold load)', (p) =>
      timed(
        p,
        () => p.goto('/account/orders'),
        p.getByTestId('orders-empty').or(p.getByTestId('order-row').first()),
      ),
    );
    await measure('quantity change round trip (warm)', async (p) => {
      await p.goto('/bag');
      await p.getByTestId('bag-line').waitFor();
      const before = await p.getByTestId('bag-subtotal').textContent();
      const t0 = Date.now();
      await p.getByRole('button', { name: /Increase quantity/ }).click();
      await expect(p.getByTestId('bag-subtotal')).not.toHaveText(before);
      const ms = Date.now() - t0;
      await p.getByRole('button', { name: /Decrease quantity/ }).click();
      await expect(p.getByTestId('bag-subtotal')).toHaveText(before);
      return ms;
    });
    await measure('listing /shop/rings (signed in, regression check)', (p) =>
      timed(
        p,
        () => p.goto('/shop/rings'),
        p.getByTestId('listing-result-count').getByText('Showing 12 of 14'),
      ),
    );
    await measure('product page (signed in, regression check)', (p) =>
      timed(p, () => p.goto('/products/synthetic-ring-01'), p.getByTestId('add-to-bag')),
    );
    await mkdir(ART, { recursive: true });
    await writeFile(`${ART}/perf.json`, `${JSON.stringify(results, null, 2)}\n`);
  });
});
