import AxeBuilder from '@axe-core/playwright';

import { ADMIN_URL, expect, getLoadedFontFaces, hasHorizontalOverflow, test } from './fixtures.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'];

async function openNavigationIfMobile(page) {
  const openMenuBtn = page.getByRole('button', { name: 'Open navigation menu' });
  if (await openMenuBtn.isVisible().catch(() => false)) {
    await openMenuBtn.click();
  }
}

test.describe('Ayrish Jewels administrator operations console', () => {
  test('renders Ayrish Jewels administrator sign-in page and redirects protected routes fail-closed', async ({
    page,
  }) => {
    for (const protectedPath of [
      '',
      '/products',
      '/catalog/products',
      '/orders',
      '/reconciliation',
      '/no-such-page',
    ]) {
      await page.goto(`${ADMIN_URL}${protectedPath}`);
      await expect(page).toHaveURL(/\/admin\/login$/);
      await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    }

    await expect(page.locator('[data-brand-mark]')).toHaveAttribute('alt', 'AYRISH JEWELS');
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome back.' })).toBeVisible();
    await expect(page.getByText(/Store Management/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /register|sign up|create account/i })).toHaveCount(
      0,
    );

    // Obsolete Phase 00 identity must never reappear.
    await expect(page.getByText('Jewellery Admin')).toHaveCount(0);
    await expect(page.getByText(/Phase 00 · Admin foundation/i)).toHaveCount(0);

    await expect(page.getByRole('button', { name: 'Forgot password?' })).toHaveCount(0);

    expect(await hasHorizontalOverflow(page)).toBe(false);
  });

  test('validates username, password visibility, accessibility, and browser-storage bypass restrictions', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/login`);
    const username = page.getByLabel('Username');
    const passwordInput = page.getByLabel('Password', { exact: true });
    await expect(username).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(page.locator('form input')).toHaveCount(2);

    // Toggle password visibility cleanly.
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    await username.fill('invalid@username.example');
    await passwordInput.fill('Browser-only fixture phrase');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toContainText(/valid username/i);

    // Tampering browser storage or query flags must never bypass login.
    await page.evaluate(() => {
      window.localStorage.setItem('ayra:admin:preview', 'true');
      window.sessionStorage.setItem(
        'ayra:admin:dev-preview-session',
        JSON.stringify({ administrator: { id: 'forged' } }),
      );
    });
    await page.goto(`${ADMIN_URL}/inventory?preview=1&dataMode=preview`);
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });

    const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('loads Marcellus and Inter after document.fonts.ready', async ({ page }) => {
    await page.goto(`${ADMIN_URL}/login`);
    // Wait for lazy LoginPage brand wordmark ([data-brand-mark]) & controls before sampling fonts.
    await expect(page.locator('[data-brand-mark]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();

    const faces = await getLoadedFontFaces(page);
    expect(faces.some((f) => f.family === 'Marcellus' && f.status === 'loaded')).toBe(true);
    expect(faces.some((f) => f.family === 'Inter' && f.status === 'loaded')).toBe(true);
  });

  test('supports responsive administrator navigation, order unavailability states, and not-found route', async ({
    page,
    browserErrors,
  }) => {
    await page.route(
      (url) => url.hostname.endsWith('.invalid'),
      (route) =>
        route.fulfill({
          status: 200,
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>',
        }),
    );
    const orderFailures = [];
    page.on('response', (response) => {
      const path = new URL(response.url()).pathname;
      if (response.status() === 503 && path === '/api/v1/admin/orders') orderFailures.push(path);
    });
    let signedIn = false;
    const adminOrigin = new URL(ADMIN_URL).origin;
    await page.route(
      (url) => url.origin === adminOrigin && url.pathname.startsWith('/api/v1/'),
      async (route) => {
        const request = route.request();
        const { pathname } = new URL(request.url());
        const reply = (data, extra = {}) =>
          route.fulfill({ json: { success: true, data, ...extra } });
        const administrator = {
          id: 'adm-e2e-nav',
          fullName: 'E2E Navigation Operator',
          username: 'nav-operator',
        };
        if (pathname === '/api/v1/auth/login') {
          expect(await request.headerValue('X-Ayra-Session')).toBe('admin');
          expect(request.postDataJSON()).toEqual({
            username: administrator.username,
            password: 'Browser-only fixture phrase',
          });
          signedIn = true;
          return reply({ administrator });
        }
        if (pathname === '/api/v1/auth/session') {
          return reply(signedIn ? { administrator } : { customer: null });
        }
        if (pathname === '/api/v1/auth/logout') {
          signedIn = false;
          return reply({ signedOut: true });
        }
        if (pathname.startsWith('/api/v1/admin/orders')) {
          return route.fulfill({
            status: 503,
            json: {
              success: false,
              error: { code: 'SERVICE_UNAVAILABLE', message: 'Unavailable' },
            },
          });
        }
        if (pathname === '/api/v1/admin/dashboard/summary') {
          return reply({
            summary: {
              products: { total: 4, active: 3, draft: 1, archived: 0 },
              taxonomy: { categories: 2, collections: 2 },
              customers: { total: 5 },
              orders: { available: true, scope: 'sandbox', total: 0, pending: 0, recent: [] },
              inventory: {
                lowStockVariants: 1,
                outOfStockVariants: 0,
                uninitializedVariants: 0,
                lowStockThreshold: 3,
              },
              attention: [
                { publicId: 'p-1', name: 'Aurelia Ring', status: 'draft', reason: 'DRAFT' },
              ],
              sales: { available: false, reason: 'COMMERCIAL_PURCHASING_DISABLED' },
            },
          });
        }
        if (pathname === '/api/v1/health') return reply({ status: 'healthy' });
        if (pathname === '/api/v1/ready')
          return reply({ status: 'ready', checks: { database: 'up' } });
        return reply(
          { items: [], categories: [], collections: [] },
          {
            meta: { page: 1, pageSize: 12, totalItems: 0, totalPages: 1, hasNextPage: false },
          },
        );
      },
    );
    await page.goto(ADMIN_URL);
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.getByLabel('Username').fill('NAV-OPERATOR');
    await page.getByLabel('Password', { exact: true }).fill('Browser-only fixture phrase');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/admin\/?$/);
    await page.reload();

    await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);

    // Navigate supported sidebar / mobile drawer destinations cleanly.
    await openNavigationIfMobile(page);
    await page.getByRole('link', { name: 'Products', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Product studio' })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);

    await openNavigationIfMobile(page);
    await page.getByRole('link', { name: 'Inventory', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/inventory$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Inventory.' })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);

    await openNavigationIfMobile(page);
    await page.getByRole('link', { name: /Orders/i }).click();
    await expect(page).toHaveURL(/\/admin\/orders$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Orders.' })).toBeVisible();
    await expect(page.getByText(/Unavailable/i).first()).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);

    await page.goto(`${ADMIN_URL}/no-such-page`);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
    await page.getByRole('link', { name: 'Return to home' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();

    // Cleanly signs out back to /admin/login.
    await page.getByRole('button', { name: /profile menu/i }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();

    const expected =
      'console: Failed to load resource: the server responded with a status of 503 (Service Unavailable)';
    expect(orderFailures.length).toBeGreaterThan(0);
    expect(browserErrors.filter((error) => error === expected)).toHaveLength(orderFailures.length);
    browserErrors.splice(
      0,
      browserErrors.length,
      ...browserErrors.filter((error) => error !== expected),
    );
  });
});
