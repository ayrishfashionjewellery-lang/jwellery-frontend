import { expect, test } from './fixtures.js';

const CUSTOMER = {
  id: 'c0ffee0000000000000000aa',
  fullName: 'Test Customer',
  email: 'test@example.com',
  mobile: null,
  emailVerified: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

const active = {
  id: '11111111-1111-4111-8111-111111111111',
  orderNumber: 'AJ-20261216-0001',
  placedAt: '2026-12-16T10:00:00.000Z',
  orderState: 'confirmed',
  paymentState: 'pending',
  fulfilmentState: 'shipped',
  refundState: 'none',
  paymentMethod: 'pay_later',
  amountPaidPaise: 0,
  totals: {
    merchandiseSubtotalPaise: 250000,
    shippingPaise: 0,
    taxPaise: 0,
    discountPaise: 0,
    payablePaise: 250000,
    currency: 'INR',
  },
  lines: [
    {
      productName: 'Aurum Ring',
      quantity: 1,
      lineSubtotalPaise: 250000,
      finish: 'Yellow gold',
      size: '12',
      image: { url: 'https://cdn.example.com/ring.jpg', alt: 'Aurum Ring' },
    },
  ],
  tracking: {
    stages: [
      { id: 'confirmed', label: 'Order Confirmed', state: 'completed' },
      { id: 'processing', label: 'Processing', state: 'completed' },
      { id: 'packed', label: 'Packed', state: 'completed' },
      { id: 'shipped', label: 'Shipped', state: 'current' },
      { id: 'delivered', label: 'Delivered', state: 'upcoming' },
    ],
    currentStageId: 'shipped',
    statusMessage: 'Your order is on its way.',
    cancelled: null,
  },
};

test('my orders cards stay within the viewport', async ({ page }, info) => {
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({ json: { success: true, data: { customer: CUSTOMER } } }),
  );
  await page.route('https://cdn.example.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
    }),
  );
  await page.route('**/api/v1/me/orders**', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: { items: [active] },
        meta: {
          page: 1,
          pageSize: 10,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          accountTotal: 1,
        },
      },
    }),
  );

  await page.goto('/account/orders');
  await expect(page.getByRole('heading', { name: 'My Orders' })).toBeVisible();
  await expect(page.getByText('AJ-20261216-0001')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View & Track Order' })).toBeVisible();
  await expect(page.getByTestId('order-tracking-timeline')).toBeVisible();

  if (info.project.name === 'desktop-1440') {
    await expect(page.getByRole('navigation', { name: 'Account' })).toBeVisible();
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflow).toBe(false);
});
