import AxeBuilder from '@axe-core/playwright';

import { expect, test } from './fixtures.js';

const LINES = [
  {
    productId: 'demo-ring-01',
    variantId: 'demo-ring-01--yellow-gold--12',
    options: { metal: 'yellow-gold', size: '12' },
    quantity: 2,
    addedAt: 1,
  },
];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'];

async function seed(page, lines = LINES) {
  await page.addInitScript((lines) => {
    if (sessionStorage.getItem('p12-seeded')) return;
    sessionStorage.setItem('p12-seeded', '1');
    localStorage.setItem('ayra:bag:v2', JSON.stringify({ version: 2, lines }));
  }, lines);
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

const CUSTOMER_SESSION = {
  id: 'c0ffee0000000000000000aa',
  fullName: 'Test Customer',
  email: 'test@example.com',
  mobile: null,
  emailVerified: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};
const READY_CART = {
  revision: 1,
  valid: true,
  currency: 'INR',
  merchandiseSubtotalPaise: 37000000,
  lines: [
    {
      productId: 'demo-ring-01',
      variantId: 'demo-ring-01--yellow-gold--12',
      quantity: 2,
      status: 'available',
      unitPricePaise: 18500000,
      availableQuantity: 4,
      display: { name: 'Aurelia Solitaire Ring', slug: 'demo-ring-01', image: null },
      variantDescription: 'Yellow Gold · Ring size 12',
    },
  ],
};

async function signedInCheckout(page, cart = READY_CART) {
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({ json: { success: true, data: { customer: CUSTOMER_SESSION } } }),
  );
  await page.route('**/api/v1/me/cart', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ json: { success: true, data: { cart } } });
  });
}

async function storageText(page) {
  return page.evaluate(() =>
    [localStorage, sessionStorage]
      .flatMap((store) => Object.keys(store).map((key) => store.getItem(key)))
      .join('\n'),
  );
}

test.describe('Phase 12 checkout', () => {
  test('bag → checkout in-app; four steps; review ends without an order', async ({ page }) => {
    const requests = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET') requests.push(new URL(request.url()).pathname);
    });
    // Phase 19C: Review runs the side-effect-free server check (MOCKED here; LIVE in
    // client/e2e-live). Unknown amounts stay null; nothing is ordered.
    await page.route('**/api/v1/checkout/quote', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            quote: {
              version: 1,
              status: 'incomplete',
              quoteId: null,
              expiresAt: null,
              valid: true,
              currency: 'INR',
              lines: (route.request().postDataJSON().lines ?? []).map((line) => ({
                ...line,
                status: 'available',
                unitPricePaise: null,
                availableQuantity: 10,
              })),
              merchandiseSubtotalPaise: null,
              totals: {
                merchandiseSubtotalPaise: null,
                shippingPaise: null,
                taxPaise: null,
                discountPaise: null,
                payablePaise: null,
                currency: 'INR',
              },
              blockers: [
                'SHIPPING_POLICY_PENDING',
                'TAX_POLICY_PENDING',
                'PAYMENT_PROVIDER_UNAVAILABLE',
              ],
            },
          },
        },
      }),
    );
    await signedInCheckout(page);
    await page.goto('/bag');
    await page.evaluate(() => {
      window.__ayraSameDocument = true;
    });
    await page.getByRole('link', { name: 'Proceed to Checkout' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
    expect(await page.evaluate(() => window.__ayraSameDocument)).toBe(true);

    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await expect(page.getByTestId('error-summary')).toContainText('5 fields need attention');
    await expect(page.getByRole('textbox', { name: /Mobile number/ })).toBeFocused();

    await fillDetails(page);
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await expect(page.getByTestId('checkout-step-heading')).toContainText('Delivery options');
    await expect(page.getByTestId('checkout-step-heading')).toBeFocused();
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await expect(page.getByTestId('payment-preview')).toBeVisible();
    await expect(page.locator('input')).toHaveCount(0);
    await page.getByRole('button', { name: 'Continue to Review' }).click();

    const review = page.getByTestId('checkout-review');
    await expect(review).toContainText('Bengaluru, Karnataka 560001');
    await expect(review.getByRole('button', { name: 'Place Order' })).toBeDisabled();
    await expect(page.getByTestId('order-not-connected')).toBeVisible();
    await expect(page.getByTestId('quote-payable')).toHaveText('Not yet calculated');

    // Step navigation goes back without losing data.
    await page
      .getByRole('navigation', { name: 'Checkout steps' })
      .getByRole('button', { name: /Contact/ })
      .click();
    await expect(page.getByRole('textbox', { name: /City/ })).toHaveValue('Bengaluru');

    const stored = await storageText(page);
    for (const value of ['Test Customer', 'test@example.com', '12 Test Street', '560001']) {
      expect(stored).not.toContain(value);
    }
    // Only the validation request; never an order, payment or reservation.
    expect(requests).toEqual(['/api/v1/checkout/quote']);
  });

  test('empty bag and unavailable pieces are blocked with recovery links', async ({ page }) => {
    await signedInCheckout(page, {
      ...READY_CART,
      lines: [],
      valid: true,
      merchandiseSubtotalPaise: 0,
    });
    await page.goto('/checkout');
    await expect(page.getByTestId('checkout-blocked')).toContainText('Your bag is empty');
    await signedInCheckout(page, {
      revision: 1,
      valid: false,
      currency: 'INR',
      merchandiseSubtotalPaise: null,
      lines: [
        {
          ...READY_CART.lines[0],
          status: 'unavailable',
          unitPricePaise: null,
          availableQuantity: 0,
          quantity: 1,
        },
      ],
    });
    await page.goto('/checkout');
    await expect(page.getByRole('link', { name: 'Review Your Bag' })).toBeVisible();
  });

  test('mobile summary collapses; desktop summary is sticky', async ({ page }, info) => {
    await signedInCheckout(page);
    await page.goto('/checkout');
    const toggle = page.getByRole('button', { name: /order summary/ });
    if (info.project.name === 'desktop-1440') {
      await expect(toggle).toHaveCount(0);
      await expect(page.getByTestId('checkout-summary')).toHaveCSS('position', 'sticky');
    } else {
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByTestId('bag-subtotal')).toHaveText('₹3,70,000');
    }
    const width = page.viewportSize().width;
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });

  test('checkout passes axe with errors shown', async ({ page }) => {
    await signedInCheckout(page);
    await page.goto('/checkout');
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await expect(page.getByTestId('error-summary')).toBeVisible();
    const scan = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(scan.violations).toEqual([]);
  });
});

const CUSTOMER = {
  id: 'c0ffee0000000000000000aa',
  fullName: 'Test Customer',
  email: 'test@example.com',
  mobile: null,
  emailVerified: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

/** MOCKED: a restored customer session (Phase 19A); live backend tests are in client/e2e-live. */
async function mockSignedIn(page) {
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({ json: { success: true, data: { customer: CUSTOMER } } }),
  );
}

test.describe('Phase 12 account (connected in Phase 19A, MOCKED API)', () => {
  test('header account link opens the account area; sections navigate in-app', async ({
    page,
  }, info) => {
    await mockSignedIn(page);
    const desktop = info.project.name === 'desktop-1440';
    // Mobile/tablet: Account lives in the menu drawer (Phase 05); open the route directly.
    await page.goto(desktop ? '/' : '/account');
    await page.evaluate(() => {
      window.__ayraSameDocument = true;
    });
    if (desktop) {
      await page
        .getByRole('link', { name: 'Account, signed in' })
        .filter({ visible: true })
        .first()
        .click();
    }
    // Overview welcome heading is the customer name (AccountWelcome), not a fixed "Your Account." title.
    await expect(page.getByRole('heading', { level: 1, name: 'Test Customer' })).toBeVisible();
    await expect(page.getByText('Welcome back,')).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Account' });
    await nav.getByRole('link', { name: 'Orders' }).click();
    await expect(page.getByTestId('orders-empty')).toBeVisible();
    await nav.getByRole('link', { name: 'Profile' }).click();
    await expect(page.getByRole('textbox', { name: /Full name/ })).toHaveValue('Test Customer');
    expect(await page.evaluate(() => window.__ayraSameDocument)).toBe(true);
  });

  test('guests are sent to sign in with a safe returnTo', async ({ page }) => {
    await page.goto('/account/orders');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign In' })).toBeVisible();
    await expect(page).toHaveURL(/\/account\/sign-in\?returnTo=%2Faccount%2Forders$/);
  });

  test('sign in: local validation first, password never stored', async ({ page }) => {
    await page.goto('/account/sign-in');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByTestId('error-summary')).toBeVisible();
    await page.getByRole('textbox', { name: /Email/ }).fill('test@example.com');
    await page.getByLabel(/^Password/).fill('a-secret-password');
    expect(await storageText(page)).not.toContain('a-secret-password');
    const cookies = await page.context().cookies();
    expect(cookies.filter((cookie) => /session|token|auth|jwt/i.test(cookie.name))).toEqual([]);
  });

  for (const path of [
    '/account',
    '/account/sign-in',
    '/account/register',
    '/account/forgot-password',
    '/account/reset-password',
    '/account/verify-email',
    '/account/addresses',
    '/account/profile',
  ]) {
    test(`axe: ${path}`, async ({ page }) => {
      if (!path.includes('-') && path !== '/account/sign-in') await mockSignedIn(page);
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const scan = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(scan.violations).toEqual([]);
    });
  }
});
