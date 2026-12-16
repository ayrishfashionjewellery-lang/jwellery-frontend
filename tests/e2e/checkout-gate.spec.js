import { expect, test } from './fixtures.js';

const CUSTOMER = {
  id: 'c0ffee0000000000000000aa',
  fullName: 'Test Customer',
  email: 'test@example.com',
  mobile: null,
  emailVerified: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

test.describe('checkout gate and delivery address', () => {
  test('a guest stays on the bag, and a direct checkout URL asks for sign-in', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'ayra:bag:v2',
        JSON.stringify({
          version: 2,
          lines: [
            {
              productId: 'demo-ring-01',
              variantId: 'demo-ring-01--yellow-gold--12',
              options: { metal: 'yellow-gold', size: '12' },
              quantity: 1,
              addedAt: 1,
            },
          ],
        }),
      );
    });
    await page.goto('/bag');
    await page.getByRole('button', { name: 'Proceed to Checkout' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Sign in to continue' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Not Now' }).click();
    await expect(page).toHaveURL(/\/bag$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Shopping Bag' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Proceed to Checkout' }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.goto('/checkout');
    await expect(page).toHaveURL(/\/account\/sign-in\?returnTo=%2Fcheckout/);
    await expect(page.getByRole('button', { name: 'Place Order' })).toHaveCount(0);
  });

  test('address search, a denied location and manual entry work without placing an order', async ({
    page,
  }, info) => {
    await page.route('**/api/v1/auth/session', (route) =>
      route.fulfill({ json: { success: true, data: { customer: CUSTOMER } } }),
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
    await page.route('**/api/v1/geocode/search', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            results: [
              {
                formattedAddress: 'MG Road, Pune, Maharashtra — 411001',
                street: 'MG Road',
                city: 'Pune',
                state: 'Maharashtra',
                pinCode: '411001',
                house: '',
                area: 'Shivaji Nagar',
                landmark: '',
                latitude: 18.52,
                longitude: 73.85,
              },
            ],
          },
        },
      }),
    );
    await page.route('**/api/v1/geocode/reverse', (route) =>
      route.fulfill({
        json: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'lookup failed' } },
      }),
    );
    await page.goto('/account/addresses');
    await page.getByRole('button', { name: 'Add an Address' }).click();
    const map = page.getByTestId('delivery-map');
    const form = page.getByTestId('address-form');
    await expect(map).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(page.getByTestId('reverse-error')).toBeVisible();
    if (info.project.name !== 'desktop-1440') {
      const mapBox = await map.boundingBox();
      const formBox = await form.boundingBox();
      expect(mapBox.y).toBeLessThan(formBox.y);
    }
    await page.getByRole('button', { name: 'Use my current location' }).click();
    await expect(page.getByTestId('location-permission')).toBeVisible();
    await page.getByRole('combobox', { name: /Search for a city/ }).fill('Pune');
    await page.getByRole('option', { name: /MG Road/ }).click();
    await page.getByRole('button', { name: 'Use this location' }).click();
    await expect(page.getByRole('textbox', { name: /City/ })).toHaveValue('Pune');
    await page.getByRole('textbox', { name: /House/ }).fill('18 Residency');
    await page
      .getByRole('checkbox', { name: /confirm this is the delivery address/i })
      .check({ force: true });
    await expect(page.getByRole('button', { name: 'Place Order' })).toHaveCount(0);
  });

  test('checkout shows the map, confirms a search, and still cannot place an order', async ({
    page,
  }, info) => {
    const posts = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET') posts.push(new URL(request.url()).pathname);
    });
    await page.route('**/api/v1/auth/session', (route) =>
      route.fulfill({ json: { success: true, data: { customer: CUSTOMER } } }),
    );
    await page.route('**/api/v1/me/cart', (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return route.fulfill({
        json: {
          success: true,
          data: {
            cart: {
              revision: 1,
              valid: true,
              currency: 'INR',
              merchandiseSubtotalPaise: 18500000,
              lines: [
                {
                  productId: 'demo-ring-01',
                  variantId: 'demo-ring-01--yellow-gold--12',
                  quantity: 1,
                  status: 'available',
                  unitPricePaise: 18500000,
                  availableQuantity: 4,
                  display: { name: 'Aurelia Solitaire Ring', slug: 'demo-ring-01', image: null },
                  variantDescription: 'Yellow Gold · Ring size 12',
                },
              ],
            },
          },
        },
      });
    });
    await page.route('**/api/v1/geocode/search', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            results: [
              {
                formattedAddress: 'MG Road, Pune, Maharashtra — 411001',
                street: 'MG Road',
                city: 'Pune',
                state: 'Maharashtra',
                pinCode: '411001',
                house: '99',
                area: 'Shivaji Nagar',
                landmark: 'College',
                latitude: 18.52,
                longitude: 73.85,
              },
            ],
          },
        },
      }),
    );
    await page.route('**/api/v1/geocode/reverse', (route) =>
      route.fulfill({
        json: { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'lookup failed' } },
      }),
    );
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
              totals: {
                merchandiseSubtotalPaise: null,
                shippingPaise: null,
                taxPaise: null,
                discountPaise: null,
                payablePaise: null,
                currency: 'INR',
              },
              blockers: ['PAYMENT_PROVIDER_UNAVAILABLE'],
            },
          },
        },
      }),
    );

    await page.goto('/checkout');
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByTestId('checkout-shell')).toBeVisible();
    await expect(page.getByTestId('site-header')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Ayrish Jewels, home/ })).toHaveCount(0);
    await expect(page.getByTestId('checkout-footer')).toContainText('© 2026 Ayrish Jewels');
    const map = page.getByTestId('delivery-map');
    await expect(map).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.getByRole('link', { name: 'OpenStreetMap' }).first()).toBeVisible();
    const height = (await map.boundingBox()).height;
    if (info.project.name === 'mobile-390') {
      expect(height).toBeGreaterThanOrEqual(240);
      expect(height).toBeLessThanOrEqual(280);
    } else {
      expect(height).toBeGreaterThanOrEqual(280);
      expect(height).toBeLessThanOrEqual(340);
    }

    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(page.getByTestId('reverse-error')).toBeVisible();
    await page.getByRole('button', { name: 'Use my current location' }).click();
    await expect(page.getByTestId('location-permission')).toBeVisible();

    await page.getByRole('combobox', { name: /Search for a city/ }).fill('Pune');
    await page.getByRole('option', { name: /MG Road/ }).click();
    await expect(page.getByRole('textbox', { name: /City/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Confirm Location' }).click();
    await expect(page.getByRole('textbox', { name: /City/ })).toHaveValue('Pune');
    await expect(page.getByRole('textbox', { name: /Street/ })).toHaveValue('MG Road');
    await expect(page.getByRole('textbox', { name: /House/ })).toHaveValue('99');
    await expect(page.getByRole('textbox', { name: /Landmark/ })).toHaveValue('College');
    await page.getByRole('textbox', { name: /House/ }).fill('18 Residency');
    await page.getByRole('textbox', { name: /Mobile number/ }).fill('9876543210');
    await expect(page.getByRole('checkbox', { name: /Save this address/ })).not.toBeChecked();
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await expect(page.getByTestId('delivery-pending')).toContainText('411001');
    await page.getByRole('button', { name: 'Back to Previous Step' }).click();
    await expect(page.getByRole('textbox', { name: /House/ })).toHaveValue('18 Residency');
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await page.getByRole('button', { name: 'Continue to Review' }).click();
    await expect(page.getByRole('button', { name: 'Place Order' })).toBeDisabled();
    expect(posts.filter((path) => path === '/api/v1/me/addresses')).toEqual([]);
    expect(posts.filter((path) => /\/orders|\/payments/.test(path))).toEqual([]);
  });

  test('a saved default address is selected on checkout and a new one is optional', async ({
    page,
  }) => {
    const posts = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET') posts.push(new URL(request.url()).pathname);
    });
    await page.route('**/api/v1/auth/session', (route) =>
      route.fulfill({ json: { success: true, data: { customer: CUSTOMER } } }),
    );
    await page.route('**/api/v1/me/cart', (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return route.fulfill({
        json: {
          success: true,
          data: {
            cart: {
              revision: 1,
              valid: true,
              currency: 'INR',
              merchandiseSubtotalPaise: 18500000,
              lines: [
                {
                  productId: 'demo-ring-01',
                  variantId: 'demo-ring-01--yellow-gold--12',
                  quantity: 1,
                  status: 'available',
                  unitPricePaise: 18500000,
                  availableQuantity: 4,
                  display: { name: 'Aurelia Solitaire Ring', slug: 'demo-ring-01', image: null },
                },
              ],
            },
          },
        },
      });
    });
    await page.route('**/api/v1/me/addresses', (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return route.fulfill({
        json: {
          success: true,
          data: {
            revision: 1,
            addresses: [
              {
                id: 'addr-home',
                fullName: 'Asha Rao',
                mobile: '9876543210',
                line1: '3 Synthetic Road',
                street: 'MG Road',
                city: 'Pune',
                state: 'Maharashtra',
                pinCode: '411001',
                country: 'IN',
                isDefault: true,
              },
            ],
          },
        },
      });
    });

    await page.goto('/checkout');
    await expect(page.getByRole('button', { name: /Asha Rao/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByText('Default address')).toBeVisible();
    await expect(page.getByRole('textbox', { name: /House/ })).toHaveValue('3 Synthetic Road');
    await page.getByRole('button', { name: 'Add New Address' }).click();
    await expect(page.getByTestId('delivery-map')).toBeVisible();
    await page.getByRole('button', { name: 'Enter address manually' }).click();
    await expect(page.getByRole('textbox', { name: /House/ })).toHaveValue('');
    await expect(page.getByRole('checkbox', { name: /Save this address/ })).toBeVisible();
    await page.getByRole('textbox', { name: /House/ }).fill('18 Residency');
    await page.getByRole('textbox', { name: /City/ }).fill('Pune');
    await page.getByRole('combobox', { name: /State/ }).selectOption('Maharashtra');
    await page.getByRole('textbox', { name: /PIN code/ }).fill('411001');
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await expect(page.getByTestId('delivery-pending')).toBeVisible();
    expect(posts.filter((path) => path === '/api/v1/me/addresses')).toEqual([]);
    await expect(page.getByRole('button', { name: 'Place Order' })).toHaveCount(0);
  });
});
