/* global document, fetch, window -- browser-evaluated callbacks and the Node test runner */
import { randomUUID } from 'node:crypto';

import process from 'node:process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { serveSyntheticMedia } from './syntheticMedia.js';

/**
 * Phase 19C LIVE responsive and accessibility checks for the signed-in commerce surfaces on real
 * Phase 17 data (no API mocks): account bag, wishlist, addresses (list and form), orders (list
 * and detail), checkout details and the Review step with the server quote, and the outage state.
 */
const CONTROL = `http://127.0.0.1:${process.env.AYRA_LIVE_CONTROL_PORT}`;
const PASSWORD = 'synthetic commerce passphrase 1';
const WIDTHS = [320, 375, 390, 430, 480, 768, 1024, 1280, 1440, 1920];
const AXE_WIDTHS = [390, 768, 1440];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'];
const VARIANT = 'synthetic-earrings-06-standard';
const control = (path) => fetch(`${CONTROL}${path}`, { method: 'POST' });

let orderId;
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'live-desktop', 'Widths are set explicitly; one run is enough.');
  await serveSyntheticMedia(page.context());
  const email = `p19c-a11y-${randomUUID().slice(0, 8)}@ayra-live.test`;
  await control(
    `/customer?email=${encodeURIComponent(email)}&password=${encodeURIComponent(PASSWORD)}`,
  );
  orderId = (
    await (
      await control(`/orders/seed?email=${encodeURIComponent(email)}&variant=${VARIANT}`)
    ).json()
  ).id;
  await page.goto('/account/sign-in');
  await page.getByRole('textbox', { name: /Email/ }).fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Account, signed in' }).first()).toBeVisible();
  await page.evaluate(async (variantId) => {
    const json = { 'Content-Type': 'application/json' };
    await fetch('/api/v1/me/cart/items', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ productId: 'synthetic-earrings-06', variantId, quantity: 2 }),
    });
    await fetch('/api/v1/me/wishlist/items/synthetic-ring-01', { method: 'PUT' });
    await fetch('/api/v1/me/addresses', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        fullName: 'Synthetic Customer',
        mobile: '9876543210',
        line1: '5 Synthetic Boulevard with a deliberately long street name for wrapping',
        city: 'Testpur',
        state: 'Karnataka',
        pinCode: '560001',
        country: 'IN',
      }),
    });
  }, VARIANT);
});
test.afterEach(() => control('/commerce/outage?on=0'));

async function reviewStep(page) {
  await page.goto('/checkout');
  await expect(page.getByRole('textbox', { name: /House/ })).toHaveValue(/Synthetic/);
  await page.getByRole('textbox', { name: /Email/ }).fill('a11y@ayra-live.test');
  await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
  await page.getByRole('button', { name: 'Continue to Payment' }).click();
  await page.getByRole('button', { name: 'Continue to Review' }).click();
  return page.getByTestId('checkout-quote');
}

const VIEWS = [
  { name: 'bag', open: (page) => page.goto('/bag').then(() => page.getByTestId('bag-line')) },
  {
    name: 'wishlist',
    open: (page) => page.goto('/wishlist').then(() => page.getByText('Synthetic Ring 01')),
  },
  {
    name: 'addresses',
    open: (page) => page.goto('/account/addresses').then(() => page.getByTestId('address-card')),
  },
  {
    name: 'address form',
    open: async (page) => {
      await page.goto('/account/addresses');
      await page.getByRole('button', { name: 'Add an Address' }).click();
      return page.getByTestId('address-form');
    },
  },
  {
    name: 'orders',
    open: (page) => page.goto('/account/orders').then(() => page.getByTestId('order-row')),
  },
  {
    name: 'order detail',
    open: (page) =>
      page.goto(`/account/orders/${orderId}`).then(() => page.getByTestId('order-detail')),
  },
  { name: 'checkout review', open: reviewStep },
  {
    name: 'outage',
    open: async (page) => {
      await control('/commerce/outage?on=1');
      await page.goto('/bag');
      return page.getByTestId('account-bag-error');
    },
    after: () => control('/commerce/outage?on=0'),
  },
];

async function settle(page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => {})),
    ),
  );
}
const noOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('commerce surfaces fit all ten widths without horizontal overflow', async ({ page }) => {
  test.setTimeout(300_000);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of VIEWS) {
      await expect((await view.open(page)).first()).toBeVisible();
      expect(await noOverflow(page), `${view.name} at ${width}`).toBe(true);
      await view.after?.();
    }
  }
});

test('commerce surfaces pass axe once loaded', async ({ page }) => {
  test.setTimeout(300_000);
  for (const width of AXE_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of VIEWS) {
      await expect((await view.open(page)).first()).toBeVisible();
      await settle(page);
      const scan = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(scan.violations, `${view.name} at ${width}`).toEqual([]);
      await view.after?.();
    }
  }
});
