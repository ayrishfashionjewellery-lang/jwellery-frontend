import { join } from 'node:path';

import { expect, test } from './fixtures.js';

const customer = {
  id: 'google-fixture',
  fullName: 'Fixture Customer',
  email: 'fixture@example.test',
};
const ok = (data) => ({ success: true, data });

test.describe('Google customer UI with mocked provider and API', () => {
  test.beforeEach(async ({ page }) => {
    // Exercise the actual storefront bundle and customer store without visiting Google.
    await page.route('**/src/services/account/googleConfig.js*', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: 'export const firebaseWebConfig = () => ({}); export const googleEnabled = () => true;',
      }),
    );
    await page.route('**/src/services/account/googleFirebase.js*', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: "export const withGoogleToken = async (exchange) => exchange('fixture-id-token');",
      }),
    );
  });

  for (const [slug, title, formButton] of [
    ['sign-in', 'Sign In', 'Sign In'],
    ['register', 'Create Account', 'Create Account'],
  ]) {
    test(slug + ' presents Google alongside the email form', async ({ page }, info) => {
      await page.goto('/account/' + slug);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
      await expect(page.getByText('or', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: formButton, exact: true })).toBeVisible();
      const path = process.env.PHASE24_SCREENSHOT_DIR;
      if (path) {
        await page.screenshot({
          path: join(path, slug + '-' + info.project.name + '.png'),
          fullPage: true,
          animations: 'disabled',
        });
      }
    });
  }

  test('Google sign-in uses the existing retry-safe bag and wishlist merge', async ({ page }) => {
    await page.addInitScript(() => {
      // Seed only once so a reload exercises the restored session with an empty guest snapshot.
      if (sessionStorage.getItem('phase24-fixture')) return;
      sessionStorage.setItem('phase24-fixture', '1');
      localStorage.setItem(
        'ayra:bag:v2',
        JSON.stringify({
          version: 2,
          lines: [
            {
              productId: 'fixture-product',
              variantId: 'fixture-variant',
              options: {},
              quantity: 1,
            },
            {
              productId: 'fixture-product',
              variantId: 'fixture-variant',
              options: {},
              quantity: 2,
            },
          ],
        }),
      );
      localStorage.setItem(
        'ayra:wishlist:v2',
        JSON.stringify({ version: 2, ids: ['fixture-product'] }),
      );
    });

    let signedIn = false;
    await page.route('**/api/v1/auth/session', (route) =>
      route.fulfill({ json: ok({ customer: signedIn ? customer : null }) }),
    );
    await page.route('**/api/v1/auth/google', (route) => {
      expect(route.request().postDataJSON()).toEqual({ idToken: 'fixture-id-token' });
      signedIn = true;
      return route.fulfill({ json: ok({ customer }) });
    });
    const bagKeys = [];
    await page.route('**/api/v1/me/cart/merge', (route) => {
      bagKeys.push(route.request().headers()['idempotency-key']);
      expect(route.request().postDataJSON()).toEqual({
        lines: [{ productId: 'fixture-product', variantId: 'fixture-variant', quantity: 3 }],
      });
      if (bagKeys.length === 1) {
        return route.fulfill({
          json: { success: false, error: { code: 'TIMEOUT' } },
        });
      }
      return route.fulfill({
        json: ok({
          cart: {
            revision: 1,
            lines: [],
            currency: 'INR',
            merchandiseSubtotalPaise: 0,
            acknowledgements: [
              { variantId: 'fixture-variant', acceptedQuantity: 3, status: 'accepted' },
            ],
          },
        }),
      });
    });
    let wishlistMerges = 0;
    await page.route('**/api/v1/me/wishlist/merge', (route) => {
      wishlistMerges += 1;
      expect(route.request().postDataJSON()).toEqual({ productIds: ['fixture-product'] });
      return route.fulfill({
        json: ok({
          wishlist: {
            revision: 1,
            items: [],
            limit: 200,
            acknowledgements: [{ productId: 'fixture-product', status: 'already-present' }],
          },
        }),
      });
    });

    await page.goto('/account/sign-in?returnTo=%2Faccount');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect.poll(() => bagKeys.length).toBe(2);
    expect(bagKeys[0]).toBeTruthy();
    expect(bagKeys[1]).toBe(bagKeys[0]);
    await expect.poll(() => wishlistMerges).toBe(1);
    await expect
      .poll(() =>
        page.evaluate(() => ({
          bag: JSON.parse(localStorage.getItem('ayra:bag:v2')).lines,
          wishlist: JSON.parse(localStorage.getItem('ayra:wishlist:v2')).ids,
        })),
      )
      .toEqual({ bag: [], wishlist: [] });
    await page.reload();
    await expect(page).toHaveURL(/\/account$/);
    expect(bagKeys).toHaveLength(2);
    expect(wishlistMerges).toBe(1);
  });
});
