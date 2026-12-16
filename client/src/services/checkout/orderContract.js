import { normalizeMobile } from './validation.js';

function written(value) {
  return String(value ?? '').trim();
}

function coordinate(value) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * The order request the storefront will send to `POST /api/orders` in Phase 17. Built only in
 * memory and never sent, stored or logged in this phase. Lines carry identity and quantity only:
 * the server prices them (client prices are never authoritative).
 * House maps to `line1`. Coordinates are included only after the customer confirms a pin.
 */
export function buildOrderRequest({ lines, contact, address, deliveryOptionId = null }) {
  const latitude = coordinate(address.latitude);
  const longitude = coordinate(address.longitude);
  const located = address.located === true && latitude !== null && longitude !== null;
  const street = written(address.street);
  const area = written(address.area);
  const landmark = written(address.landmark);
  return {
    version: 1,
    lines: lines.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })),
    contact: {
      fullName: contact.fullName.trim(),
      email: contact.email.trim().toLowerCase(),
      mobile: normalizeMobile(contact.mobile),
    },
    deliveryAddress: {
      line1: written(address.house ?? address.line1),
      line2: written(address.street ?? address.line2) || null,
      ...(street ? { street } : {}),
      ...(area ? { area } : {}),
      ...(landmark ? { landmark } : {}),
      city: written(address.city),
      state: address.state,
      pinCode: written(address.pinCode),
      country: address.country,
      ...(located ? { latitude, longitude } : {}),
    },
    deliveryOptionId,
    payment: { status: 'not-connected' },
  };
}

/**
 * The Phase 17 checkout validation body (`POST /checkout/quote`): identity, quantity, contact and
 * address only. Used for a side-effect-free check; it never creates an order.
 */
export function buildQuoteRequest(input) {
  const { lines, contact, deliveryAddress, deliveryOptionId } = buildOrderRequest({
    ...input,
    deliveryOptionId: input.deliveryOptionId ?? 'pay-later-standard',
  });
  return { lines, contact, deliveryAddress, deliveryOptionId };
}
