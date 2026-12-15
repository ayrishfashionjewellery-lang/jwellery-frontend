/* global fetch, document, window -- Node 22 test runner and browser-evaluated callbacks */
import { randomUUID } from 'node:crypto';

import process from 'node:process';

import { expect, test as base } from '@playwright/test';

import { serveSyntheticMedia } from './syntheticMedia.js';

/**
 * Phase 19C LIVE customer commerce: the built storefront → vite preview proxy → the real Phase 17
 * routes on a disposable single-member replica set (`harness.mjs`). No API mocks. No sandbox
 * policy is configured, so order placement is unavailable exactly as in production.
 * Customers, emails and addresses are synthetic (`*.test`).
 */
const CONTROL = `http://127.0.0.1:${process.env.AYRA_LIVE_CONTROL_PORT}`;
const PASSWORD = 'synthetic commerce passphrase 1';

const EARRINGS = (n) => ({
  slug: `synthetic-earrings-0${n}`,
  productId: `synthetic-earrings-0${n}`,
  variantId: `synthetic-earrings-0${n}-standard`,
  pricePaise: 90000 + n * 5000,
});
const E5 = EARRINGS(5);
const E6 = EARRINGS(6);
const E7 = EARRINGS(7);
const E8 = EARRINGS(8);

/** Expected API refusals appear as Chrome "Failed to load resource" console lines. */
const test = base.extend({
  browserErrors: [
    async ({ page }, use) => {
      await serveSyntheticMedia(page.context());
      const errors = [];
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        const text = message.text();
        if (
          /Failed to load resource: the server responded with a status of (4\d\d|503)/.test(text)
        ) {
          return;
        }
        if (/net::ERR_FAILED|Failed to fetch/.test(text)) return; // deliberate aborts
        errors.push(text);
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

test.beforeEach(({ page: _page }, info) => {
  test.skip(info.project.name !== 'live-desktop', 'Commerce flows run once (desktop project).');
});

const control = (path) => fetch(`${CONTROL}${path}`, { method: 'POST' });
test.afterEach(async () => {
  await control('/clock?offsetMs=0');
  await control('/commerce/outage?on=0');
  for (const item of [E5, E6, E7, E8]) {
    await control(`/catalogue/price?variant=${item.variantId}&paise=${item.pricePaise}`);
    await control(`/catalogue/stock?variant=${item.variantId}&stock=5`);
    await control(`/catalogue/variant?variant=${item.variantId}&saleEnabled=true&status=active`);
  }
});

async function customer(label) {
  const email = `p19c-${label}-${randomUUID().slice(0, 8)}@ayra-live.test`;
  const response = await control(
    `/customer?email=${encodeURIComponent(email)}&password=${encodeURIComponent(PASSWORD)}`,
  );
  expect(response.status).toBe(200);
  return email;
}

async function signIn(page, email, returnTo = '/account') {
  await page.goto(`/account/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByRole('textbox', { name: /Email/ }).fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === returnTo);
  await expect(page.getByRole('link', { name: 'Account, signed in' }).first()).toBeVisible();
}

async function signOut(page) {
  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
}

/** The authoritative account bag, read with the page's own session cookie. */
const serverCart = (page) =>
  page.evaluate(async () => (await (await fetch('/api/v1/me/cart')).json()).data?.cart);
const serverWishlist = (page) =>
  page.evaluate(async () => (await (await fetch('/api/v1/me/wishlist')).json()).data?.wishlist);
const deviceBag = (page) =>
  page.evaluate(
    () => JSON.parse(window.localStorage.getItem('ayra:bag:v2') ?? 'null')?.lines ?? [],
  );
const allStorage = (page) =>
  page.evaluate(() => JSON.stringify({ ...window.localStorage, ...window.sessionStorage }));

async function addFromProductPage(page, item) {
  await page.goto(`/products/${item.slug}`);
  await page.getByTestId('add-to-bag').click();
  await expect(page.getByTestId('bag-confirmation')).toBeVisible();
}

test.describe('LIVE: account bag', () => {
  test('signed-in add, quantity and remove are server-authoritative and persist', async ({
    page,
  }) => {
    const email = await customer('bag');
    await signIn(page, email);
    await addFromProductPage(page, E6);
    await expect(page.getByTestId('bag-confirmation')).toContainText('Added to your bag');
    expect((await serverCart(page)).lines).toEqual([
      expect.objectContaining({ variantId: E6.variantId, quantity: 1, unitPricePaise: 120000 }),
    ]);
    // The account bag is never written to the device bag.
    expect(await deviceBag(page)).toEqual([]);

    await page.goto('/bag');
    await expect(page.getByTestId('bag-line')).toHaveCount(1);
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹1,200');
    await expect(page.getByText('Prices checked with your account bag.')).toBeVisible();
    await page.getByRole('button', { name: /Increase quantity/ }).click();
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹2,400');
    expect((await serverCart(page)).lines[0].quantity).toBe(2);
    await page.reload();
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹2,400');
    await page.getByRole('button', { name: /^Remove:/ }).click();
    await expect(page.getByTestId('empty-bag')).toBeVisible();
    expect((await serverCart(page)).lines).toEqual([]);
  });

  test('the account bag follows the customer to another device and leaves on sign-out', async ({
    page,
    browser,
  }) => {
    const email = await customer('devices');
    await signIn(page, email);
    await addFromProductPage(page, E7);

    const other = await browser.newContext();
    await serveSyntheticMedia(other);
    const second = await other.newPage();
    await signIn(second, email, '/bag');
    await expect(second.getByTestId('bag-line')).toHaveCount(1);
    await expect(second.getByTestId('bag-subtotal')).toHaveText('₹1,250');
    await other.close();

    await signOut(page);
    await page.goto('/bag');
    await expect(page.getByTestId('empty-bag')).toBeVisible();
    expect(await allStorage(page)).not.toContain(E7.variantId);
  });

  test('customer B never sees customer A’s bag or wishlist in the same browser', async ({
    page,
  }) => {
    const alice = await customer('alice');
    const bob = await customer('bob');
    await signIn(page, alice);
    await addFromProductPage(page, E5);
    await page.getByTestId('pdp-wishlist').click();
    await expect(page.getByTestId('pdp-wishlist')).toHaveAttribute('aria-pressed', 'true');
    await signOut(page);
    await signIn(page, bob, '/bag');
    await expect(page.getByTestId('empty-bag')).toBeVisible();
    await page.goto('/wishlist');
    await expect(page.getByTestId('empty-wishlist')).toBeVisible();
    expect((await serverCart(page)).lines).toEqual([]);
  });

  test('an outage is shown as unavailable, never as an empty bag, and recovers', async ({
    page,
  }) => {
    const email = await customer('outage');
    await signIn(page, email);
    await addFromProductPage(page, E6);
    await control('/commerce/outage?on=1');
    await page.goto('/bag');
    await expect(page.getByTestId('account-bag-error')).toContainText('has not been emptied');
    await expect(page.getByTestId('empty-bag')).toHaveCount(0);
    await page.goto('/checkout');
    await expect(page.getByTestId('checkout-bag-error')).toBeVisible();
    await control('/commerce/outage?on=0');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('checkout-step-heading')).toBeVisible();
  });

  test('price, stock and availability changes come from the server', async ({ page }) => {
    const email = await customer('changes');
    await signIn(page, email);
    await addFromProductPage(page, E8);
    await page.goto('/bag');
    await page.getByRole('button', { name: /Increase quantity/ }).click();
    // Phase 20B: wait for the server to confirm each step; a click during an update is ignored.
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹2,600');
    await page.getByRole('button', { name: /Increase quantity/ }).click();
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹3,900');

    await control(`/catalogue/price?variant=${E8.variantId}&paise=131050`);
    await page.reload();
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹3,931.50');

    await control(`/catalogue/stock?variant=${E8.variantId}&stock=1`);
    await page.reload();
    await expect(page.getByTestId('bag-line-stock')).toContainText('Only 1 available');
    await expect(page.getByRole('button', { name: 'Proceed to Checkout' })).toBeDisabled();
    await page.getByRole('button', { name: 'Reduce to 1' }).click();
    await expect(page.getByTestId('bag-line-stock')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Proceed to Checkout' })).toBeVisible();

    await control(`/catalogue/variant?variant=${E8.variantId}&saleEnabled=false`);
    await page.reload();
    await expect(page.getByTestId('bag-line')).toHaveAttribute('data-status', 'unavailable');
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹0');
    await expect(page.getByRole('button', { name: 'Proceed to Checkout' })).toBeDisabled();
  });
});

test.describe('LIVE: guest → account merge', () => {
  test('merges the device bag once, keeping only what the server rejected', async ({ page }) => {
    const email = await customer('merge');
    await addFromProductPage(page, E5);
    await addFromProductPage(page, E6);
    await addFromProductPage(page, E6);
    await addFromProductPage(page, E7);
    expect(await deviceBag(page)).toHaveLength(3);
    // E7 becomes unavailable before sign-in: the server rejects it, so it stays on the device.
    await control(`/catalogue/variant?variant=${E7.variantId}&saleEnabled=false`);

    await signIn(page, email, '/bag');
    await expect(page.getByTestId('bag-line')).toHaveCount(2);
    await expect
      .poll(async () => (await deviceBag(page)).map((line) => line.variantId))
      .toEqual([E7.variantId]);
    const lines = (await serverCart(page)).lines;
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ variantId: E5.variantId, quantity: 1 }),
        expect.objectContaining({ variantId: E6.variantId, quantity: 2 }),
      ]),
    );
    await expect(page.getByTestId('merge-notice')).toContainText('could not be added');

    // A plain reload (session restore) never merges again.
    let merges = 0;
    page.on('request', (request) => {
      if (request.url().includes('/me/cart/merge')) merges += 1;
    });
    await page.reload();
    await expect(page.getByTestId('bag-line')).toHaveCount(2);
    expect(merges).toBe(0);
  });

  test('an interrupted merge is retried with the same key and never doubles', async ({ page }) => {
    const email = await customer('retry');
    await addFromProductPage(page, E5);
    const keys = [];
    let first = true;
    await page.route('**/api/v1/me/cart/merge', async (route) => {
      keys.push(route.request().headers()['idempotency-key']);
      if (first) {
        first = false;
        await route.fetch(); // the server applies the merge…
        return route.abort('failed'); // …but the browser never sees the acknowledgement
      }
      return route.continue();
    });
    await signIn(page, email, '/bag');
    await expect.poll(() => keys.length).toBe(2);
    expect(keys[1]).toBe(keys[0]);
    await expect.poll(async () => deviceBag(page)).toEqual([]);
    expect((await serverCart(page)).lines).toEqual([
      expect.objectContaining({ variantId: E5.variantId, quantity: 1 }),
    ]);
  });

  test('merges device wishlist saves into the account wishlist', async ({ page }) => {
    const email = await customer('wish-merge');
    await page.goto(`/products/${E6.slug}`);
    await page.getByTestId('pdp-wishlist').click();
    await signIn(page, email, '/wishlist');
    await expect
      .poll(async () => (await serverWishlist(page)).items.map((item) => item.productId))
      .toEqual([E6.productId]);
    await expect(page.getByText('Synthetic Earrings 06')).toBeVisible();
    expect(
      await page.evaluate(() => window.localStorage.getItem('ayra:wishlist:v2')),
    ).not.toContain(E6.productId);
  });
});

test.describe('LIVE: account wishlist', () => {
  test('saves and removes on the server and persists across devices', async ({ page, browser }) => {
    const email = await customer('wishlist');
    await signIn(page, email);
    await page.goto(`/products/${E5.slug}`);
    await page.getByTestId('pdp-wishlist').click();
    await expect.poll(async () => (await serverWishlist(page)).items.length).toBe(1);

    const other = await browser.newContext();
    await serveSyntheticMedia(other);
    const second = await other.newPage();
    await signIn(second, email, '/wishlist');
    await expect(second.getByText('Synthetic Earrings 05')).toBeVisible();
    await other.close();

    await page.goto('/wishlist');
    await page
      .getByRole('button', { name: /Remove .*Synthetic Earrings 05|Remove from wishlist/ })
      .first()
      .click();
    await expect.poll(async () => (await serverWishlist(page)).items.length).toBe(0);
    await expect(page.getByTestId('empty-wishlist')).toBeVisible();
  });
});

test.describe('LIVE: addresses', () => {
  test('create, edit, make default and delete, never stored in the browser', async ({ page }) => {
    const email = await customer('addresses');
    await signIn(page, email, '/account/addresses');
    await expect(page.getByTestId('addresses-empty')).toBeVisible();

    const fill = async (line1) => {
      await page.getByRole('textbox', { name: /Full name/ }).fill('Synthetic Customer');
      await page.getByRole('textbox', { name: /Mobile/ }).fill('98765 43210');
      await page.getByRole('textbox', { name: /House/ }).fill(line1);
      await page.getByRole('textbox', { name: /City/ }).fill('Testpur');
      await page.getByRole('combobox', { name: /State/ }).selectOption('Karnataka');
      await page.getByRole('textbox', { name: /PIN code/ }).fill('560001');
      await page.getByRole('checkbox', { name: /confirm this is the delivery address/i }).check();
      await page.getByRole('button', { name: 'Save Address' }).click();
    };
    await page.getByRole('button', { name: 'Add an Address' }).click();
    await page.getByRole('button', { name: 'Save Address' }).click();
    await expect(page.getByRole('alert').first()).toBeVisible(); // client format validation
    await fill('1 Synthetic Street');
    await expect(page.getByTestId('address-card')).toHaveCount(1);
    await expect(page.getByTestId('address-card')).toContainText('Default address');

    await page.getByRole('button', { name: 'Add an Address' }).click();
    await fill('2 Synthetic Avenue');
    await expect(page.getByTestId('address-card')).toHaveCount(2);
    await page.getByRole('button', { name: 'Make default: 2 Synthetic Avenue' }).click();
    await expect(
      page.getByTestId('address-card').filter({ hasText: '2 Synthetic Avenue' }),
    ).toContainText('Default address');

    await page.getByRole('button', { name: 'Edit address: 1 Synthetic Street' }).click();
    await page.getByRole('textbox', { name: /City/ }).fill('Newtown');
    await page.getByRole('checkbox', { name: /confirm this is the delivery address/i }).check();
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByTestId('address-card').filter({ hasText: 'Newtown' })).toHaveCount(1);

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Remove address: 1 Synthetic Street' }).click();
    await expect(page.getByTestId('address-card')).toHaveCount(1);
    await page.reload();
    await expect(page.getByTestId('address-card')).toHaveCount(1);
    expect(await allStorage(page)).not.toMatch(/Synthetic (Street|Avenue)|560001/);
  });
});

test.describe('LIVE: checkout validation (placement blocked)', () => {
  test('signed-in checkout uses a saved address and the server quote; Place Order stays disabled', async ({
    page,
  }) => {
    const email = await customer('checkout');
    await signIn(page, email);
    await page.evaluate(async () => {
      await fetch('/api/v1/me/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Synthetic Customer',
          mobile: '9876543210',
          line1: '3 Synthetic Road',
          city: 'Testpur',
          state: 'Karnataka',
          pinCode: '560001',
          country: 'IN',
        }),
      });
    });
    await addFromProductPage(page, E6);
    const orderCalls = [];
    page.on('request', (request) => {
      if (/\/api\/v1\/orders/.test(request.url())) orderCalls.push(request.url());
    });

    await page.goto('/checkout');
    await expect(page.getByRole('textbox', { name: /House/ })).toHaveValue('3 Synthetic Road');
    await page.getByRole('textbox', { name: /Email/ }).fill(email);
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await page.getByRole('button', { name: 'Continue to Review' }).click();

    const quote = page.getByTestId('checkout-quote');
    await expect(quote).toBeVisible();
    await expect(page.getByTestId('quote-subtotal')).toHaveText('₹1,200');
    for (const id of ['quote-shipping', 'quote-tax', 'quote-payable']) {
      await expect(page.getByTestId(id)).toHaveText('Not yet calculated');
    }
    await expect(page.getByTestId('quote-blockers')).toContainText(
      'Online payment is not connected',
    );
    await expect(page.getByRole('button', { name: 'Place Order' })).toBeDisabled();
    await expect(quote).not.toContainText('₹0');
    expect(orderCalls).toEqual([]);
    expect(await allStorage(page)).not.toMatch(/3 Synthetic Road|9876543210/);
  });

  test('a price change after the bag was viewed is shown at review', async ({ page }) => {
    await addFromProductPage(page, E5);
    await page.goto('/checkout');
    const manual = page.getByRole('button', { name: 'Enter address manually' });
    if (await manual.isVisible()) await manual.click();
    await page.getByRole('textbox', { name: /Full name/ }).fill('Synthetic Guest');
    await page.getByRole('textbox', { name: /Email/ }).fill('guest@ayra-live.test');
    await page.getByRole('textbox', { name: /Mobile/ }).fill('9876543210');
    await page.getByRole('textbox', { name: /House/ }).fill('4 Synthetic Lane');
    await page.getByRole('textbox', { name: /City/ }).fill('Testpur');
    await page.getByRole('combobox', { name: /State/ }).selectOption('Karnataka');
    await page.getByRole('textbox', { name: /PIN code/ }).fill('560001');
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await control(`/catalogue/price?variant=${E5.variantId}&paise=118000`);
    await page.getByRole('button', { name: 'Continue to Review' }).click();
    await expect(page.getByTestId('quote-price-changes')).toContainText(
      'price changed from ₹1,150 to ₹1,180',
    );
    await expect(page.getByTestId('quote-subtotal')).toHaveText('₹1,180');
    await expect(page.getByRole('button', { name: 'Place Order' })).toBeDisabled();
  });

  test('order placement is refused by the backend without a sandbox policy', async ({ page }) => {
    await page.goto('/');
    const status = await page.evaluate(async () => {
      const response = await fetch('/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quoteId: '7c9e6679-7425-40de-944b-e07fc1f90ae7' }),
      });
      return response.status;
    });
    expect([400, 503]).toContain(status);
  });
});

test.describe('LIVE: order history', () => {
  test('shows recorded snapshots, not current prices, and only to their owner', async ({
    page,
  }) => {
    const owner = await customer('orders');
    const stranger = await customer('stranger');
    const seeded = await (
      await control(
        `/orders/seed?email=${encodeURIComponent(owner)}&variant=${E6.variantId}&paise=120000`,
      )
    ).json();
    await control(`/catalogue/price?variant=${E6.variantId}&paise=150000`);

    await signIn(page, owner, '/account/orders');
    await expect(page.getByTestId('order-row')).toHaveCount(1);
    await page.getByRole('link', { name: `Order ${seeded.id}` }).click();
    const detail = page.getByTestId('order-detail');
    await expect(detail).toContainText('Synthetic Earrings 06');
    await expect(detail).toContainText('₹1,200 each');
    await expect(detail).not.toContainText('₹1,500');
    await expect(detail).toContainText('Test order');

    await signOut(page);
    await signIn(page, stranger, '/account/orders');
    await expect(page.getByTestId('orders-empty')).toBeVisible();
    await page.goto(`/account/orders/${seeded.id}`);
    await expect(page.getByTestId('order-not-found')).toBeVisible();
  });
});

test.describe('LIVE: session lifecycle', () => {
  test('an expired session drops private commerce data and keeps the device bag', async ({
    page,
  }) => {
    const email = await customer('expiry');
    await signIn(page, email);
    await addFromProductPage(page, E6);
    await control(`/clock?offsetMs=${25 * 60 * 60 * 1000}`);
    await page.goto('/bag');
    // The account bag cannot be read any more: no private lines remain on screen.
    await expect(page.getByTestId('bag-line')).toHaveCount(0);
    expect(await allStorage(page)).not.toContain(E6.variantId);
    expect(await page.evaluate(() => document.cookie)).not.toContain('ayra_session');
  });
});

test('header count follows the account bag', async ({ page }) => {
  const email = await customer('count');
  await signIn(page, email);
  await addFromProductPage(page, E5);
  await addFromProductPage(page, E5);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Bag, 2 items/ }).first()).toBeVisible();
});
