import { resolveBagLine } from './resolveBag.js';

/**
 * Account bag resolution (Phase 19C, display metadata integrated in the final commerce pass).
 * The Phase 17 server cart is authoritative for status, unit price, available quantity, the
 * merchandise subtotal and whether checkout may proceed. Nothing here can change those.
 *
 * Presentation (name, variant description, image, link) comes from the line's additive server
 * `display` metadata:
 * - `display` object: its name; image and canonical link only when supplied (a name-only label
 *   for a previously published, now unavailable piece has neither);
 * - `display: null`: the server has no displayable identity (draft, demonstration, missing or
 *   private). A neutral label is shown, never a cached catalogue name, image or link;
 * - `display` absent (a legacy response, or a line added since the last read): the catalogue
 *   `lookup` names it, as before. Callers only request catalogue lookups for such lines.
 *
 * Statuses: `available`; `unavailable` (sold out, inactive, or `quantity-unavailable` with
 * `limitedTo` set to the quantity that can still be bought); `removed`. Same shape as
 * `resolveBag`.
 */
const STATUS = {
  available: 'available',
  'quantity-unavailable': 'unavailable',
  unavailable: 'unavailable',
  removed: 'removed',
};

/** Product ids that still need a catalogue lookup to be named (no server display field). */
export function accountLookupIds(cart) {
  return (cart?.lines ?? [])
    .filter((line) => line.display === undefined)
    .map((line) => line.productId);
}

function fromDisplay(serverLine, display) {
  const { productId, variantId } = serverLine;
  if (!display) {
    return {
      product: null,
      name: serverLine.status === 'removed' ? 'Piece no longer available' : 'Piece in your bag',
      summary: '',
      image: null,
      href: null,
    };
  }
  const href = display.slug
    ? `/products/${display.slug}?variant=${encodeURIComponent(variantId)}`
    : null;
  return {
    // Only a publicly linked piece can be moved to the wishlist or opened.
    product: display.slug ? { id: productId, slug: display.slug, name: display.name } : null,
    name: display.name,
    summary: serverLine.variantDescription ?? '',
    image: display.image ? { src: display.image.url, alt: display.image.alt ?? '' } : null,
    href,
  };
}

export function resolveAccountBag(cart, lookup) {
  const items = (cart?.lines ?? []).map((serverLine) => {
    const line = {
      productId: serverLine.productId,
      variantId: serverLine.variantId,
      quantity: serverLine.quantity,
      options: {},
      addedAt: 0,
    };
    const hasDisplay = serverLine.display !== undefined;
    // A lookup never issues a request by itself: for lines with display metadata it only reads
    // the catalogue cache (used for the "price changed since you saw it" note).
    const catalogue = resolveBagLine(line, lookup);
    const presentation = hasDisplay
      ? fromDisplay(serverLine, serverLine.display)
      : {
          product: catalogue.product,
          name: catalogue.status === 'unverified' ? 'Piece in your bag' : catalogue.name,
          summary: catalogue.summary,
          image: catalogue.image,
          href: catalogue.href,
        };
    const status = STATUS[serverLine.status] ?? 'unavailable';
    const unitPrice = status === 'available' ? serverLine.unitPricePaise : null;
    const lineTotal = unitPrice === null ? null : unitPrice * serverLine.quantity;
    const cataloguePrice =
      catalogue.status === 'available' || catalogue.status === 'unavailable'
        ? catalogue.unitPrice
        : null;
    return {
      key: serverLine.variantId,
      line,
      variant: hasDisplay ? undefined : catalogue.variant,
      ...presentation,
      status,
      serverStatus: serverLine.status,
      limitedTo: serverLine.status === 'quantity-unavailable' ? serverLine.availableQuantity : null,
      unitPrice,
      lineTotal: Number.isSafeInteger(lineTotal) ? lineTotal : null,
      // The catalogue page may have shown an older price; the bag always shows the server's.
      priceChanged:
        unitPrice !== null && Number.isSafeInteger(cataloguePrice) && cataloguePrice !== unitPrice,
      ...(serverLine.demonstration ? { demonstration: true } : {}),
      ...(serverLine.confirmOnOrder === true ? { confirmOnOrder: true } : {}),
    };
  });
  const availableItems = items.filter((item) => item.status === 'available');
  const blocked = items.filter((item) => item.status !== 'available');
  return {
    items,
    subtotal: cart?.merchandiseSubtotalPaise ?? null,
    itemCount: items.reduce((sum, item) => sum + item.line.quantity, 0),
    availableCount: availableItems.reduce((sum, item) => sum + item.line.quantity, 0),
    blockedCount: blocked.length,
    pendingCount: 0,
    unverifiedCount: 0,
    priceChangedCount: items.filter((item) => item.priceChanged).length,
    authoritative: true,
    checkoutReady:
      items.length > 0 && cart.valid === true && cart.merchandiseSubtotalPaise !== null,
  };
}
