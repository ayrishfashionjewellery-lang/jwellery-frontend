import { test as base, expect } from '@playwright/test';

export const ADMIN_URL = process.env.E2E_ADMIN_URL || 'http://localhost:5173/admin';

const HEALTHY = {
  success: true,
  data: { status: 'healthy', service: 'jewellery-api' },
  requestId: 'e2e',
};
const READY = {
  success: true,
  data: { status: 'ready', checks: { database: 'up' } },
  requestId: 'e2e',
};

/**
 * - `openingSeen`: marks the opening experience as seen unless a suite opts in (`openingIntro`).
 * - `browserErrors`: collects console errors and uncaught page errors; every test asserts none.
 * - UI tests mock the API so they are deterministic and independent of MongoDB.
 *   Real API/proxy behaviour is covered separately in api.spec.js.
 */
export const test = base.extend({
  /**
   * The opening overlay plays on the first homepage load of a session. Every other suite starts
   * with it already seen so they test the page itself; opening suites set
   * `test.use({ openingIntro: true })`.
   */
  openingIntro: [false, { option: true }],
  openingSeen: [
    async ({ page, openingIntro }, use) => {
      if (!openingIntro) {
        await page.addInitScript(() => {
          try {
            window.sessionStorage.setItem('storefront:opening-seen', '1');
          } catch {
            // storage unavailable: the opening decides for itself
          }
        });
      }
      await use();
    },
    { auto: true },
  ],

  browserErrors: [
    async ({ page }, use) => {
      const errors = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console: ${message.text()}`);
      });
      page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
      await use(errors);
      expect(errors, 'unexpected browser errors').toEqual([]);
    },
    { auto: true },
  ],

  mockApi: [
    async ({ page, baseURL }, use) => {
      await page.route('**/api/v1/health', (route) => route.fulfill({ json: HEALTHY }));
      await page.route('**/api/v1/ready', (route) => route.fulfill({ json: READY }));
      // Phase 19A (client only): the storefront restores the customer session on load. UI suites
      // start as a signed-out guest (MOCKED). Scoped to the storefront origin so admin requests
      // are untouched; a test can override it with its own page.route.
      const clientOrigin = baseURL ? new URL(baseURL).origin : null;
      await page.route(
        (url) => url.origin === clientOrigin && url.pathname === '/api/v1/auth/session',
        (route) => {
          const isAdmin = route.request().headers()['x-ayra-session'] === 'admin';
          return route.fulfill({
            json: { success: true, data: isAdmin ? { administrator: null } : { customer: null } },
          });
        },
      );
      // Phase 19C (client only, MOCKED): a signed-in storefront reads the account bag, wishlist,
      // addresses and orders. They answer as empty; suites override with their own page.route.
      const accountEmpty = {
        '/api/v1/me/cart': {
          cart: {
            revision: 0,
            lines: [],
            valid: true,
            merchandiseSubtotalPaise: 0,
            currency: 'INR',
            limits: { lineQuantity: 10, lineCount: 50 },
          },
        },
        '/api/v1/me/wishlist': { wishlist: { revision: 0, items: [], limit: 200 } },
        '/api/v1/me/addresses': { addresses: [], revision: 0 },
        '/api/v1/me/orders': { items: [] },
      };
      await page.route(
        (url) => url.origin === clientOrigin && Object.hasOwn(accountEmpty, url.pathname),
        (route) => {
          const { pathname } = new URL(route.request().url());
          if (route.request().method() !== 'GET') return route.fallback();
          return route.fulfill({
            json: {
              success: true,
              data: accountEmpty[pathname],
              ...(pathname === '/api/v1/me/orders'
                ? {
                    meta: {
                      page: 1,
                      pageSize: 10,
                      totalItems: 0,
                      totalPages: 0,
                      hasNextPage: false,
                    },
                  }
                : {}),
            },
          });
        },
      );
      await page.route('**://*.tile.openstreetmap.org/**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'image/png',
          body: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
            'base64',
          ),
        }),
      );
      await use();
    },
    { auto: true },
  ],
});

export { expect };

/** Reads font status from the FontFaceSet after the page has finished loading fonts. */
export async function getLoadedFontFaces(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].map((face) => ({
      family: face.family.replaceAll('"', ''),
      weight: face.weight,
      unicodeRange: face.unicodeRange,
      status: face.status,
    }));
  });
}

export async function hasHorizontalOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
}

/**
 * The homepage is currently only the hero, sized to the first viewport, so there is nothing to
 * scroll. Tests of scroll behaviour (sticky header, video off-screen) append a test-only spacer
 * after the hero. Remove once real homepage sections exist below it (Phase 04+).
 */
export async function addScrollRoom(page) {
  await page.evaluate(() => {
    if (document.querySelector('[data-test-scroll-room]')) return;
    const spacer = document.createElement('div');
    spacer.dataset.testScrollRoom = '';
    spacer.style.blockSize = '150vh';
    document.querySelector('main').append(spacer);
  });
}
