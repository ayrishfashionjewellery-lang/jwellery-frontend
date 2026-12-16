/**
 * Shared order journey labels and fallback derivation for customer + admin UIs.
 * Prefer server `tracking` when present; never invent timestamps.
 */

export const TRACKING_STAGES = Object.freeze([
  { id: 'confirmed', label: 'Order Confirmed' },
  { id: 'processing', label: 'Processing' },
  { id: 'packed', label: 'Packed' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
]);

export const STATUS_MESSAGES = Object.freeze({
  confirmed: 'Your order has been successfully placed.',
  processing: "We're preparing your order with care.",
  packed: 'Your pieces are packed and ready for dispatch.',
  shipped: 'Your order is on its way.',
  delivered: 'Your order has been delivered.',
  cancelled: 'Your order has been cancelled.',
  awaiting_payment: 'Your order is awaiting payment.',
  expired: 'This order reservation has expired.',
});

export const ADMIN_CANCEL_REASONS = Object.freeze([
  { value: 'product_unavailable', label: 'Product unavailable' },
  { value: 'location_not_serviceable', label: 'Delivery location not serviceable' },
  { value: 'customer_requested', label: 'Customer requested cancellation' },
  { value: 'incorrect_delivery_info', label: 'Incorrect delivery information' },
  { value: 'unable_to_contact', label: 'Unable to contact customer' },
  { value: 'operational_issue', label: 'Operational issue' },
  { value: 'other', label: 'Other' },
]);

export const CUSTOMER_CANCEL_PRESETS = Object.freeze([
  { value: 'changed_mind', label: 'I changed my mind' },
  { value: 'wrong_item', label: 'Ordered the wrong piece or size' },
  { value: 'delivery_delay', label: 'Delivery timing no longer works' },
  { value: 'other', label: 'Other' },
]);

const FULFILMENT_RANK = Object.freeze({
  unfulfilled: 0,
  processing: 1,
  packed: 2,
  shipped: 3,
  delivered: 4,
});

function iso(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function stageAt(order, stageId) {
  const shipment = order.shipment ?? {};
  switch (stageId) {
    case 'confirmed':
      return iso(order.placedAt);
    case 'processing':
      return iso(shipment.preparedAt);
    case 'packed':
      return iso(shipment.packedAt);
    case 'shipped':
      return iso(shipment.shippedAt);
    case 'delivered':
      return iso(shipment.deliveredAt);
    default:
      return null;
  }
}

function currentStageId(order) {
  if (order.orderState === 'cancelled') return 'cancelled';
  if (order.orderState === 'expired') return 'expired';
  if (order.orderState === 'awaiting_payment') return 'awaiting_payment';
  const fulfilment = order.fulfilmentState ?? 'unfulfilled';
  if (fulfilment === 'unfulfilled') return 'confirmed';
  return fulfilment;
}

/** Prefer API tracking; otherwise derive from persisted states and shipment timestamps. */
export function resolveOrderTracking(order) {
  if (order?.tracking && Array.isArray(order.tracking.stages)) {
    return {
      stages: order.tracking.stages,
      currentStageId: order.tracking.currentStageId,
      statusMessage:
        order.tracking.statusMessage ||
        STATUS_MESSAGES[order.tracking.currentStageId] ||
        STATUS_MESSAGES.confirmed,
      cancelled: order.tracking.cancelled ?? null,
    };
  }

  const cancelled = order?.orderState === 'cancelled';
  const currentId = currentStageId(order ?? {});
  const fulfilmentRank = FULFILMENT_RANK[order?.fulfilmentState] ?? 0;

  const stages = TRACKING_STAGES.map((stage) => {
    const at = stageAt(order ?? {}, stage.id);
    let state = 'upcoming';
    if (cancelled) {
      const completed =
        stage.id === 'confirmed' ||
        fulfilmentRank >= (FULFILMENT_RANK[stage.id] ?? 99) ||
        Boolean(at);
      state = completed ? 'completed' : 'skipped';
    } else if (stage.id === currentId) {
      state = 'current';
    } else if (stage.id === 'confirmed') {
      state = 'completed';
    } else {
      const stageRank = FULFILMENT_RANK[stage.id] ?? 0;
      if (fulfilmentRank > stageRank) state = 'completed';
      else if (fulfilmentRank === stageRank) state = 'current';
    }
    return { id: stage.id, label: stage.label, state, at: state === 'skipped' ? null : at };
  }).filter((stage) => !(cancelled && stage.state === 'skipped'));

  return {
    stages,
    currentStageId: currentId,
    statusMessage: STATUS_MESSAGES[currentId] ?? STATUS_MESSAGES.confirmed,
    cancelled: cancelled
      ? {
          at: iso(order.cancelledAt),
          by: order.cancelledBy ?? null,
          reason: order.cancellationReason ?? null,
          reasonCode: order.cancellationReasonCode ?? null,
        }
      : null,
  };
}

export function primaryFulfilmentAction(order) {
  if (!order || order.orderState === 'cancelled') {
    return { action: null, label: 'Order Cancelled', disabled: true };
  }
  if (order.orderState !== 'confirmed') {
    return { action: null, label: 'Unavailable', disabled: true };
  }
  switch (order.fulfilmentState) {
    case 'unfulfilled':
      return { action: 'prepare', label: 'Start Processing', disabled: false };
    case 'processing':
      return { action: 'pack', label: 'Mark as Packed', disabled: false };
    case 'packed':
      return { action: 'ship', label: 'Mark as Shipped', disabled: false };
    case 'shipped':
      return { action: 'deliver', label: 'Mark as Delivered', disabled: false };
    case 'delivered':
      return { action: null, label: 'Order Completed', disabled: true };
    default:
      return { action: null, label: 'Unavailable', disabled: true };
  }
}

export function formatOrderDateTime(value, locale = 'en-IN') {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function describeVariantOptions(options) {
  if (!options || typeof options !== 'object') return [];
  const parts = [];
  if (options.finish) parts.push({ label: 'Finish', value: String(options.finish) });
  if (options.size) parts.push({ label: 'Size', value: String(options.size) });
  if (options.lengthMm) parts.push({ label: 'Length', value: `${options.lengthMm} mm` });
  for (const entry of Array.isArray(options.other) ? options.other : []) {
    if (entry?.name && entry?.value) parts.push({ label: String(entry.name), value: String(entry.value) });
  }
  return parts;
}
