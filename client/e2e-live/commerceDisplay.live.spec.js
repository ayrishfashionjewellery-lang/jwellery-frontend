/* global document, fetch, URL, window -- Node test runner and browser-evaluated callbacks */
import { randomUUID } from 'node:crypto';
import process from 'node:process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test as base } from '@playwright/test';

import { MEDIA_ORIGIN } from './catalogueSeed.mjs';
import { serveSyntheticMedia } from './syntheticMedia.js';

/**
 * Final commerce integration, LIVE: the additive display metadata of the real Phase 17 routes
 * (`GET /me/cart`, `GET /me/wishlist`, `POST /checkout/quote`) on the disposable replica set of
 * `harness.mjs`, through the built storefront. No API mocks. Every customer signs in on a FRESH
 * browser context: no localStorage, no product references and no catalogue cache, so product
 * identities can only come from the server.
 */
const CONTROL = `http://127.0.0.1:${process.env.AYRA_LIVE_CONTROL_PORT}`;
const PASSWORD = 'synthetic display passphrase 1';
const control = (path) => fetch(`${CONTROL}${path}`, { method: 'POST' });

const RING_GOLD_6 = { productId: 'synthetic-ring-01', variantId: 'synthetic-ring-01-gold-6' };
const RING_SILVER_7 = { productId: 'synthetic-ring-01', variantId: 'synthetic-ring-01-silver-7' };
const NECKLACE = { productId: 'synthetic-necklace-02', variantId: 'synthetic-necklace-02-450' };
const SOLD_OUT = { productId: 'synthetic-ring-09', variantId: 'synthetic-ring-09-gold-6' };
const ARCHIVED = { productId: 'synthetic-ring-11', variantId: 'synthetic-ring-11-gold-6' };
const MISSING = { productId: 'synthetic-ring-13', variantId: 'synthetic-ring-13-gold-6' };
const DRAFTED = { productId: 'synthetic-earrings-06', variantId: 'synthetic-earrings-06-standard' };
const SLUGS = ['synthetic-ring-11', 'synthetic-ring-13', 'synthetic-earrings-06'];

/** Expected API refusals appear as Chrome "Failed to load resource" console lines. */
const test = base.extend({
  browserErrors: [
    async ({ context }, use) => {
      await serveSyntheticMedia(context);
      const errors = [];
      context.on('console', (message) => {
        if (message.type() !== 'error') return;
        const text = message.text();
        if (/Failed to load resource: the server responded with a status of (4\d\d|503)/.test(text))
          return;
        errors.push(text);
      });
      context.on('weberror', (error) => errors.push(error.error().message));
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

test.beforeEach(({ page: _page }, info) => {
  test.skip(info.project.name !== 'live-desktop', 'Commerce flows run once (desktop project).');
});

test.afterEach(async () => {
  await control('/commerce/outage?on=0');
  await control(`/catalogue/stock?variant=${SOLD_OUT.variantId}&stock=5`);
  for (const slug of SLUGS) {
    await control(`/catalogue/restore?slug=${slug}`);
    await control(`/catalogue/status?slug=${slug}&status=active`);
    await control(`/catalogue/published?slug=${slug}&at=unset`);
  }
});

async function customer(label) {
  const email = `final-${label}-${randomUUID().slice(0, 8)}@ayra-live.test`;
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

/** Same-origin API call with the page's own session cookie (fixture setup on "device A"). */
async function api(page, method, path, body) {
  const result = await page.evaluate(
    async ({ method, path, body }) => {
      const response = await fetch(`/api/v1${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: response.status, json: await response.json() };
    },
    { method, path, body },
  );
  expect(result.status, `${method} ${path}`).toBeLessThan(300);
  return result.json.data;
}

/** Records storefront API requests by kind for the N+1 checks. */
function recordRequests(page) {
  const seen = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/v1/')) seen.push(`${request.method()} ${url.pathname}`);
  });
  return {
    all: () => [...seen],
    productReads: () => seen.filter((entry) => /^GET \/api\/v1\/products\/[^/]+$/.test(entry)),
    reset: () => seen.splice(0),
  };
}

/** Device A: populate the account bag and wishlist, then leave. */
async function populate(browser, email, { lines, saved }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email);
  for (const line of lines) await api(page, 'POST', '/me/cart/items', line);
  for (const productId of saved) await api(page, 'PUT', `/me/wishlist/items/${productId}`);
  await context.close();
}

test.describe('LIVE: product identities from server display metadata', () => {
  test('a fresh device shows real names, variants, images and links with no product reads', async ({
    browser,
    context,
    page,
  }) => {
    const email = await customer('fresh');
    await populate(browser, email, {
      lines: [
        { ...RING_GOLD_6, quantity: 2 },
        { ...RING_SILVER_7, quantity: 1 },
        { ...NECKLACE, quantity: 1 },
        { ...SOLD_OUT, quantity: 1 },
      ],
      saved: ['synthetic-ring-02', 'synthetic-necklace-03'],
    });
    // After the bag was filled, the server reports one line as sold out.
    await control(`/catalogue/stock?variant=${SOLD_OUT.variantId}&stock=0`);

    // Device B: brand-new context, nothing cached.
    expect(await context.storageState()).toEqual({ cookies: [], origins: [] });
    await signIn(page, email);
    const requests = recordRequests(page);
    await page.goto('/bag');
    const bagPage = page.getByTestId('bag-page');
    const lines = bagPage.getByTestId('bag-line');
    await expect(lines).toHaveCount(4);

    await expect(lines.nth(0).getByRole('link', { name: 'Synthetic Ring 01' })).toHaveAttribute(
      'href',
      `/products/synthetic-ring-01?variant=${RING_GOLD_6.variantId}`,
    );
    await expect(lines.nth(0)).toContainText('gold · Size 6');
    await expect(lines.nth(0).locator('img')).toHaveAttribute(
      'src',
      `${MEDIA_ORIGIN}/ring-01.webp`,
    );
    await expect(lines.nth(1)).toContainText('Synthetic Ring 01');
    await expect(lines.nth(1)).toContainText('silver · Size 7');
    await expect(lines.nth(2)).toContainText('Synthetic Necklace 02');
    await expect(lines.nth(2)).toContainText('gold · 450 mm · clasp: lobster');
    await expect(lines.nth(3)).toContainText('Synthetic Ring 09');
    await expect(lines.nth(3)).toContainText('Currently unavailable');
    await expect(lines.nth(3).getByTestId('bag-line-total')).toHaveCount(0);
    // Server prices, exact paise: 2 × ₹1,600 + ₹1,800 + ₹1,450 (sold-out line excluded).
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹6,450');
    await expect(page.getByRole('button', { name: 'Proceed to Checkout' })).toBeDisabled();
    await expect(page.getByText('Piece in your bag')).toHaveCount(0);
    expect(requests.productReads()).toEqual([]);

    // The drawer shows the same identities, still without product reads.
    await page
      .getByRole('button', { name: /Bag, 5 items/ })
      .first()
      .click();
    const drawer = page.getByRole('list', { name: 'Pieces in your bag' });
    await expect(drawer.getByTestId('bag-line')).toHaveCount(4);
    await expect(drawer).toContainText('gold · 450 mm · clasp: lobster');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('bag-drawer')).toBeHidden();

    // A quantity change: one PATCH, names kept from the earlier read, no re-read, no product read.
    requests.reset();
    await bagPage.getByRole('button', { name: 'Remove: Synthetic Ring 09' }).click();
    await expect(lines).toHaveCount(3);
    await bagPage
      .getByRole('button', { name: /Increase quantity/ })
      .nth(1)
      .click();
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹8,250');
    await expect(lines.nth(1)).toContainText('silver · Size 7');
    await expect(page.getByRole('link', { name: 'Proceed to Checkout' })).toBeVisible();
    expect(requests.all().filter((entry) => !entry.includes('/auth/'))).toEqual([
      `DELETE /api/v1/me/cart/items/${SOLD_OUT.variantId}`,
      `PATCH /api/v1/me/cart/items/${RING_SILVER_7.variantId}`,
    ]);

    // Wishlist: names, images and links render from display metadata; the only product reads
    // are the pre-existing per-saved-piece price/quick-add reads (one per available piece).
    requests.reset();
    await page.goto('/wishlist');
    const grid = page.getByTestId('wishlist-grid');
    await expect(grid.locator('article h2')).toHaveText([
      'Synthetic Ring 02',
      'Synthetic Necklace 03',
    ]);
    await expect(
      grid.getByRole('link', { name: 'Synthetic Ring 02', exact: true }),
    ).toHaveAttribute('href', '/products/synthetic-ring-02');
    await expect(
      grid.locator('[data-testid="wishlist-add"], [data-testid="wishlist-select"]'),
    ).toHaveCount(2);
    const reads = requests.productReads();
    expect(reads.length).toBeLessThanOrEqual(2);
    expect(new Set(reads).size).toBe(reads.length);
    expect(requests.all().filter((entry) => entry.endsWith('/me/wishlist'))).toHaveLength(1);
  });

  test('archived, missing and unpublished pieces keep safe labels in bag, wishlist and checkout', async ({
    browser,
    page,
  }) => {
    const email = await customer('lifecycle');
    await populate(browser, email, {
      lines: [RING_GOLD_6, ARCHIVED, MISSING, DRAFTED].map((line) => ({ ...line, quantity: 1 })),
      saved: [ARCHIVED.productId, MISSING.productId, DRAFTED.productId, 'synthetic-ring-02'],
    });
    // Archived after it had been published: name-only. Removed record: nothing. Returned to
    // draft (never public now): nothing, even with a publication timestamp.
    await control('/catalogue/published?slug=synthetic-ring-11&at=now');
    await control('/catalogue/status?slug=synthetic-ring-11&status=archived');
    await control('/catalogue/remove?slug=synthetic-ring-13');
    await control('/catalogue/published?slug=synthetic-earrings-06&at=now');
    await control('/catalogue/status?slug=synthetic-earrings-06&status=draft');

    await signIn(page, email);
    const requests = recordRequests(page);
    await page.goto('/bag');
    const lines = page.getByTestId('bag-line');
    await expect(lines).toHaveCount(4);
    await expect(lines.nth(0).getByRole('link', { name: 'Synthetic Ring 01' })).toBeVisible();
    await expect(lines.nth(1)).toContainText('Synthetic Ring 11');
    await expect(lines.nth(1).getByRole('link')).toHaveCount(0);
    await expect(lines.nth(1).locator('img')).toHaveCount(0);
    await expect(lines.nth(1).getByRole('button', { name: /Move to Wishlist/ })).toHaveCount(0);
    await expect(lines.nth(1)).toContainText('Currently unavailable');
    await expect(lines.nth(2)).toContainText('Piece no longer available');
    await expect(lines.nth(3)).toContainText('Piece in your bag');
    for (const index of [2, 3]) {
      await expect(lines.nth(index).getByRole('link')).toHaveCount(0);
      await expect(lines.nth(index).locator('img')).toHaveCount(0);
    }
    await expect(page.locator('body')).not.toContainText('Synthetic Ring 13');
    await expect(page.locator('body')).not.toContainText('Synthetic Earrings 06');
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹1,600');
    await expect(page.getByRole('button', { name: 'Proceed to Checkout' })).toBeDisabled();
    expect(requests.productReads()).toEqual([]);

    await page.goto('/wishlist');
    const gone = page.getByTestId('wishlist-gone');
    await expect(gone).toContainText('3 saved pieces are no longer available');
    const list = gone.getByTestId('wishlist-gone-list');
    await expect(list).toContainText('Synthetic Ring 11');
    await expect(list.getByText('A saved piece')).toHaveCount(2);
    await expect(list.getByRole('link')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('Synthetic Earrings 06');
    await expect(page.getByTestId('wishlist-grid').locator('article h2')).toHaveText([
      'Synthetic Ring 02',
    ]);
    await list.getByRole('button', { name: 'Remove Synthetic Ring 11 from your wishlist' }).click();
    // The two remaining pieces have no displayable name: the count stays, the list goes.
    await expect(gone).toContainText('2 saved pieces are no longer available');
    await expect(gone).not.toContainText('Synthetic Ring 11');
    const wishlist = await api(page, 'GET', '/me/wishlist');
    expect(wishlist.wishlist.items.map((item) => item.productId)).not.toContain(ARCHIVED.productId);

    // Checkout review after removing the blocked lines: the quote names its own lines.
    for (const line of [ARCHIVED, MISSING, DRAFTED]) {
      await api(page, 'DELETE', `/me/cart/items/${line.variantId}`);
    }
    await api(page, 'POST', '/me/cart/items', { ...RING_SILVER_7, quantity: 1 });
    await page.goto('/checkout');
    const manual = page.getByRole('button', { name: 'Enter address manually' });
    if (await manual.isVisible()) await manual.click();
    await page.getByRole('textbox', { name: /Full name/ }).fill('Synthetic Customer');
    await page.getByRole('textbox', { name: /Email/ }).fill(email);
    await page.getByRole('textbox', { name: /Mobile/ }).fill('9876543210');
    await page.getByRole('textbox', { name: /House/ }).fill('5 Synthetic Lane');
    await page.getByRole('textbox', { name: /City/ }).fill('Testpur');
    await page.getByRole('combobox', { name: /State/ }).selectOption('Karnataka');
    await page.getByRole('textbox', { name: /PIN code/ }).fill('560001');
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    // The quote reports a stock change made after the bag was shown, named from the quote.
    await control(`/catalogue/stock?variant=${RING_SILVER_7.variantId}&stock=0`);
    requests.reset();
    await page.getByRole('button', { name: 'Continue to Review' }).click();
    const review = page.getByTestId('checkout-review');
    await expect(review).toContainText('Synthetic Ring 01');
    await expect(review).toContainText('gold · Size 6 · Quantity 1');
    await expect(review).toContainText('silver · Size 7 · Quantity 1');
    await expect(page.getByTestId('quote-problems')).toContainText(
      'Synthetic Ring 01 (silver · Size 7): Currently unavailable.',
    );
    await expect(page.getByTestId('quote-payable')).toHaveText('Not yet calculated');
    await expect(page.getByRole('button', { name: 'Place Order' })).toBeDisabled();
    expect(requests.productReads()).toEqual([]);
    expect(requests.all().filter((entry) => entry.includes('/orders'))).toEqual([]);
    await control(`/catalogue/stock?variant=${RING_SILVER_7.variantId}&stock=5`);
  });

  test('account switching and an outage never show another customer’s or stale identities', async ({
    browser,
    page,
  }) => {
    const first = await customer('switch-a');
    const second = await customer('switch-b');
    await populate(browser, first, { lines: [{ ...NECKLACE, quantity: 1 }], saved: [] });
    await populate(browser, second, {
      lines: [{ ...RING_SILVER_7, quantity: 1 }],
      saved: ['synthetic-ring-02'],
    });

    await signIn(page, first);
    await page.goto('/bag');
    await expect(page.getByTestId('bag-line')).toContainText('Synthetic Necklace 02');
    await page.goto('/account');
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign In' })).toBeVisible();
    await signIn(page, second);
    await page.goto('/bag');
    await expect(page.getByTestId('bag-line')).toHaveCount(1);
    await expect(page.getByTestId('bag-line')).toContainText('Synthetic Ring 01');
    await expect(page.locator('body')).not.toContainText('Synthetic Necklace 02');
    expect(
      await page.evaluate(() =>
        JSON.stringify({ ...window.localStorage, ...window.sessionStorage }),
      ),
    ).not.toMatch(/Synthetic (Necklace|Ring) 0/);

    // Outage: an error with retry, never an empty bag and never cached names.
    await control('/commerce/outage?on=1');
    await page.reload();
    await expect(page.getByTestId('account-bag-error')).toBeVisible();
    await expect(page.getByTestId('empty-bag')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('Synthetic Ring 01');
    await control('/commerce/outage?on=0');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('bag-line')).toContainText('silver · Size 7');
  });
});

test.describe('LIVE: display metadata states are responsive and accessible', () => {
  const WIDTHS = [320, 375, 390, 430, 480, 768, 1024, 1280, 1440, 1920];
  const AXE_WIDTHS = [390, 768, 1440];
  const TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'];

  test('bag, drawer and wishlist with named, name-only and neutral pieces', async ({
    browser,
    page,
  }) => {
    test.setTimeout(300_000);
    const email = await customer('a11y');
    await populate(browser, email, {
      lines: [RING_GOLD_6, NECKLACE, ARCHIVED, MISSING].map((line) => ({ ...line, quantity: 1 })),
      saved: ['synthetic-ring-02', ARCHIVED.productId, MISSING.productId],
    });
    await control('/catalogue/published?slug=synthetic-ring-11&at=now');
    await control('/catalogue/status?slug=synthetic-ring-11&status=archived');
    await control('/catalogue/remove?slug=synthetic-ring-13');
    await signIn(page, email);

    const views = [
      {
        name: 'bag',
        open: async () => {
          await page.goto('/bag');
          await expect(page.getByTestId('bag-page').getByTestId('bag-line')).toHaveCount(4);
        },
      },
      {
        name: 'drawer',
        open: async () => {
          await page.goto('/wishlist');
          await page
            .getByRole('button', { name: /Bag, 4 items/ })
            .first()
            .click();
          await expect(page.getByTestId('bag-drawer').getByTestId('bag-line')).toHaveCount(4);
        },
        after: async () => {
          await page.keyboard.press('Escape');
          await expect(page.getByTestId('bag-drawer')).toBeHidden();
        },
      },
      {
        name: 'wishlist',
        open: async () => {
          await page.goto('/wishlist');
          await expect(page.getByTestId('wishlist-gone-list')).toContainText('Synthetic Ring 11');
          await expect(page.getByTestId('wishlist-grid').locator('article h2')).toHaveText([
            'Synthetic Ring 02',
          ]);
        },
      },
    ];
    const settle = async () => {
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
            .map((animation) => animation.finished.catch(() => {})),
        ),
      );
    };
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (const view of views) {
        await view.open();
        const fits = await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        );
        expect(fits, `${view.name} at ${width}`).toBe(true);
        if (AXE_WIDTHS.includes(width)) {
          await settle();
          const scan = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          expect(scan.violations, `${view.name} at ${width}`).toEqual([]);
        }
        await view.after?.();
      }
    }
  });
});
