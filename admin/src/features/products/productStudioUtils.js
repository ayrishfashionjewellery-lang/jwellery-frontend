import { formatInrRangeFromPaise, isSafeRenderableImageUrl } from '../../utils/formatters.js';

export const STATUS_META = {
  active: { label: 'Active', classKey: 'statusActive' },
  draft: { label: 'Draft', classKey: 'statusDraft' },
  archived: { label: 'Archived', classKey: 'statusArchived' },
};

/** Selects the primary product image (role === 'primary' first, else first valid image). */
export function resolvePrimaryImage(item, failedThumbUrls) {
  const images = Array.isArray(item?.images) ? item.images : [];
  const primary = images.find((img) => img?.role === 'primary') || images[0] || null;
  if (!primary) return { image: null, hasPrimaryRole: false, renderable: false };

  const hasPrimaryRole = images.some((img) => img?.role === 'primary');
  const safe = isSafeRenderableImageUrl(primary.url);
  const failed = failedThumbUrls?.has(primary.url);
  return {
    image: primary,
    hasPrimaryRole,
    renderable: Boolean(safe && !failed),
  };
}

/** Formats authorized product-level price range without inventing ₹0 for unpriced records. */
export function resolveProductPriceDisplay(item) {
  if (
    Number.isSafeInteger(item?.priceFromPaise) &&
    item.priceFromPaise >= 0
  ) {
    return {
      text: formatInrRangeFromPaise(item.priceFromPaise, item.priceMaxPaise),
      priced: true,
    };
  }
  return {
    text: 'Price set in variants',
    priced: false,
  };
}

/**
 * Derives an honest, non-fabricated inventory summary strictly from authorized fields present on
 * the product summary row.
 */
export function resolveInventoryDisplay(item) {
  if (Number.isSafeInteger(item?.availableTotal)) {
    const reservedNote =
      Number.isSafeInteger(item.reservedTotal) && item.reservedTotal > 0
        ? ` · ${item.reservedTotal} reserved`
        : '';
    if (item.missingInventoryCount > 0 && item.availableTotal === 0) {
      return {
        label: 'Stock not initialized',
        sublabel: reservedNote ? `${item.reservedTotal} reserved` : null,
        tone: 'warning',
      };
    }
    if (item.availableTotal === 0) {
      return {
        label: 'Out of stock',
        sublabel: reservedNote ? `${item.reservedTotal} reserved` : null,
        tone: 'error',
      };
    }
    if (item.availableTotal <= 3) {
      return {
        label: `Low stock (${item.availableTotal} in stock)`,
        sublabel: reservedNote ? `${item.reservedTotal} reserved` : null,
        tone: 'warning',
      };
    }
    return {
      label: `${item.availableTotal} in stock`,
      sublabel: reservedNote ? `${item.reservedTotal} reserved` : null,
      tone: 'success',
    };
  }

  if (typeof item?.inStock === 'boolean' || typeof item?.anyAvailable === 'boolean') {
    const available = typeof item.inStock === 'boolean' ? item.inStock : item.anyAvailable;
    return {
      label: available ? 'In stock' : 'Out of stock',
      sublabel: null,
      tone: available ? 'success' : 'error',
    };
  }

  return {
    label: 'Inventory in variants',
    sublabel: null,
    tone: 'muted',
  };
}

/**
 * Derives a single concise readiness cue strictly from server-supplied flags/attention reasons.
 */
export function resolveReadinessCue(item, attentionReason) {
  if (item?.status === 'archived') return null;

  const images = Array.isArray(item?.images) ? item.images : [];
  const hasPrimary = images.some((img) => img?.role === 'primary');

  if (attentionReason === 'MISSING_PRIMARY_IMAGE' || (item?.status === 'active' && !hasPrimary)) {
    return 'Primary image missing';
  }
  if (item?.status === 'draft') {
    if (!hasPrimary) return 'Primary image missing';
    if (item?.missingInventoryCount > 0) return 'Inventory not initialized';
    return 'Draft — ready for review';
  }
  if (Number.isSafeInteger(item?.missingInventoryCount) && item.missingInventoryCount > 0) {
    return 'Inventory not initialized';
  }
  return null;
}

/** Computes visible pagination items with ellipsis for large catalogues. */
export function buildPageItems(currentPage, totalPages) {
  if (totalPages <= 1) return [1];
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set([1, totalPages, currentPage, currentPage - 1, currentPage + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const items = [];
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
      items.push('ellipsis');
    }
    items.push(sorted[i]);
  }
  return items;
}
