/**
 * Bag resolution (Phase 11): turns stored bag lines (identity + quantity) into display items
 * using the catalogue services, so names, images, current fixture prices and availability are
 * never read from storage. All money is integer paise. Pure: the drawer, bag page and checkout
 * share it, so they always show the same totals.
 *
 * Phase 17 replaces the fixture lookups with server cart validation (`POST /api/v1/cart/validate`)
 * returning the same shape; the server is authoritative for prices, stock and totals.
 */
import {
  describeSelection,
  findVariantById,
  getProductDetailById,
  getPurchaseState,
  productPath,
} from '../product';
import { isLiveCatalogue } from '../catalogue/source.js';

/**
 * Phase 19B: lines resolve through a `lookup(productId)` (see `hooks/useCatalogueProducts`):
 * the live catalogue in production, the illustrative fixtures in development and tests.
 */
function fixtureLookup(productId) {
  const detail = getProductDetailById(productId);
  return detail ? { status: 'success', detail } : { status: 'missing' };
}

/** Live catalogue: callers always pass the lookup; nothing is resolved from fixtures. */
const unresolved = () => ({ status: 'unknown' });
const defaultLookup = isLiveCatalogue ? unresolved : fixtureLookup;

function placeholder(line, status) {
  return {
    key: line.variantId,
    line,
    status,
    product: null,
    name: status === 'pending' ? 'Checking this piece…' : 'Saved piece',
    summary: '',
    image: null,
    href: null,
    unitPrice: null,
    lineTotal: null,
  };
}

/**
 * Item status:
 * - `available`: the variant exists and can be bought.
 * - `unavailable`: the piece or this variant is currently unavailable (kept, excluded from the
 *   subtotal, blocks checkout until removed).
 * - `removed`: the catalogue confirmed the product or variant no longer exists.
 * - `pending`: the catalogue has not answered yet.
 * - `unverified`: the catalogue could not be reached, or this saved piece cannot be looked up
 *   from this browser. The line is kept unchanged; nothing is concluded about it.
 */
export function resolveBagLine(line, lookup = defaultLookup) {
  const found = lookup(line.productId);
  if (found.status === 'loading') return placeholder(line, 'pending');
  if (found.status === 'error' || found.status === 'unknown') {
    return placeholder(line, 'unverified');
  }
  const detail = found.status === 'success' ? found.detail : null;
  const variant = detail ? findVariantById(detail, line.variantId) : null;
  if (!detail || !variant) {
    return {
      key: line.variantId,
      line,
      status: 'removed',
      product: detail?.product ?? null,
      name: detail?.product.name ?? 'Piece no longer available',
      summary: '',
      image: detail?.product.images[0] ?? null,
      href: detail ? productPath(detail.product) : null,
      unitPrice: null,
      lineTotal: null,
    };
  }
  const { product } = detail;
  const available = !detail.productUnavailable && variant.available;
  const lineTotal = variant.price * line.quantity;
  return {
    key: line.variantId,
    line,
    status: available ? 'available' : 'unavailable',
    ...(variant.demonstration ? { demonstration: true } : {}),
    ...(variant.confirmOnOrder ? { confirmOnOrder: true } : {}),
    product,
    variant,
    name: product.name,
    summary: describeSelection(detail, variant.options),
    image: product.images[0] ?? null,
    href: `${productPath(product)}?variant=${encodeURIComponent(variant.id)}`,
    unitPrice: variant.price,
    lineTotal: Number.isSafeInteger(lineTotal) ? lineTotal : null,
  };
}

/**
 * Resolves all lines. `subtotal` is the merchandise subtotal of available items only, in paise
 * (null if it could not be computed safely). `checkoutReady` is true only for a non-empty bag
 * whose every line is available.
 */
export function resolveBag(lines, lookup = defaultLookup) {
  const items = lines.map((line) => resolveBagLine(line, lookup));
  let subtotal = 0;
  for (const item of items) {
    if (item.status !== 'available') continue;
    subtotal =
      item.lineTotal === null ? null : subtotal === null ? null : subtotal + item.lineTotal;
    if (subtotal !== null && !Number.isSafeInteger(subtotal)) subtotal = null;
  }
  const blocked = items.filter(
    (item) => item.status === 'unavailable' || item.status === 'removed',
  );
  const availableItems = items.filter((item) => item.status === 'available');
  return {
    items,
    subtotal,
    itemCount: items.reduce((sum, item) => sum + item.line.quantity, 0),
    availableCount: availableItems.reduce((sum, item) => sum + item.line.quantity, 0),
    blockedCount: blocked.length,
    pendingCount: items.filter((item) => item.status === 'pending').length,
    unverifiedCount: items.filter((item) => item.status === 'unverified').length,
    checkoutReady:
      items.length > 0 && items.every((item) => item.status === 'available') && subtotal !== null,
  };
}

/**
 * Whether a variant can be added to the bag right now: the product and variant exist and are
 * available. Used by every add path (PDP, wishlist page) before `addItem`.
 */
export function checkAddable(productId, variantId, detail = defaultLookup(productId).detail) {
  const variant = detail ? findVariantById(detail, variantId) : null;
  if (!detail || !variant) return { ok: false, reason: 'missing' };
  if (detail.productUnavailable || !variant.available) return { ok: false, reason: 'unavailable' };
  return { ok: true, detail, variant };
}

/**
 * The variant a wishlist card can add without asking the customer anything: only when the
 * product's default selection (the listed metal, never a size) is already complete and
 * available. Otherwise the customer chooses on the product page.
 */
export function quickAddVariant(productId, detail = defaultLookup(productId).detail ?? null) {
  if (!detail) return { status: 'missing', detail: null, variant: null };
  const state = getPurchaseState(detail, detail.defaultSelection);
  if (state.status === 'available') {
    return {
      status: 'ready',
      detail,
      variant: state.variant,
      summary: describeSelection(detail, state.variant.options),
    };
  }
  if (state.status === 'incomplete') return { status: 'needs-options', detail, variant: null };
  return { status: 'unavailable', detail, variant: null };
}
