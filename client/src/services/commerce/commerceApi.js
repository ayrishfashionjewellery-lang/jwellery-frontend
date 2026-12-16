import { http as defaultHttp } from '../http/index.js';

/**
 * Phase 17 customer commerce adapter: the exact endpoints and request bodies of
 * `backend/docs/PHASE17_API_CONTRACT.md` (mapping in `docs/PHASE19C_IMPLEMENTATION_PLAN.md`).
 * Same-origin cookie session (Phase 19A client); no token or price is ever sent. Responses are
 * normalised defensively (`normalize*`) so a malformed record can never reach the UI as fact.
 *
 * Commercial order placement, payment, cancellation and refunds are deliberately absent.
 */
const LINE_STATUSES = new Set(['available', 'quantity-unavailable', 'unavailable', 'removed']);
const SAVED_STATUSES = new Set(['available', 'sold-out', 'unavailable', 'archived', 'removed']);
const ID = /^[a-z0-9]+(?:-+[a-z0-9]+)*$/;
const isId = (value) => typeof value === 'string' && value.length <= 160 && ID.test(value);
const paise = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
const enc = encodeURIComponent;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTROL = /\p{Cc}/u;
const safeText = (value, max) =>
  typeof value === 'string' && value.length <= max && !CONTROL.test(value)
    ? value.trim() || null
    : null;

/** Only a plain HTTPS reference (no credentials, query or fragment) may become an <img src>. */
function safeImage(image) {
  if (!image || typeof image.url !== 'string' || image.url.length > 2048) return null;
  let url;
  try {
    url = new URL(image.url);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    return null;
  }
  return { url: image.url, alt: safeText(image.alt, 250) };
}

/**
 * Additive display metadata (Phase 17 contract, "Additive display metadata for Phase 20B").
 * Returns `undefined` when the field is absent (a legacy or mutation response: identity must be
 * kept from earlier data or resolved elsewhere) and `null` when the server says no display data
 * is available (draft, demonstration, missing or private). Presentation only: it never carries
 * or implies price, stock or purchasability.
 */
export function normalizeDisplay(display) {
  if (display === undefined) return undefined;
  if (!display || typeof display !== 'object') return null;
  const name = safeText(display.name, 180);
  if (!name) return null;
  return {
    name,
    slug:
      typeof display.slug === 'string' && display.slug.length <= 160 && SLUG.test(display.slug)
        ? display.slug
        : null,
    image: safeImage(display.image),
  };
}

function normalizeVariantDescription(value) {
  if (value === undefined) return undefined;
  return safeText(value, 400);
}

/** Copies the additive fields only when the response carried them (legacy shape otherwise). */
function displayFields(entry, withVariant) {
  const fields = {};
  const display = normalizeDisplay(entry.display);
  if (display !== undefined) fields.display = display;
  if (withVariant) {
    const description = normalizeVariantDescription(entry.variantDescription);
    if (description !== undefined) fields.variantDescription = description;
  }
  return fields;
}

export function normalizeCartLine(line) {
  if (!line || !isId(line.productId) || !isId(line.variantId)) return null;
  if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) return null;
  const status = LINE_STATUSES.has(line.status) ? line.status : 'unavailable';
  return {
    productId: line.productId,
    variantId: line.variantId,
    quantity: line.quantity,
    status,
    unitPricePaise: paise(line.unitPricePaise),
    availableQuantity: count(line.availableQuantity),
    ...(line.confirmOnOrder === true ? { confirmOnOrder: true } : {}),
    ...displayFields(line, true),
  };
}

export function normalizeCart(cart) {
  if (!cart || typeof cart !== 'object' || !Array.isArray(cart.lines)) {
    throw new TypeError('Unexpected bag response');
  }
  const lines = cart.lines.map(normalizeCartLine).filter(Boolean);
  return {
    revision: count(cart.revision),
    lines,
    valid: cart.valid === true && lines.length === cart.lines.length,
    merchandiseSubtotalPaise: paise(cart.merchandiseSubtotalPaise),
    currency: cart.currency === 'INR' ? 'INR' : null,
    limits: {
      lineQuantity: count(cart.limits?.lineQuantity) || 10,
      lineCount: count(cart.limits?.lineCount) || 50,
    },
  };
}

export function normalizeWishlist(wishlist) {
  if (!wishlist || typeof wishlist !== 'object' || !Array.isArray(wishlist.items)) {
    throw new TypeError('Unexpected wishlist response');
  }
  const items = wishlist.items
    .filter((item) => item && isId(item.productId))
    .map((item) => ({
      productId: item.productId,
      addedAt: typeof item.addedAt === 'string' ? item.addedAt : null,
      status: SAVED_STATUSES.has(item.status) ? item.status : 'unavailable',
      product:
        item.product && isId(item.product.slug) && typeof item.product.name === 'string'
          ? { id: item.productId, slug: item.product.slug, name: item.product.name }
          : null,
      ...displayFields(item, false),
    }));
  return { revision: count(wishlist.revision), items, limit: count(wishlist.limit) || 200 };
}

/**
 * Mutation responses and merge receipts keep their original (display-less) payload. When one
 * replaces the shown bag or wishlist, the display metadata of unchanged identities is carried
 * over from the previous read (same product, and on a bag line the same variant). A new
 * identity stays without `display` until the next read; nothing is ever invented.
 */
function carry(previousEntries, nextEntries, keyOf, fields) {
  if (!Array.isArray(previousEntries) || !Array.isArray(nextEntries)) return nextEntries;
  const known = new Map(
    previousEntries.filter((entry) => entry.display !== undefined).map((e) => [keyOf(e), e]),
  );
  if (known.size === 0) return nextEntries;
  let changed = false;
  const merged = nextEntries.map((entry) => {
    if (entry.display !== undefined) return entry;
    const earlier = known.get(keyOf(entry));
    if (!earlier) return entry;
    changed = true;
    const copy = { ...entry };
    for (const field of fields) if (earlier[field] !== undefined) copy[field] = earlier[field];
    return copy;
  });
  return changed ? merged : nextEntries;
}

export function carryCartDisplay(previous, next) {
  if (!previous || !next) return next;
  const lines = carry(
    previous.lines,
    next.lines,
    (line) => `${line.productId}\u0000${line.variantId}`,
    ['display', 'variantDescription'],
  );
  return lines === next.lines ? next : { ...next, lines };
}

export function carryWishlistDisplay(previous, next) {
  if (!previous || !next) return next;
  const items = carry(previous.items, next.items, (item) => item.productId, ['display']);
  return items === next.items ? next : { ...next, items };
}

const ADDRESS_FIELDS = [
  'fullName',
  'mobile',
  'line1',
  'line2',
  'street',
  'area',
  'landmark',
  'city',
  'state',
  'pinCode',
];
const ADDRESS_LABELS = new Set(['Home', 'Work', 'Other']);
function coordinate(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
export function normalizeAddresses(data) {
  if (!data || !Array.isArray(data.addresses)) throw new TypeError('Unexpected address response');
  return {
    revision: count(data.revision),
    addresses: data.addresses
      .filter((item) => item && typeof item.id === 'string')
      .map((item) => ({
        id: item.id,
        ...Object.fromEntries(
          ADDRESS_FIELDS.map((field) => [
            field,
            typeof item[field] === 'string' ? item[field] : '',
          ]),
        ),
        country: item.country === 'IN' ? 'IN' : '',
        label: ADDRESS_LABELS.has(item.label) ? item.label : '',
        latitude: coordinate(item.latitude),
        longitude: coordinate(item.longitude),
        isDefault: item.isDefault === true,
      })),
  };
}

export function normalizeQuote(quote) {
  if (!quote || typeof quote !== 'object' || !Array.isArray(quote.lines)) {
    throw new TypeError('Unexpected checkout response');
  }
  const totals = quote.totals ?? {};
  const status = ['invalid', 'incomplete', 'payable'].includes(quote.status)
    ? quote.status
    : 'invalid';
  const paymentMethod =
    quote.paymentMethod === 'pay_later' || quote.paymentMethod === 'sandbox'
      ? quote.paymentMethod
      : null;
  return {
    status,
    quoteId: typeof quote.quoteId === 'string' ? quote.quoteId : null,
    expiresAt: typeof quote.expiresAt === 'string' ? quote.expiresAt : quote.expiresAt ?? null,
    // Pay-later payable quotes are actionable when the server flag is on; sandbox stays non-storefront.
    payable: status === 'payable' && paymentMethod === 'pay_later' && quote.sandbox === false,
    paymentMethod,
    sandbox: quote.sandbox === true,
    shippingConfirmation:
      quote.shippingConfirmation === 'pending_team' || quote.shippingConfirmation === 'confirmed'
        ? quote.shippingConfirmation
        : null,
    taxConfirmation:
      quote.taxConfirmation === 'pending_team' || quote.taxConfirmation === 'confirmed'
        ? quote.taxConfirmation
        : null,
    lines: quote.lines.map(normalizeCartLine).filter(Boolean),
    valid: quote.valid === true,
    blockers: Array.isArray(quote.blockers)
      ? quote.blockers.filter((code) => typeof code === 'string')
      : [],
    totals: {
      merchandiseSubtotalPaise: paise(totals.merchandiseSubtotalPaise),
      shippingPaise: paise(totals.shippingPaise),
      taxPaise: paise(totals.taxPaise),
      discountPaise: paise(totals.discountPaise),
      payablePaise: paise(totals.payablePaise),
      currency: totals.currency === 'INR' ? 'INR' : null,
    },
  };
}

const ORDER_TOTAL_FIELDS = [
  'merchandiseSubtotalPaise',
  'shippingPaise',
  'taxPaise',
  'discountPaise',
  'payablePaise',
];
function normalizeTotals(totals = {}) {
  return {
    ...Object.fromEntries(ORDER_TOTAL_FIELDS.map((field) => [field, paise(totals[field])])),
    currency: totals.currency === 'INR' ? 'INR' : null,
  };
}
const text = (value) => (typeof value === 'string' ? value : null);
function normalizeImage(image) {
  if (!image || typeof image !== 'object' || typeof image.url !== 'string') return null;
  return {
    url: image.url,
    alt: text(image.alt),
    role: text(image.role),
  };
}

function normalizeListLine(line) {
  const options = line?.options && typeof line.options === 'object' ? line.options : {};
  return {
    productName: text(line?.productName),
    slug: text(line?.slug),
    quantity: count(line?.quantity),
    unitPricePaise: paise(line?.unitPricePaise),
    lineSubtotalPaise: paise(line?.lineSubtotalPaise),
    finish: text(line?.finish) ?? text(options.finish),
    size: text(line?.size) ?? text(options.size),
    image: safeImage(line?.image),
  };
}

export function normalizeOrderSummary(order) {
  if (!order || typeof order.id !== 'string') return null;
  return {
    id: order.id,
    orderNumber: text(order.orderNumber),
    placedAt: text(order.placedAt) ?? order.placedAt?.toISOString?.() ?? null,
    orderState: text(order.orderState),
    paymentState: text(order.paymentState),
    fulfilmentState: text(order.fulfilmentState),
    refundState: text(order.refundState),
    paymentMethod: text(order.paymentMethod),
    amountPaidPaise: paise(order.amountPaidPaise) ?? 0,
    totals: normalizeTotals(order.totals),
    sandbox: order.sandbox === true,
    pieceCount: count(order.pieceCount),
    previewImage: normalizeImage(order.previewImage),
    previewProductName: text(order.previewProductName),
    lines: Array.isArray(order.lines) ? order.lines.map(normalizeListLine) : [],
    tracking: normalizeTracking(order.tracking),
    cancellationReason: text(order.cancellationReason),
    cancelledBy: text(order.cancelledBy),
    cancelledAt: text(order.cancelledAt) ?? order.cancelledAt?.toISOString?.() ?? null,
    chargesDetermined: order.chargesDetermined === true,
    determinedPayablePaise: paise(order.determinedPayablePaise),
    canCancel: order.canCancel === true,
  };
}

function normalizeTracking(tracking) {
  if (!tracking || typeof tracking !== 'object' || !Array.isArray(tracking.stages)) return null;
  return {
    stages: tracking.stages
      .filter((stage) => stage && text(stage.id) && text(stage.label))
      .map((stage) => ({
        id: stage.id,
        label: stage.label,
        state: text(stage.state) || 'upcoming',
        at: text(stage.at) ?? stage.at ?? null,
      })),
    currentStageId: text(tracking.currentStageId),
    statusMessage: text(tracking.statusMessage),
    cancelled:
      tracking.cancelled && typeof tracking.cancelled === 'object'
        ? {
            at: text(tracking.cancelled.at) ?? tracking.cancelled.at ?? null,
            by: text(tracking.cancelled.by),
            reason: text(tracking.cancelled.reason),
            reasonCode: text(tracking.cancelled.reasonCode),
          }
        : null,
  };
}

export function normalizeOrderDetail(order) {
  const summary = normalizeOrderSummary(order);
  if (!summary) throw new TypeError('Unexpected order response');
  const charges = order.chargeConfirmation;
  return {
    ...summary,
    // Immutable purchase snapshots: names and prices as bought, never re-resolved.
    lines: (Array.isArray(order.lines) ? order.lines : []).map((line) => ({
      productId: text(line.productId),
      variantId: text(line.variantId),
      productName: text(line.productName),
      slug: text(line.slug),
      sku: text(line.sku),
      quantity: count(line.quantity),
      unitPricePaise: paise(line.unitPricePaise),
      lineSubtotalPaise: paise(line.lineSubtotalPaise),
      options: line.options && typeof line.options === 'object' ? line.options : null,
      image: normalizeImage(line.image),
      confirmOnOrder: line.confirmOnOrder === true,
    })),
    contact: order.contact && typeof order.contact === 'object' ? order.contact : null,
    shipment: order.shipment && typeof order.shipment === 'object' ? order.shipment : null,
    deliveryAddress:
      order.deliveryAddress && typeof order.deliveryAddress === 'object'
        ? order.deliveryAddress
        : null,
    shippingConfirmation: text(order.shippingConfirmation),
    taxConfirmation: text(order.taxConfirmation),
    chargeConfirmation:
      charges && typeof charges === 'object'
        ? {
            status: text(charges.status),
            shippingPaise: paise(charges.shippingPaise),
            taxPaise: paise(charges.taxPaise),
            payablePaise: paise(charges.payablePaise),
            amountPaidPaise: paise(charges.amountPaidPaise) ?? summary.amountPaidPaise,
            outstandingPaise: paise(charges.outstandingPaise),
            chargesDetermined: charges.chargesDetermined === true,
          }
        : null,
    tracking: normalizeTracking(order.tracking),
    activity: Array.isArray(order.activity)
      ? order.activity
          .filter((entry) => entry && text(entry.event))
          .map((entry) => ({
            event: entry.event,
            label: text(entry.label) || entry.event,
            at: text(entry.at) ?? entry.at ?? null,
            message: text(entry.message),
            previousStatus: text(entry.previousStatus),
            nextStatus: text(entry.nextStatus),
          }))
      : [],
    cancellationReason: text(order.cancellationReason),
    cancellationReasonCode: text(order.cancellationReasonCode),
    cancelledBy: text(order.cancelledBy),
    cancelledAt: text(order.cancelledAt) ?? order.cancelledAt ?? null,
    canCancel: order.canCancel === true,
  };
}

function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Identity and quantity only — never prices, names or browser-only storage fields. */
const lineBody = ({ productId, variantId, quantity }) => ({ productId, variantId, quantity });

export function createCommerceApi(http = defaultHttp) {
  const cart = async (promise) => normalizeCart((await promise).data?.cart);
  const wishlist = async (promise) => normalizeWishlist((await promise).data?.wishlist);
  const addresses = async (promise) => normalizeAddresses((await promise).data);
  return {
    getCart: (options) => cart(http.get('/me/cart', options)),
    addCartLine: (line) => cart(http.post('/me/cart/items', lineBody(line))),
    setCartQuantity: (variantId, quantity) =>
      cart(http.patch(`/me/cart/items/${enc(variantId)}`, { quantity })),
    removeCartLine: (variantId) => cart(http.delete(`/me/cart/items/${enc(variantId)}`)),
    clearCart: () => cart(http.delete('/me/cart')),
    async mergeCart(lines, key) {
      const payload = await http.post(
        '/me/cart/merge',
        { lines: lines.map(lineBody) },
        { headers: { 'Idempotency-Key': key } },
      );
      return {
        cart: normalizeCart(payload.data?.cart),
        acknowledgements: Array.isArray(payload.data?.cart?.acknowledgements)
          ? payload.data.cart.acknowledgements
          : [],
      };
    },

    getWishlist: (options) => wishlist(http.get('/me/wishlist', options)),
    saveProduct: (productId) => wishlist(http.put(`/me/wishlist/items/${enc(productId)}`)),
    unsaveProduct: (productId) => wishlist(http.delete(`/me/wishlist/items/${enc(productId)}`)),
    async mergeWishlist(productIds, key) {
      const payload = await http.post(
        '/me/wishlist/merge',
        { productIds },
        { headers: { 'Idempotency-Key': key } },
      );
      return {
        wishlist: normalizeWishlist(payload.data?.wishlist),
        acknowledgements: Array.isArray(payload.data?.wishlist?.acknowledgements)
          ? payload.data.wishlist.acknowledgements
          : [],
      };
    },

    getAddresses: (options) => addresses(http.get('/me/addresses', options)),
    createAddress: (fields) => addresses(http.post('/me/addresses', fields)),
    updateAddress: (id, fields) => addresses(http.patch(`/me/addresses/${enc(id)}`, fields)),
    removeAddress: (id) => addresses(http.delete(`/me/addresses/${enc(id)}`)),
    searchPlaces: (query, options) =>
      http.post('/geocode/search', { query }, options).then((payload) => payload.data?.results ?? []),
    reversePlace: (latitude, longitude, options) =>
      http
        .post('/geocode/reverse', { latitude, longitude }, options)
        .then((payload) => payload.data?.result ?? null),

    /** Fresh checkout quote for a signed-in customer. Side-effect free until placeOrder. */
    async quote({ lines, contact, deliveryAddress, deliveryOptionId = 'pay-later-standard' }) {
      const payload = await http.post('/checkout/quote', {
        version: 1,
        lines: lines.map(lineBody),
        contact,
        deliveryAddress,
        deliveryOptionId,
      });
      return normalizeQuote(payload.data?.quote);
    },

    /** Places a pay-later order from a payable quote. Idempotent via Idempotency-Key. */
    async placeOrder({ quoteId, idempotencyKey = newIdempotencyKey() }, options = {}) {
      const payload = await http.post(
        '/orders',
        { quoteId },
        {
          ...options,
          headers: { ...(options.headers ?? {}), 'Idempotency-Key': idempotencyKey },
        },
      );
      const order = payload.data?.order ?? {};
      return {
        id: text(order.id),
        orderNumber: text(order.orderNumber),
        placedAt: order.placedAt ?? null,
        sandbox: order.sandbox === true,
        orderState: text(order.orderState),
        paymentState: text(order.paymentState),
        paymentMethod: text(order.paymentMethod),
      };
    },

    async listOrders(
      { page = 1, pageSize = 10, q, view, placedFrom, placedTo } = {},
      options,
    ) {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (q) params.set('q', q);
      if (view && view !== 'all') params.set('view', view);
      if (placedFrom) params.set('placedFrom', placedFrom);
      if (placedTo) params.set('placedTo', placedTo);
      const payload = await http.get(`/me/orders?${params.toString()}`, options);
      return {
        items: (payload.data?.items ?? []).map(normalizeOrderSummary).filter(Boolean),
        meta: payload.meta ?? null,
      };
    },
    async getOrder(id, options) {
      return normalizeOrderDetail((await http.get(`/me/orders/${enc(id)}`, options)).data?.order);
    },
    async cancelOrder(id, reason, options) {
      return normalizeOrderDetail(
        (
          await http.post(`/orders/${enc(id)}/cancellation`, { reason }, options)
        ).data?.order,
      );
    },
  };
}

export const commerceApi = createCommerceApi();
