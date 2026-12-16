/** Shared semantic badge mappings & read-only timestamp formatting for Phase 17 order monitoring. */

export const ORDER_STATE_TONE = {
  awaiting_payment: 'warning',
  confirmed: 'success',
  cancelled: 'neutral',
  expired: 'error',
};

export const PAYMENT_STATE_TONE = {
  pending: 'warning',
  failed: 'error',
  paid: 'success',
  reconciliation_required: 'warning',
};

export const FULFILMENT_STATE_TONE = {
  unfulfilled: 'neutral',
  processing: 'info',
  packed: 'info',
  shipped: 'info',
  delivered: 'success',
};

export const RESERVATION_STATE_TONE = {
  held: 'info',
  committed: 'success',
  released: 'neutral',
};

export function formatOrderTimestamp(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return `${d.toISOString().replace('T', ' ').slice(0, 19)} UTC`;
}

export function formatMoneyOrUnknown(paise, formatInrFromPaise) {
  if (paise === null || paise === undefined || !Number.isSafeInteger(paise)) {
    return 'Unavailable / Pending';
  }
  return formatInrFromPaise(paise);
}

export function orderLabel(value) {
  if (typeof value !== 'string' || !value) return 'Unavailable';
  const label = value.replaceAll('_', ' ');
  return label[0].toUpperCase() + label.slice(1);
}
