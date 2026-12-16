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
const ORDER_NUMBER_RE = /^AJ-\d{8}-\d{4}$/i;

export function isValidOrderUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export function isValidOrderNumber(value) {
  return typeof value === 'string' && ORDER_NUMBER_RE.test(value.trim());
}

/**
 * List-safe projection: no street lines or contact details.
 * Detail views keep the full admin payload (contact, address, coordinates).
 */
export function sanitizeOrderListItem(order) {
  if (!order || typeof order !== 'object') return null;
  const { contact: _c, deliveryAddress: _d, ...rest } = order;
  return rest;
}

function previewUnavailableError() {
  return new ApiClientError({
    message:
      'Transactional order monitoring requires a connected Phase 17 API backend and prepared replica-set commerce storage.',
    status: 503,
    code: ERROR_CODES.SERVICE_UNAVAILABLE,
  });
}

function emptySummary(reason) {
  return {
    available: false,
    unavailableReason: reason,
    totalOrders: null,
    awaitingPaymentCount: null,
    awaitingFulfilmentCount: null,
    reconciliationCount: null,
    payLaterPaymentPending: null,
    collectedRevenuePaise: null,
    confirmedOrders: null,
    processingOrders: null,
    packedOrders: null,
    shippedOrders: null,
    deliveredOrders: null,
    cancelledOrders: null,
  };
}

/**
 * Creates the Administrator Orders adapter for monitoring and fulfilment.
 */
export function createOrdersAdapter({ mode = 'api', isProduction = true, apiClient } = {}) {
  const effectiveMode = isProduction ? 'api' : mode;
  if (effectiveMode !== 'api') {
    return {
      mode: 'preview',
      isPreview: true,
      async getOrderSummaryCounts() {
        return emptySummary(previewUnavailableError().message);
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
      async confirmCharges() {
        throw previewUnavailableError();
      },
      async recordManualPayment() {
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

    async getStats({ signal } = {}) {
      const res = await apiClient.get('/admin/orders/stats', { signal });
      return res?.data?.stats ?? null;
    },

    async getOrderSummaryCounts({ signal } = {}) {
      try {
        const stats = await this.getStats({ signal });
        if (!stats) return emptySummary('Order statistics are unavailable.');
        const awaitingSandbox = stats.orderState?.awaiting_payment ?? 0;
        const payLaterPending = stats.payLaterPaymentPending ?? 0;
        return {
          available: true,
          totalOrders: stats.totalOrders ?? 0,
          awaitingPaymentCount: awaitingSandbox + payLaterPending,
          awaitingFulfilmentCount: stats.confirmedUnfulfilled ?? 0,
          reconciliationCount: stats.paymentState?.reconciliation_required ?? 0,
          payLaterPaymentPending: payLaterPending,
          collectedRevenuePaise: stats.collectedRevenuePaise ?? 0,
          confirmedOrders: stats.confirmedOrders ?? 0,
          processingOrders: stats.processingOrders ?? 0,
          packedOrders: stats.packedOrders ?? 0,
          shippedOrders: stats.shippedOrders ?? 0,
          deliveredOrders: stats.deliveredOrders ?? 0,
          cancelledOrders: stats.cancelledOrders ?? 0,
          capabilities: stats.capabilities ?? null,
        };
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        if (err?.status === 503 || err?.code === ERROR_CODES.SERVICE_UNAVAILABLE) {
          return emptySummary(
            err?.message || 'Commerce write/read storage is currently unavailable (HTTP 503).',
          );
        }
        throw err;
      }
    },

    async getRecentOrders({ pageSize = 5, signal } = {}) {
      try {
        const res = await apiClient.get(`/admin/orders?page=1&pageSize=${pageSize}`, { signal });
        return {
          available: true,
          items: (res?.data?.items || []).map(sanitizeOrderListItem).filter(Boolean),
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
        q = '',
        orderNumber = '',
        orderState = '',
        paymentState = '',
        fulfilmentState = '',
        reservationState = '',
        reconciliationRequired = '',
        paymentMethod = '',
        page = 1,
        pageSize = 12,
        placedFrom = '',
        placedTo = '',
        sortDir = '',
      } = params;

      const trimmedId = String(id ?? '').trim();
      const trimmedQ = String(q ?? '').trim();
      const trimmedOrderNumber = String(orderNumber ?? '').trim();

      if (trimmedId && !isValidOrderUuid(trimmedId)) {
        throw new ApiClientError({
          message: 'Enter a valid exact order UUID.',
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
      if (trimmedOrderNumber) sp.set('orderNumber', trimmedOrderNumber);
      if (trimmedQ) sp.set('q', trimmedQ);
      if (orderState) sp.set('orderState', orderState);
      if (paymentState) sp.set('paymentState', paymentState);
      if (fulfilmentState) sp.set('fulfilmentState', fulfilmentState);
      if (reservationState) sp.set('reservationState', reservationState);
      if (paymentMethod) sp.set('paymentMethod', paymentMethod);
      if (reconciliationRequired === 'true' || reconciliationRequired === 'false') {
        sp.set('reconciliationRequired', reconciliationRequired);
      }
      if (placedFrom) sp.set('placedFrom', placedFrom);
      if (placedTo) sp.set('placedTo', placedTo);
      if (sortDir === 'asc' || sortDir === 'desc') sp.set('sortDir', sortDir);

      const res = await apiClient.get(`/admin/orders?${sp.toString()}`, { signal });
      return {
        items: (res?.data?.items || []).map(sanitizeOrderListItem).filter(Boolean),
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
      // Authorized admins receive contact, delivery address and coordinates for fulfilment.
      return res?.data?.order || null;
    },

    async updateFulfilment(orderId, body, { signal } = {}) {
      const res = await apiClient.post(
        `/admin/orders/${encodeURIComponent(orderId)}/fulfilment`,
        body,
        { signal },
      );
      return res?.data?.order || null;
    },

    async cancelOrder(orderId, payload, { signal } = {}) {
      const body =
        typeof payload === 'string'
          ? { reason: payload, customerVisibleReason: payload, reasonCode: 'other' }
          : {
              reasonCode: payload.reasonCode,
              customerVisibleReason: payload.customerVisibleReason || payload.reason,
              reason: payload.customerVisibleReason || payload.reason,
              internalNote: payload.internalNote,
            };
      const res = await apiClient.post(
        `/admin/orders/${encodeURIComponent(orderId)}/cancellation`,
        body,
        { signal },
      );
      return res?.data?.order || null;
    },

    async addNote(orderId, body, { signal } = {}) {
      const res = await apiClient.post(
        `/admin/orders/${encodeURIComponent(orderId)}/notes`,
        { body },
        { signal },
      );
      return res?.data?.order || null;
    },

    async confirmCharges(orderId, payload, { signal } = {}) {
      const res = await apiClient.post(
        `/admin/orders/${encodeURIComponent(orderId)}/charges`,
        payload,
        { signal },
      );
      return res?.data?.order || null;
    },

    async recordManualPayment(orderId, payload, { signal } = {}) {
      const res = await apiClient.post(
        `/admin/orders/${encodeURIComponent(orderId)}/manual-payments`,
        payload,
        { signal },
      );
      return res?.data?.order || null;
    },
  };
}
