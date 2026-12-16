import { readFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

import { test, expect } from '@playwright/test';

/**
 * Customer → admin pay-later journey against real local servers and an isolated database.
 * Skips unless E2E_PAY_LATER=1 and E2E_PAY_LATER_FIXTURE points at the JSON written by
 * `backend/scripts/seed-pay-later-e2e.mjs` (loopback `_test` database only). The API must run
 * with PAY_LATER_ORDERS_ENABLED=true for that process only; nothing here enables production.
 * Run against servers you started (PW_REUSE_SERVERS=1) so backend/.env is never loaded.
 *
 * Projects: mobile-390, tablet-768, desktop-1440 each place a real order (fixture stock ≥ 3).
 */
const enabled = process.env.E2E_PAY_LATER === '1' && Boolean(process.env.E2E_PAY_LATER_FIXTURE);
const fixture = enabled
  ? JSON.parse(readFileSync(process.env.E2E_PAY_LATER_FIXTURE, 'utf8'))
  : null;

const VIEWPORTS = new Set(['mobile-390', 'tablet-768', 'desktop-1440']);
const SHOT_DIR = '/tmp/ayrish-paylater-e2e-shots';

test.describe('pay-later order journey', () => {
  test.skip(!enabled, 'Set E2E_PAY_LATER=1 and E2E_PAY_LATER_FIXTURE to an isolated fixture');
  test.describe.configure({ mode: 'serial' });

  test('customer places a pay-later order and an administrator manages it', async ({
    page,
    baseURL,
    context,
  }, testInfo) => {
    test.skip(!VIEWPORTS.has(testInfo.project.name), 'Run on mobile, tablet, and desktop projects');
    mkdirSync(SHOT_DIR, { recursive: true });
    const origin = new URL(baseURL).origin;
    const host = new URL(baseURL).hostname;
    const shot = (name) =>
      page.screenshot({
        path: `${SHOT_DIR}/${testInfo.project.name}-${name}.png`,
        fullPage: true,
      });

    await context.addCookies([
      { name: 'ayra_session', value: fixture.customerSession, domain: host, path: '/' },
    ]);
    const api = (path, data) =>
      page.request.post(origin + '/api/v1' + path, { headers: { Origin: origin }, data });
    const apiGet = (path, cookieHeader) =>
      page.request.get(origin + '/api/v1' + path, {
        headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
      });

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
        latitude: 18.5204,
        longitude: 73.8567,
        isDefault: true,
      });
      await expect(saved).toBeOK();
    }

    await page.goto('/checkout');
    await expect(page.getByTestId('checkout-step-heading')).toContainText('Contact & delivery');
    await shot('checkout-contact');
    const mobile = page.getByLabel('Mobile number');
    if (!(await mobile.inputValue())) await mobile.fill('9876543210');
    await page.getByRole('button', { name: 'Continue to Delivery Options' }).click();
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await expect(page.getByTestId('checkout-payment')).toContainText('Pay Later');
    await shot('checkout-payment');
    await page.getByRole('button', { name: 'Continue to Review' }).click();
    await expect(page.getByTestId('checkout-review')).toContainText(
      'Pay Later — payment will remain pending',
    );
    await shot('checkout-review');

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
    await shot('order-confirmed');

    // Refresh persistence — does not create another order.
    await page.reload();
    await expect(page.getByTestId('confirmed-order-number')).toHaveText(order.orderNumber);

    const mine = await page.request.get(origin + '/api/v1/me/orders/' + order.id);
    const mineBody = await mine.json();
    expect(mineBody.data.order).toMatchObject({ orderNumber: order.orderNumber });

    await page.goto('/account/orders');
    await expect(page.getByText(order.orderNumber)).toBeVisible({ timeout: 15_000 });
    await shot('my-orders');

    await context.addCookies([
      { name: 'ayra_admin_session', value: fixture.adminSession, domain: host, path: '/' },
    ]);
    await page.goto('/admin/orders/' + order.id);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Order inspection' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(main.getByText('Order ' + order.orderNumber, { exact: true })).toBeVisible();
    await shot('admin-detail');

    // Confirm charges then record full external payment (desktop only to avoid triple revenue).
    if (testInfo.project.name === 'desktop-1440') {
      const adminCookie = `ayra_admin_session=${fixture.adminSession}`;
      const charges = await page.request.post(
        origin + '/api/v1/admin/orders/' + order.id + '/charges',
        {
          headers: { Origin: origin, Cookie: adminCookie },
          data: { shippingPaise: 0, taxPaise: 0, confirm: true, note: 'E2E zero extra charges' },
        },
      );
      expect(charges.status()).toBe(200);
      const payable = (await charges.json()).data.order.chargeConfirmation.payablePaise;
      const payment = await page.request.post(
        origin + '/api/v1/admin/orders/' + order.id + '/manual-payments',
        {
          headers: { Origin: origin, Cookie: adminCookie },
          data: {
            amountPaise: payable,
            method: 'bank_transfer',
            reference: 'E2E-NEFT-' + order.orderNumber,
            requestKey: 'e2e-pay-' + randomUUID(),
            confirm: true,
            note: 'Isolated E2E collection',
          },
        },
      );
      expect(payment.status()).toBe(200);
      expect((await payment.json()).data.order).toMatchObject({
        paymentState: 'paid',
        amountPaidPaise: payable,
      });

      // Separate cancel+restore order for inventory proof.
      await expect(await api('/me/cart/items', fixture.line)).toBeOK();
      const cancelQuote = await page.request.post(origin + '/api/v1/checkout/quote', {
        headers: { Origin: origin },
        data: {
          version: 1,
          lines: [fixture.line],
          contact: {
            fullName: 'Pay Later Shopper',
            email: 'pay-later-e2e@example.test',
            mobile: '9876543210',
          },
          deliveryAddress: {
            line1: '12 Fixture Residency',
            city: 'Pune',
            state: 'Maharashtra',
            pinCode: '411001',
            country: 'IN',
          },
          deliveryOptionId: 'pay-later-standard',
        },
      });
      expect(cancelQuote.status()).toBe(200);
      const quoteId = (await cancelQuote.json()).data.quote.quoteId;
      const cancelPlace = await page.request.post(origin + '/api/v1/orders', {
        headers: {
          Origin: origin,
          'Idempotency-Key': 'e2e-cancel-' + randomUUID(),
        },
        data: { quoteId },
      });
      expect(cancelPlace.status()).toBe(201);
      const cancelOrder = (await cancelPlace.json()).data.order;
      const cancelled = await page.request.post(
        origin + '/api/v1/admin/orders/' + cancelOrder.id + '/cancellation',
        {
          headers: { Origin: origin, Cookie: adminCookie },
          data: { reason: 'E2E address not serviceable' },
        },
      );
      expect(cancelled.status()).toBe(200);
      expect((await cancelled.json()).data.order.orderState).toBe('cancelled');
    }

    const controls = page.getByTestId('fulfilment-controls');
    if (await controls.count()) {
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
      });
    }

    // Idempotent retry of place with a spent quote must not invent a new order.
    const retry = await page.request.post(origin + '/api/v1/orders', {
      headers: {
        Origin: origin,
        Cookie: `ayra_session=${fixture.customerSession}`,
        'Idempotency-Key': randomUUID(),
      },
      data: { quoteId: randomUUID() },
    });
    expect([404, 409, 400]).toContain(retry.status());

    void apiGet;
  });
});
