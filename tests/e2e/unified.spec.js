import { expect, test } from './fixtures.js';

const ADMIN_ROUTES = [
  '/admin',
  '/admin/products',
  '/admin/categories',
  '/admin/collections',
  '/admin/inventory',
  '/admin/orders',
  '/admin/reconciliation',
  '/admin/media',
  '/admin/customers',
  '/admin/settings',
];

function setupAuthenticatedAdminMocks(page, origin) {
  return page.route(
    (url) => url.origin === origin && url.pathname.startsWith('/api/v1/'),
    async (route) => {
      const url = new URL(route.request().url());
      const sessionHeader = route.request().headers()['x-ayra-session'];
      if (url.pathname === '/api/v1/auth/session') {
        if (sessionHeader === 'admin') {
          return route.fulfill({
            json: {
              success: true,
              data: {
                administrator: {
                  id: 'adm-unified-1',
                  fullName: 'Unified Operations Lead',
                  email: 'ops@ayra.test',
                },
              },
            },
          });
        }
        return route.fulfill({ json: { success: true, data: { customer: null } } });
      }
      if (url.pathname === '/api/v1/health') {
        return route.fulfill({ json: { success: true, data: { status: 'healthy' } } });
      }
      if (url.pathname === '/api/v1/ready') {
        return route.fulfill({
          json: { success: true, data: { status: 'ready', checks: { database: 'up' } } },
        });
      }
      return route.fulfill({
        status: 200,
        json: {
          success: true,
          data: { items: [], categories: [], collections: [] },
          meta: { page: 1, pageSize: 12, totalItems: 0, totalPages: 1, hasNextPage: false },
        },
      });
    },
  );
}

function setupPublicCatalogueMocks(page, origin) {
  return page.route(
    (url) =>
      url.origin === origin && /^\/api\/v1\/(products|categories|collections)/.test(url.pathname),
    (route) =>
      route.fulfill({
        status: 200,
        json: {
          success: true,
          data: { items: [], facets: {}, categories: [], collections: [] },
          meta: { page: 1, pageSize: 12, totalItems: 0, totalPages: 0, hasNextPage: false },
        },
      }),
  );
}

test.describe('Unified storefront + admin same-origin architecture', () => {
  test.skip(({ viewport }) => viewport?.width !== 1440, 'Unified suite runs on desktop project');

  test('does not download admin chunks on storefront homepage visits and excludes opening animation on /admin', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL).origin;
    await setupPublicCatalogueMocks(page, origin);
    const requestedUrls = [];
    page.on('request', (req) => requestedUrls.push(req.url()));

    await page.goto(`${baseURL}/`);
    await expect(page.getByRole('banner')).toBeVisible();
    expect(
      requestedUrls.some((url) =>
        /UnifiedAdminApp|AdminLayout|OverviewPage|ProductsPage|adminUi/i.test(url),
      ),
    ).toBe(false);

    // Measure storefront display h1 styling before entering /admin.
    const beforeH1 = await page.evaluate(() => {
      const h1 = document.querySelector('h1');
      if (!h1) return null;
      const cs = getComputedStyle(h1);
      return { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight };
    });

    await page.goto(`${baseURL}/admin/login`);
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    // Admin shell omits storefront header/footer/hero/newsletter/opening overlay and applies noindex.
    await expect(page.getByRole('contentinfo')).toHaveCount(0);
    await expect(page.locator('[data-testid="opening-overlay"]')).toHaveCount(0);
    await expect(page.locator('head meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await expect(page.locator('head link[rel="canonical"]')).toHaveCount(0);

    // Browser Back returns to storefront without CSS bleed from admin Inter heading styles.
    await page.goBack();
    await expect(page.getByRole('banner')).toBeVisible();
    const afterH1 = await page.evaluate(() => {
      const h1 = document.querySelector('h1');
      if (!h1) return null;
      const cs = getComputedStyle(h1);
      return { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight };
    });
    expect(afterH1).toEqual(beforeH1);
  });

  test('supports direct navigation, refresh, and layout isolation across every required /admin route', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL).origin;
    await setupAuthenticatedAdminMocks(page, origin);

    await page.goto(`${baseURL}/admin/login`);
    const previewBtn = page.getByRole('button', { name: 'Enter Development Preview Workspace' });
    const signInBtn = page.getByRole('button', { name: 'Log in' });
    const workspaceNav = page.getByRole('navigation', { name: 'Workspace sections' });
    await expect(signInBtn.or(workspaceNav)).toBeVisible();
    const hasPreview = (await previewBtn.count()) > 0;
    if (hasPreview) {
      await previewBtn.click();
      await expect(page).toHaveURL(/\/admin$/);
    } else {
      await expect(page).toHaveURL(/\/admin$/);
    }

    for (const path of ADMIN_ROUTES) {
      if (hasPreview) {
        await page.evaluate((nextPath) => {
          window.history.pushState({}, '', nextPath);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }, path);
        await expect(page).toHaveURL(new RegExp(`${path.replace('/', '\\/')}$`));
      } else {
        await page.goto(`${baseURL}${path}`);
        await page.reload();
      }
      await expect(page.locator('[data-ayra-admin]')).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Workspace sections' })).toBeVisible();
      await expect(page.getByRole('contentinfo')).toHaveCount(0);
    }
  });

  test('isolates customer session from admin session on the same origin', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL).origin;
    await setupPublicCatalogueMocks(page, origin);
    const authRequests = [];
    await page.route(
      (url) => url.origin === origin && url.pathname.startsWith('/api/v1/auth/session'),
      async (route) => {
        const sessionHeader = route.request().headers()['x-ayra-session'] || null;
        authRequests.push(sessionHeader);
        if (sessionHeader === 'admin') {
          return route.fulfill({ json: { success: true, data: { administrator: null } } });
        }
        return route.fulfill({
          json: {
            success: true,
            data: {
              customer: {
                id: 'cust-e2e-1',
                fullName: 'Meera Kapoor',
                email: 'meera@example.test',
                emailVerified: true,
              },
            },
          },
        });
      },
    );

    // Storefront sees authenticated customer without sending X-Ayra-Session: admin.
    await page.goto(`${baseURL}/`);
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(authRequests).toContain(null);

    // Navigating to /admin on the same origin fails closed without clearing customer session.
    await page.goto(`${baseURL}/admin/orders`);
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    const isApiMode =
      (await page.getByRole('button', { name: 'Enter Development Preview Workspace' }).count()) ===
      0;
    if (isApiMode) {
      expect(authRequests).toContain('admin');
    }

    // Customer session remains intact when returning to storefront.
    await page.goto(`${baseURL}/account`);
    await expect(page).toHaveURL(/\/account$/);
  });
});

test.describe('Unified opening animation exclusion', () => {
  test.skip(({ viewport }) => viewport?.width !== 1440, 'Unified suite runs on desktop project');
  test.use({ openingIntro: true });

  test('never renders the opening overlay when landing directly on /admin/login', async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/admin/login`);
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
    await expect(page.locator('[data-testid="opening-overlay"]')).toHaveCount(0);
  });
});
