/**
 * Pure variant resolution for the product detail page. A "selection" is a plain object of
 * option id → value. Only real combinations resolve; nothing is ever substituted silently.
 */

function isUnset(value) {
  return value === null || value === undefined;
}

function matches(variant, selection) {
  return Object.entries(selection).every(
    ([key, value]) => isUnset(value) || variant.options[key] === value,
  );
}

/** Drops unknown options and values (e.g. a stale deep link). */
export function normalizeSelection(detail, selection = {}) {
  const next = {};
  for (const option of detail.options) {
    const value = selection[option.id];
    if (!isUnset(value) && option.values.some((entry) => entry.value === value)) {
      next[option.id] = value;
    }
  }
  return next;
}

export function getMissingOptions(detail, selection) {
  return detail.options.filter((option) => option.required && isUnset(selection[option.id]));
}

/** The variant matching a complete selection, or null. */
export function findVariant(detail, selection) {
  if (getMissingOptions(detail, selection).length > 0) return null;
  return detail.variants.find((variant) => matches(variant, selection)) ?? null;
}

export function findVariantById(detail, variantId) {
  if (typeof variantId !== 'string') return null;
  return detail.variants.find((variant) => variant.id === variantId) ?? null;
}

/** Initial selection: a valid `?variant=` deep link, else the clear default (listed metal). */
export function initialSelection(detail, variantId) {
  const linked = findVariantById(detail, variantId);
  if (linked) return { ...linked.options };
  return { ...detail.defaultSelection };
}

/**
 * Whether choosing `value` for `optionId`, keeping the other current choices, leads to an
 * existing variant and to an available one.
 */
export function getOptionValueState(detail, selection, optionId, value) {
  const probe = { ...selection, [optionId]: value };
  const candidates = detail.variants.filter((variant) => matches(variant, probe));
  return {
    exists: candidates.length > 0,
    available: candidates.some((variant) => variant.available),
  };
}

/**
 * Price to show for the current selection, in integer paise.
 * - `exact`: every variant still matching the selection costs the same.
 * - `from`: the selection is incomplete and the remaining variants differ in price.
 */
export function getPriceDisplay(detail, selection) {
  const variant = findVariant(detail, selection);
  if (variant) return { kind: 'exact', amount: variant.price, variant };
  const candidates = detail.variants.filter((entry) => matches(entry, selection));
  const pool = candidates.length > 0 ? candidates : detail.variants;
  const prices = pool.map((entry) => entry.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return { kind: min === max ? 'exact' : 'from', amount: min, variant: null };
}

/**
 * Purchase state machine:
 * product-unavailable · incomplete (with `missing`) · unavailable (combination) · available.
 */
export function getPurchaseState(detail, selection) {
  if (detail.productUnavailable) {
    return { status: 'product-unavailable', variant: null, missing: [] };
  }
  const missing = getMissingOptions(detail, selection);
  if (missing.length > 0) return { status: 'incomplete', variant: null, missing };
  const variant = findVariant(detail, selection);
  if (!variant || !variant.available) {
    return { status: 'unavailable', variant, missing: [] };
  }
  return {
    status: 'available',
    variant,
    missing: [],
    ...(variant.demonstration ? { demonstration: true } : {}),
    ...(variant.confirmOnOrder ? { confirmOnOrder: true } : {}),
  };
}

/**
 * Images for the selection. A metal with no photography of its own falls back to the product
 * gallery and says which metal is actually shown (no colour-shifted fakes).
 */
export function getGalleryForSelection(detail, selection) {
  if (detail.mediaByVariant) {
    // Live catalogue: a chosen variant's own photographs lead; the product gallery follows.
    const variant = findVariant(detail, selection);
    const refs = new Set(variant?.imageRefs ?? []);
    if (refs.size === 0) return { images: detail.gallery, shownInMetal: null };
    const own = detail.gallery.filter((image) => refs.has(image.index));
    const rest = detail.gallery.filter((image) => !refs.has(image.index));
    return { images: [...own, ...rest], shownInMetal: null };
  }
  const metal = selection.metal;
  if (!metal || metal === detail.photographedMetal) {
    return { images: detail.gallery, shownInMetal: null };
  }
  const metalVariants = detail.variants.filter((variant) => variant.options.metal === metal);
  const refs = new Set(metalVariants.flatMap((variant) => variant.imageRefs));
  const own = detail.gallery.filter((image) => refs.has(image.index));
  if (own.length > 0) return { images: own, shownInMetal: null };
  return { images: detail.gallery, shownInMetal: detail.photographedMetalLabel };
}

/** Human-readable option summary: "Rose Gold · Ring size 12". */
export function describeSelection(detail, selection) {
  return detail.options
    .filter((option) => !isUnset(selection[option.id]))
    .map((option) => {
      const entry = option.values.find((value) => value.value === selection[option.id]);
      if (!entry) return null;
      return option.kind === 'size' ? `${option.label} ${entry.label}` : entry.label;
    })
    .filter(Boolean)
    .join(' · ');
}
