import { ERROR_CODES } from '@jewellery/shared/constants';
import { ApiClientError } from '@jewellery/shared/api';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createOrdersAdapter } from '../services/adapters/ordersAdapter.js';

import { renderRoute } from './renderWithRouter.jsx';

const ORDER_ID_1 = '11111111-1111-4111-8111-111111111111';
const ORDER_ID_2 = '22222222-2222-4222-8222-222222222222';

function makeOrderSummary(overrides = {}) {
  return {
    id: ORDER_ID_1,
    placedAt: '2026-12-11T04:10:00.000Z',
    orderState: 'awaiting_payment',
    paymentState: 'pending',
    fulfilmentState: 'unfulfilled',
    refundState: 'none',
    totals: {
      merchandiseSubtotalPaise: 450000,
      shippingPaise: 15000,
      taxPaise: 5000,
      discountPaise: 0,
      payablePaise: 470000,
      currency: 'INR',
    },
    sandbox: true,
    reconciliationRequired: false,
    reservationState: 'held',
    ...overrides,
  };
}

function makeOrderDetail(overrides = {}) {
  return {
    ...makeOrderSummary(),
    lines: [
      {
        productId: 'prod-1',
        variantId: 'var-1',
        quantity: 2,
        productName: 'Aurelia Solitaire Ring',
        slug: 'aurelia-solitaire-ring',
        sku: 'AYR-R01-YG-12',
        options: { finish: 'gold-tone', size: '12' },
        image: { url: 'https://cdn.ayra.test/ring.webp', alt: 'Aurelia ring', role: 'primary' },
        unitPricePaise: 225000,
        lineSubtotalPaise: 450000,
      },
    ],
    contact: {
      fullName: 'Confidential Customer Name',
      email: 'private-shopper@example.test',
      mobile: '+919876543210',
    },
    deliveryAddress: {
      line1: 'Private Secret Street 42',
      line2: 'Apt 9',
      city: 'Pune',
      state: 'Maharashtra',
      pinCode: '411001',
      country: 'IN',
    },
    reservation: {
      id: '33333333-3333-4333-8333-333333333333',
      state: 'held',
      expiresAt: '2026-12-11T04:25:00.000Z',
      changedAt: '2026-12-11T04:10:00.000Z',
    },
    paymentProvider: 'sandbox',
    paymentReference: 'pay-ref-001',
    reconciliationReason: null,
    shipment: null,
    audit: [
      { event: 'placed', actor: 'customer', at: '2026-12-11T04:10:00.000Z' },
      { event: 'payment-initiated', actor: 'customer', at: '2026-12-11T04:11:00.000Z' },
    ],
    ...overrides,
  };
}

describe('Phase 18C orders adapter contract & safety boundary', () => {
  it('forces live API mode in production, exposes zero mutation methods, and validates UUID queries', async () => {
    const stubClient = {
      get: vi.fn(async (url) => {
        if (url === `/admin/orders/${ORDER_ID_1}`) {
          return { data: { order: makeOrderDetail() } };
        }
        return {
          data: { items: [makeOrderSummary()] },
          meta: { page: 1, pageSize: 12, totalItems: 1, totalPages: 1, hasNextPage: false },
        };
      }),
    };

    const adapter = createOrdersAdapter({
      mode: 'preview',
      isProduction: true,
      apiClient: stubClient,
    });
    expect(adapter.mode).toBe('api');
    expect(adapter.isPreview).toBe(false);
    expect(adapter).not.toHaveProperty('expire');
    expect(adapter).not.toHaveProperty('reconcile');
    expect(adapter).not.toHaveProperty('fulfil');
    expect(adapter).not.toHaveProperty('cancel');
    expect(adapter).not.toHaveProperty('requestRefund');

    await expect(adapter.listOrders({ id: 'john@example.com' })).rejects.toThrow(
      /valid exact order UUID/i,
    );
    expect(stubClient.get).not.toHaveBeenCalled();

    await adapter.listOrders({
      id: ORDER_ID_1,
      orderState: 'awaiting_payment',
      paymentState: 'pending',
      fulfilmentState: 'unfulfilled',
      reservationState: 'held',
      reconciliationRequired: 'false',
      page: 2,
      pageSize: 12,
    });
    expect(stubClient.get).toHaveBeenCalledWith(
      `/admin/orders?page=2&pageSize=12&id=${ORDER_ID_1}&orderState=awaiting_payment&paymentState=pending&fulfilmentState=unfulfilled&reservationState=held&reconciliationRequired=false`,
      expect.any(Object),
    );

    const sanitized = await adapter.getOrderDetail(ORDER_ID_1);
    expect(sanitized.contact).toBeUndefined();
    expect(sanitized.deliveryAddress).toBeUndefined();
    expect(sanitized.deliveryRegion).toEqual({ city: 'Pune', state: 'Maharashtra', country: 'IN' });
  });

  it('handles HTTP 503 unavailable commerce storage cleanly in summary vs non-available modes', async () => {
    const unavailableClient = {
      get: vi.fn().mockRejectedValue(
        new ApiClientError({
          status: 503,
          code: ERROR_CODES.SERVICE_UNAVAILABLE,
          message: 'Commerce write storage is unavailable',
        }),
      ),
    };
    const api = createOrdersAdapter({
      mode: 'api',
      isProduction: true,
      apiClient: unavailableClient,
    });
    const summary = await api.getOrderSummaryCounts();
    expect(summary.available).toBe(false);
    expect(summary.totalOrders).toBeNull();
    await expect(api.listOrders()).rejects.toThrow(/unavailable/i);
  });
});

describe('Phase 18C Orders, OrderDetail, Reconciliation & Overview UI', () => {
  it('distinguishes 503 unavailable storage vs empty queue and renders filtered live orders', async () => {
    const user = userEvent.setup();
    const calls = [];
    const adapter = {
      mode: 'api',
      isPreview: false,
      getOrderSummaryCounts: vi.fn().mockResolvedValue({
        available: true,
        totalOrders: 2,
        awaitingPaymentCount: 1,
        awaitingFulfilmentCount: 1,
        reconciliationCount: 1,
      }),
      listOrders: vi.fn(async (params) => {
        calls.push(params);
        if (params.orderState === 'cancelled') {
          return {
            items: [],
            meta: { page: 1, pageSize: 12, totalItems: 0, totalPages: 1, hasNextPage: false },
          };
        }
        return {
          items: [
            makeOrderSummary(),
            makeOrderSummary({
              id: ORDER_ID_2,
              orderState: 'confirmed',
              paymentState: 'reconciliation_required',
              reservationState: 'committed',
              reconciliationRequired: true,
            }),
          ],
          meta: { page: 1, pageSize: 12, totalItems: 2, totalPages: 1, hasNextPage: false },
        };
      }),
    };

    renderRoute('/orders', { ordersAdapter: adapter });

    expect(await screen.findByRole('link', { name: `Order ${ORDER_ID_1}` })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: `Order ${ORDER_ID_2}` })).toBeInTheDocument();
    expect(screen.getAllByText('₹4,700').length).toBeGreaterThanOrEqual(2);

    // Filter by cancelled -> empty 200 result
    await user.click(screen.getByText('Filters', { selector: 'summary' }));
    await user.selectOptions(screen.getByLabelText('Order state', { exact: true }), 'cancelled');
    expect(await screen.findByText(/No orders match your filters/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(await screen.findByRole('link', { name: `Order ${ORDER_ID_1}` })).toBeInTheDocument();

    // Verify 503 state is distinct from empty 200 queue
    renderRoute('/orders', {
      ordersAdapter: {
        getOrderSummaryCounts: vi.fn().mockResolvedValue({ available: false }),
        listOrders: vi.fn().mockRejectedValue(
          new ApiClientError({
            status: 503,
            code: ERROR_CODES.SERVICE_UNAVAILABLE,
            message: 'Commerce storage index migration required',
          }),
        ),
      },
    });
    expect(await screen.findByText(/Order monitoring unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/No orders recorded yet/i)).not.toBeInTheDocument();
  });

  it('renders immutable snapshots, INR totals (preserving nulls), reservation, audit, and zero PII/mutations on OrderDetail', async () => {
    const adapter = {
      getOrderDetail: vi.fn().mockResolvedValue({
        id: ORDER_ID_2,
        placedAt: '2026-12-11T04:10:00.000Z',
        orderState: 'expired',
        paymentState: 'reconciliation_required',
        fulfilmentState: 'unfulfilled',
        refundState: 'requested',
        totals: {
          merchandiseSubtotalPaise: 450000,
          shippingPaise: null,
          taxPaise: null,
          discountPaise: null,
          payablePaise: null,
          currency: 'INR',
        },
        sandbox: true,
        lines: makeOrderDetail().lines,
        shipment: null,
        deliveryRegion: { city: 'Pune', state: 'Maharashtra', country: 'IN' },
        reservation: {
          id: '33333333-3333-4333-8333-333333333333',
          state: 'released',
          expiresAt: '2026-12-11T04:25:00.000Z',
          changedAt: '2026-12-11T04:26:00.000Z',
        },
        paymentProvider: 'sandbox',
        paymentReference: 'pay-ref-002',
        reconciliationRequired: true,
        reconciliationReason: 'payment-after-reservation',
        audit: [
          { event: 'placed', actor: 'customer', at: '2026-12-11T04:10:00.000Z' },
          {
            event: 'payment-after-reservation',
            actor: 'provider:sandbox',
            at: '2026-12-11T04:27:00.000Z',
          },
        ],
      }),
    };

    renderRoute(`/orders/${ORDER_ID_2}`, { ordersAdapter: adapter });

    expect((await screen.findAllByText('Aurelia Solitaire Ring'))[0]).toBeVisible();
    expect(screen.getByText(/× ₹2,250/)).toBeInTheDocument();
    expect(screen.getAllByText('₹4,500').length).toBeGreaterThan(0);
    await userEvent.setup().click(screen.getByText('Payment information', { selector: 'h2' }));
    expect(screen.getAllByText('Unavailable / Pending').length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText(/payment-after-reservation/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/no funds have been returned/i)).toBeInTheDocument();

    // Zero customer PII exposed and zero commercial mutation controls
    expect(screen.queryByText(/private-shopper@example\.test/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Private Secret Street/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Mark as paid|Cancel Order|Issue Refund|Ship Order/i }),
    ).not.toBeInTheDocument();
  });

  describe('commerce operations notice follows server capabilities', () => {
    const listOrders = vi.fn().mockResolvedValue({
      items: [makeOrderSummary()],
      meta: { page: 1, pageSize: 12, totalItems: 1, totalPages: 1, hasNextPage: false },
    });
    const render = (getStats) =>
      renderRoute('/orders', {
        ordersAdapter: {
          getOrderSummaryCounts: vi.fn().mockResolvedValue({ available: false }),
          listOrders,
          getStats,
        },
      });

    it('does not claim operations are disabled when pay-later is enabled', async () => {
      render(
        vi.fn().mockResolvedValue({
          capabilities: { payLaterOrders: true, onlinePayments: false },
        }),
      );
      expect(await screen.findByText(/Pay-later orders are enabled\./)).toBeInTheDocument();
      expect(screen.getByText(/Online payment capture is not enabled/)).toBeInTheDocument();
      expect(screen.queryByText(/Commercial operations are disabled/)).not.toBeInTheDocument();
    });

    it('keeps the disabled notice when pay-later and online payments are both off', async () => {
      render(
        vi.fn().mockResolvedValue({
          capabilities: { payLaterOrders: false, onlinePayments: false },
        }),
      );
      expect(await screen.findByText(/Commercial operations are disabled\./)).toBeInTheDocument();
    });

    it('reports online payments enabled without pay-later wording', async () => {
      render(
        vi.fn().mockResolvedValue({
          capabilities: { payLaterOrders: false, onlinePayments: true },
        }),
      );
      expect(await screen.findByText(/Online payments are enabled\./)).toBeInTheDocument();
      expect(screen.queryByText(/Commercial operations are disabled/)).not.toBeInTheDocument();
    });

    it('never asserts disabled when capabilities cannot be read', async () => {
      render(vi.fn().mockRejectedValue(new Error('boom')));
      expect(await screen.findByText(/status unavailable/i)).toBeInTheDocument();
      expect(screen.queryByText(/Commercial operations are disabled/)).not.toBeInTheDocument();
    });
  });

  it('monitors reconciliation queue strictly with reconciliationRequired=true', async () => {
    const listOrders = vi.fn().mockResolvedValue({
      items: [
        makeOrderSummary({
          id: ORDER_ID_2,
          paymentState: 'reconciliation_required',
          reconciliationRequired: true,
        }),
      ],
      meta: { page: 1, pageSize: 12, totalItems: 1, totalPages: 1, hasNextPage: false },
    });

    renderRoute('/orders/reconciliation', { ordersAdapter: { listOrders } });

    expect(await screen.findByText(ORDER_ID_2)).toBeInTheDocument();
    await waitFor(() => {
      expect(listOrders).toHaveBeenCalledWith(
        expect.objectContaining({ reconciliationRequired: 'true' }),
        expect.any(Object),
      );
    });
    expect(screen.getByText(/payment-amount-or-currency-mismatch/i)).toBeInTheDocument();
  });

  it('displays live sandbox order counts on OverviewPage from consolidated dashboard summary', async () => {
    const catalogueAdapter = {
      mode: 'api',
      isPreview: false,
      getDashboardSummary: vi.fn().mockResolvedValue({
        isPreview: false,
        products: { total: 2, active: 2, draft: 0, archived: 0 },
        taxonomy: { categories: 1, collections: 1 },
        customers: { total: 3 },
        orders: {
          available: true,
          scope: 'sandbox',
          total: 14,
          pending: 5,
          recent: [
            {
              id: ORDER_ID_1,
              placedAt: '2026-12-11T04:10:00.000Z',
              orderState: 'awaiting_payment',
              paymentState: 'pending',
              fulfilmentState: 'unfulfilled',
            },
          ],
        },
        inventory: {
          lowStockVariants: 0,
          outOfStockVariants: 0,
          uninitializedVariants: 0,
          lowStockThreshold: 3,
        },
        attention: [],
        sales: { available: false, reason: 'COMMERCIAL_PURCHASING_DISABLED' },
      }),
    };

    renderRoute('/', { catalogueAdapter });

    expect(await screen.findByText('Sandbox Orders')).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('5 awaiting payment · Non-commercial sandbox')).toBeInTheDocument();
    expect(screen.getByText('Recent Sandbox Orders')).toBeInTheDocument();
    expect(screen.getByText(`#${ORDER_ID_1.slice(0, 8)}`)).toBeInTheDocument();
  });
});
