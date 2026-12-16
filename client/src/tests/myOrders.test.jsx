import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { installMockApi, ok, SAMPLE_CUSTOMER } from './mockApi.js';
import { renderRoute } from './renderWithRouter.jsx';

const active = {
  id: '11111111-1111-4111-8111-111111111111',
  orderNumber: 'AJ-20261216-0001',
  placedAt: '2026-12-16T10:00:00.000Z',
  orderState: 'confirmed',
  paymentState: 'pending',
  fulfilmentState: 'processing',
  refundState: 'none',
  paymentMethod: 'pay_later',
  amountPaidPaise: 0,
  sandbox: false,
  totals: {
    merchandiseSubtotalPaise: 250000,
    shippingPaise: 0,
    taxPaise: 0,
    discountPaise: 0,
    payablePaise: 250000,
    currency: 'INR',
  },
  chargesDetermined: false,
  canCancel: false,
  lines: [
    {
      productName: 'Aurum Ring',
      quantity: 1,
      unitPricePaise: 250000,
      lineSubtotalPaise: 250000,
      finish: 'Yellow gold',
      size: '12',
      image: { url: 'https://cdn.example.com/ring.jpg', alt: 'Aurum Ring' },
    },
    {
      productName: 'Second Piece',
      quantity: 1,
      lineSubtotalPaise: 10000,
      finish: 'Silver',
      size: '10',
    },
    {
      productName: 'Third Piece',
      quantity: 1,
      lineSubtotalPaise: 10000,
    },
  ],
  tracking: {
    stages: [
      { id: 'confirmed', label: 'Order Confirmed', state: 'completed', at: '2026-12-16T10:00:00.000Z' },
      { id: 'processing', label: 'Processing', state: 'current', at: null },
      { id: 'packed', label: 'Packed', state: 'upcoming', at: null },
      { id: 'shipped', label: 'Shipped', state: 'upcoming', at: null },
      { id: 'delivered', label: 'Delivered', state: 'upcoming', at: null },
    ],
    currentStageId: 'processing',
    statusMessage: "We're preparing your order with care.",
    cancelled: null,
  },
};

const cancelled = {
  id: '22222222-2222-4222-8222-222222222222',
  orderNumber: 'AJ-20261216-0002',
  placedAt: '2026-12-15T10:00:00.000Z',
  orderState: 'cancelled',
  paymentState: 'pending',
  fulfilmentState: 'unfulfilled',
  refundState: 'none',
  paymentMethod: 'pay_later',
  amountPaidPaise: 0,
  sandbox: false,
  cancellationReason: 'We cannot deliver to this location.',
  cancelledBy: 'admin',
  cancelledAt: '2026-12-15T12:00:00.000Z',
  totals: {
    merchandiseSubtotalPaise: 100000,
    shippingPaise: 0,
    taxPaise: 0,
    discountPaise: 0,
    payablePaise: 100000,
    currency: 'INR',
  },
  lines: [{ productName: 'Lumen Studs', quantity: 1, lineSubtotalPaise: 100000 }],
  tracking: {
    stages: [{ id: 'confirmed', label: 'Order Confirmed', state: 'completed', at: '2026-12-15T10:00:00.000Z' }],
    currentStageId: 'cancelled',
    statusMessage: 'Your order has been cancelled.',
    cancelled: {
      at: '2026-12-15T12:00:00.000Z',
      by: 'admin',
      reason: 'We cannot deliver to this location.',
      reasonCode: 'location_not_serviceable',
    },
  },
};

function listResponse(items, extra = {}) {
  return [
    200,
    {
      success: true,
      data: { items },
      meta: {
        page: 1,
        pageSize: 10,
        totalItems: items.length,
        totalPages: 1,
        hasNextPage: false,
        accountTotal: 2,
        ...extra,
      },
      requestId: 'req-test',
    },
  ];
}

describe('My Orders', () => {
  it('renders snapshot cards, compact tracking, and a cancelled order without a shipment track', async () => {
    const user = userEvent.setup();
    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/orders?page=1&pageSize=10': listResponse([active, cancelled]),
      'GET /me/orders?page=1&pageSize=10&view=delivered': listResponse([], { accountTotal: 2, totalItems: 0 }),
    });
    renderRoute('/account/orders');

    expect(await screen.findByText('2 orders')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'My Orders' })).toBeInTheDocument();
    expect(screen.getByText('Manage and track your purchases.')).toBeInTheDocument();

    const cards = screen.getAllByTestId('order-card');
    const open = cards[0];
    expect(within(open).getByText('AJ-20261216-0001')).toBeInTheDocument();
    expect(within(open).getByRole('img', { name: 'Aurum Ring' })).toBeInTheDocument();
    expect(within(open).getByText(/Yellow gold/)).toBeInTheDocument();
    expect(within(open).getByText(/Size 12/)).toBeInTheDocument();
    expect(within(open).getByText(/preparing your order/i)).toBeInTheDocument();
    const track = within(open).getByTestId('order-tracking-timeline');
    expect(track).toHaveAttribute('data-compact', 'true');
    expect(track.textContent).not.toMatch(/\d{1,2}:\d{2}/);
    expect(within(open).getByRole('link', { name: 'View & Track Order' })).toHaveAttribute(
      'href',
      '/account/orders/11111111-1111-4111-8111-111111111111',
    );
    expect(within(open).getByRole('button', { name: 'Show 1 more' })).toBeInTheDocument();

    const closed = cards[1];
    expect(within(closed).getByTestId('order-cancellation')).toHaveTextContent(
      'We cannot deliver to this location.',
    );
    expect(within(closed).getByText('Cancelled by Ayrish Jewels')).toBeInTheDocument();
    expect(within(closed).queryByTestId('order-tracking-timeline')).not.toBeInTheDocument();
    expect(within(closed).getByRole('link', { name: 'View Order Details' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Delivered' }));
    expect(await screen.findByTestId('orders-filtered-empty')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      expect(screen.getAllByTestId('order-card')).toHaveLength(2);
    });
  });
});
