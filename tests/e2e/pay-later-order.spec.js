import { readFileSync } from 'node:fs';

import { test, expect } from '@playwright/test';

/**
 * Customer → admin pay-later journey against real local servers and an isolated database.
 * Skips unless E2E_PAY_LATER=1 and E2E_PAY_LATER_FIXTURE points at the JSON written by
 * `backend/scripts/seed-pay-later-e2e.mjs` (loopback `_test` database only). The API must run
 * with PAY_LATER_ORDERS_ENABLED=true for that process only; nothing here enables production.
 * Run against servers you started (PW_REUSE_SERVERS=1) so backend/.env is never loaded.
 */
const enabled = process.env.E2E_PAY_LATER === '1' && Boolean(process.env.E2E_PAY_LATER_FIXTURE);
const fixture = enabled
  ? JSON.parse(readFileSync(process.env.E2E_PAY_LATER_FIXTURE, 'utf8'))
  : null;

test.describe('pay-later order journey', () => {
  test.skip(!enabled, 'Set E2E_PAY_LATER=1 and E2E_PAY_LATER_FIXTURE to an isolated fixture');
  test.describe.configure({ mode: 'serial' });

  test('customer places a pay-later order and an administrator opens it', async ({
    page,
    baseURL,
    context,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440', 'Stock-consuming journey runs once');
    const origin = new URL(baseURL).origin;
    const host = new URL(baseURL).hostname;
    await context.addCookies([
      { name: 'ayra_session', value: fixture.customerSession, domain: host, path: '/' },
    ]);
    const api = (path, data) =>
      page.request.post(origin + '/api/v1' + path, { headers: { Origin: origin }, data });

    await expect(await api('/me/cart/items', fixture.line)).toBeOK();
    const addresses = await page.request.get(origin + '/api/v1/me/addresses');
    if (!(await addresses.json()).data.addresses.length) {
      const saved = await api('/me/addresses', {
        fullName: 'Pay Later Shopper',
        mobile: '9876543210',
        line1: '12 Fixture Residency',
        city: 'Pune',
        state: 'Maharashtra',
        pinCode: '411001',
        country: 'IN',
        isDefault: true,
      });
      await expect(saved).toBeOK();
    }

    await page.goto('/checkout');
    await expect(page.getByTestId('checkout-step-heading')).toContainText('Contact & delivery');
    const mobile = page.getByLabel('Mobile number');
    if (!(await mobile.inputValue())) await mobile.fill('9876543210');
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await expect(page.getByTestId('checkout-payment')).toContainText('Pay Later');
    await page.getByRole('button', { name: 'Continue to Review' }).click();
    await expect(page.getByTestId('checkout-review')).toContainText(
      'Pay Later — payment will remain pending',
    );

    const placeOrder = page.getByTestId('place-order');
    await expect(placeOrder).toBeEnabled({ timeout: 15_000 });
    const placed = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/orders') && response.request().method() === 'POST',
    );
    await placeOrder.click();
    const response = await placed;
    expect(response.status()).toBe(201);
    const order = (await response.json()).data.order;
    expect(order).toMatchObject({
      paymentMethod: 'pay_later',
      orderState: 'confirmed',
      paymentState: 'pending',
      sandbox: false,
    });
    expect(order.orderNumber).toMatch(/^AJ-\d{8}-\d{4}$/);

    await expect(page).toHaveURL(new RegExp('/order-confirmed/' + order.id));
    await expect(page.getByTestId('confirmed-order-number')).toHaveText(order.orderNumber);
    await expect(page.getByTestId('order-confirmed-page')).toContainText('Pay Later');

    const mine = await page.request.get(origin + '/api/v1/me/orders/' + order.id);
    expect((await mine.json()).data.order).toMatchObject({ orderNumber: order.orderNumber });

    await context.addCookies([
      { name: 'ayra_admin_session', value: fixture.adminSession, domain: host, path: '/' },
    ]);
    await page.goto('/admin/orders/' + order.id);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Order inspection' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(main.getByText('Order ' + order.orderNumber, { exact: true })).toBeVisible();
    const controls = page.getByTestId('fulfilment-controls');
    const fulfilled = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/admin/orders/' + order.id + '/fulfilment') &&
        response.request().method() === 'POST',
    );
    await controls.getByRole('button', { name: 'Start Processing' }).click();
    const fulfilment = await fulfilled;
    expect(fulfilment.status()).toBe(200);
    expect((await fulfilment.json()).data.order).toMatchObject({
      orderNumber: order.orderNumber,
      paymentMethod: 'pay_later',
      fulfilmentState: 'processing',
      paymentState: 'pending',
    });
  });
});
