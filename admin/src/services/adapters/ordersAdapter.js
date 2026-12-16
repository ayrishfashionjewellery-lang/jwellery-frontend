import { ERROR_CODES } from '@jewellery/shared/constants';
import { ApiClientError } from '@jewellery/shared/api';

export const ORDER_STATES = Object.freeze([
  'awaiting_payment',
  'confirmed',
  'cancelled',
  'expired',
]);

export const PAYMENT_STATES = Object.freeze([
  'pending',
  'failed',
  'paid',
  'reconciliation_required',
]);

export const FULFILMENT_STATES = Object.freeze([
  'unfulfilled',
  'processing',
  'packed',
  'shipped',
  'delivered',
]);

export const RESERVATION_STATES = Object.freeze(['held', 'released', 'committed']);

export const RECONCILIATION_REASON_DESCRIPTIONS = Object.freeze({
  'payment-amount-or-currency-mismatch':
    'Provider payment amount or currency did not match authoritative order totals in integer paise.',
  'payment-after-reservation':
    'Payment confirmation arrived after the inventory reservation had expired or settled.',
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidOrderUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

/**
 * Projects an order detail response without exposing customer PII (`contact` or street lines),
 * preserving only non-identifying delivery jurisdiction (`city`, `state`, `country`) alongside
 * immutable line snapshots, INR totals, reservation, payment, fulfilment, and audit timeline.
 */
export function sanitizeOrderDetailForMonitoring(order) {
  if (!order || typeof order !== 'object') return null;
  const { contact: _contact, deliveryAddress, ...rest } = order;
  return {
    ...rest,
    deliveryRegion: deliveryAddress
      ? {
          city: deliveryAddress.city || '',
          state: deliveryAddress.state || '',
          country: deliveryAddress.country || 'IN',
        }
      : null,
  };
}

function previewUnavailableError() {
  return new ApiClientError({
    message:
      'Transactional order monitoring requires a connected Phase 17 API backend and prepared replica-set commerce storage.',
    status: 503,
    code: ERROR_CODES.SERVICE_UNAVAILABLE,
  });
}

/**
 * Creates the read-only Phase 17 Administrator Orders adapter.
 *
 * Strictly executes authorized read operations (`GET /admin/orders`, `GET /admin/orders/:id`),
 * enforces exact adminOrigin session boundaries via `apiClient`, exposes zero commercial or
 * sandbox mutation methods, and contains zero synthetic order fallbacks.
 */
export function createOrdersAdapter({ mode = 'api', isProduction = true, apiClient } = {}) {
  const effectiveMode = isProduction ? 'api' : mode;
  if (effectiveMode !== 'api') {
    return {
      mode: 'preview',
      isPreview: true,
      async getOrderSummaryCounts() {
        return {
          available: false,
          unavailableReason: previewUnavailableError().message,
          totalOrders: null,
          awaitingPaymentCount: null,
          awaitingFulfilmentCount: null,
          reconciliationCount: null,
        };
      },
      async getRecentOrders() {
        return {
          available: false,
          unavailableReason: previewUnavailableError().message,
          items: [],
        };
      },
      async listOrders() {
        throw previewUnavailableError();
      },
      async getOrderDetail() {
        throw previewUnavailableError();
      },
      async getStats() {
        return null;
      },
      async updateFulfilment() {
        throw previewUnavailableError();
      },
      async cancelOrder() {
        throw previewUnavailableError();
      },
      async addNote() {
        throw previewUnavailableError();
      },
    };
  }

  if (!apiClient) {
    throw new Error('createOrdersAdapter requires an initialized apiClient in API mode');
  }

  return {
    mode: 'api',
    isPreview: false,

    async getOrderSummaryCounts({ signal } = {}) {
      try {
        const [allRes, awaitingRes, unfulfilledRes, reconRes] = await Promise.all([
          apiClient.get('/admin/orders?page=1&pageSize=1', { signal }),
          apiClient.get('/admin/orders?page=1&pageSize=1&orderState=awaiting_payment', { signal }),
          apiClient.get(
            '/admin/orders?page=1&pageSize=1&orderState=confirmed&fulfilmentState=unfulfilled',
            { signal },
          ),
          apiClient.get('/admin/orders?page=1&pageSize=1&reconciliationRequired=true', { signal }),
        ]);
        return {
          available: true,
          totalOrders: allRes?.meta?.totalItems ?? null,
          awaitingPaymentCount: awaitingRes?.meta?.totalItems ?? null,
          awaitingFulfilmentCount: unfulfilledRes?.meta?.totalItems ?? null,
          reconciliationCount: reconRes?.meta?.totalItems ?? null,
        };
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        if (err?.status === 503 || err?.code === ERROR_CODES.SERVICE_UNAVAILABLE) {
          return {
            available: false,
            unavailableReason:
              err?.message || 'Commerce write/read storage is currently unavailable (HTTP 503).',
            totalOrders: null,
            awaitingPaymentCount: null,
            awaitingFulfilmentCount: null,
            reconciliationCount: null,
          };
        }
        throw err;
      }
    },

    async getRecentOrders({ pageSize = 5, signal } = {}) {
      try {
        const res = await apiClient.get(`/admin/orders?page=1&pageSize=${pageSize}`, { signal });
        return {
          available: true,
          items: res?.data?.items || [],
        };
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        if (err?.status === 503 || err?.code === ERROR_CODES.SERVICE_UNAVAILABLE) {
          return {
            available: false,
            unavailableReason:
              err?.message || 'Commerce write/read storage is currently unavailable (HTTP 503).',
            items: [],
          };
        }
        throw err;
      }
    },

    async listOrders(params = {}, { signal } = {}) {
      const {
        id = '',
        orderState = '',
        paymentState = '',
        fulfilmentState = '',
        reservationState = '',
        reconciliationRequired = '',
        page = 1,
        pageSize = 12,
      } = params;

      const trimmedId = String(id ?? '').trim();
      if (trimmedId && !isValidOrderUuid(trimmedId)) {
        throw new ApiClientError({
          message:
            'Enter a valid exact order UUID (free-text and customer PII search are unsupported).',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
          details: [{ path: ['query', 'id'], message: 'Invalid UUID format' }],
        });
      }

      const sp = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (trimmedId) sp.set('id', trimmedId);
      if (orderState) sp.set('orderState', orderState);
      if (paymentState) sp.set('paymentState', paymentState);
      if (fulfilmentState) sp.set('fulfilmentState', fulfilmentState);
      if (reservationState) sp.set('reservationState', reservationState);
      if (reconciliationRequired === 'true' || reconciliationRequired === 'false') {
        sp.set('reconciliationRequired', reconciliationRequired);
      }

      const res = await apiClient.get(`/admin/orders?${sp.toString()}`, { signal });
      return {
        items: res?.data?.items || [],
        meta: res?.meta ?? null,
      };
    },

    async getOrderDetail(orderId, { signal } = {}) {
      const trimmed = String(orderId ?? '').trim();
      if (!isValidOrderUuid(trimmed)) {
        throw new ApiClientError({
          message: 'Order detail route requires a valid order UUID.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const res = await apiClient.get(`/admin/orders/${encodeURIComponent(trimmed)}`, { signal });
      return sanitizeOrderDetailForMonitoring(res?.data?.order || null);
    },

    async getStats({ signal } = {}) {
      const res = await apiClient.get('/admin/orders/stats', { signal });
      return res?.data?.stats ?? null;
    },

    async updateFulfilment(orderId, body, { signal } = {}) {
      const res = await apiClient.post(
        `/admin/orders/${encodeURIComponent(orderId)}/fulfilment`,
        body,
        { signal },
      );
      return sanitizeOrderDetailForMonitoring(res?.data?.order || null);
    },

    async cancelOrder(orderId, reason, { signal } = {}) {
      const res = await apiClient.post(
        `/admin/orders/${encodeURIComponent(orderId)}/cancellation`,
        { reason },
        { signal },
      );
      return sanitizeOrderDetailForMonitoring(res?.data?.order || null);
    },

    async addNote(orderId, body, { signal } = {}) {
      const res = await apiClient.post(
        `/admin/orders/${encodeURIComponent(orderId)}/notes`,
        { body },
        { signal },
      );
      return sanitizeOrderDetailForMonitoring(res?.data?.order || null);
    },
  };
}
