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
});
