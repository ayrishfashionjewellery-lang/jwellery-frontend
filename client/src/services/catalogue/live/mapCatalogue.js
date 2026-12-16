/**
 * Phase 16 DTO → storefront view-model mapping (Phase 19B). Pure functions, no React.
 *
 * The storefront components keep their existing view models (`ProductCard` product, PDP
 * `detail`); this module is the only place that knows the backend field names. Rules:
 * - Identifiers stay opaque strings; nothing is inferred from their spelling.
 * - Money stays integer paise (`priceFromPaise` → `price`); invalid prices drop the record.
 * - Availability comes from the API (`in-stock` / `out-of-stock`); nothing means "unlimited".
 * - Material, plating and stones appear only when the API returns verified values; the
 *   illustrative `material` text of the demonstration catalogue never exists for live records.
 * - Only variant combinations the API returns exist; no Cartesian products.
 */

const isText = (value) => typeof value === 'string' && value.length > 0;
const isPaise = (value) => Number.isSafeInteger(value) && value >= 0;

function humanize(value) {
  return String(value)
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

function image(ref) {
  if (!ref || !isText(ref.url)) return null;
  return { src: ref.url, alt: isText(ref.alt) ? ref.alt : '', role: ref.role ?? 'other' };
}

function taxonomy(record) {
  return record && isText(record.slug)
    ? { slug: record.slug, name: isText(record.name) ? record.name : humanize(record.slug) }
    : null;
}

/** Listing card DTO → `ProductCard` product. Returns null for an unusable record. */
export function mapProductCard(dto) {
  if (!dto || !isText(dto.id) || !isText(dto.slug) || !isText(dto.name)) return null;
  if (!isPaise(dto.priceFromPaise)) return null;
  const category = taxonomy(dto.category);
  const subcategory = taxonomy(dto.subcategory);
  const collections = (Array.isArray(dto.collections) ? dto.collections : [])
    .map(taxonomy)
    .filter(Boolean);
  const primary = image(dto.image);
  const variantCount = Number.isSafeInteger(dto.variantCount) ? dto.variantCount : 0;
  return Object.freeze({
    source: 'live',
    id: dto.id,
    slug: dto.slug,
    name: dto.name,
    href: `/products/${dto.slug}`,
    category: category?.name ?? null,
    categorySlug: category?.slug ?? null,
    subcategory: subcategory?.name ?? null,
    subcategorySlug: subcategory?.slug ?? null,
    collections: collections.map((entry) => entry.slug),
    collectionNames: collections.map((entry) => entry.name),
    images: primary ? [primary] : [],
    price: dto.priceFromPaise,
    priceTo: isPaise(dto.priceToPaise) ? dto.priceToPaise : dto.priceFromPaise,
    compareAtPrice: null,
    currency: 'INR',
    label: null,
    material: null,
    variantNote: variantCount > 1 ? `${variantCount} options` : null,
    available: dto.availability === 'in-stock' || dto.availability === 'confirm-on-order',
    featured: Boolean(dto.featured),
    tags: [],
    ...(dto.fulfilment === 'confirm_on_order' ? { confirmOnOrder: true } : {}),
  });
}

function lengthLabel(mm) {
  const value = Number(mm);
  if (!Number.isFinite(value)) return String(mm);
  return value % 10 === 0 ? `${value / 10} cm` : `${value} mm`;
}

/** Flattens `{ finish?, size?, lengthMm?, other: [{ name, value }] }` into option id → value. */
export function flattenVariantOptions(options) {
  const flat = {};
  if (!options || typeof options !== 'object') return flat;
  if (isText(options.finish)) flat.finish = options.finish;
  if (isText(options.size)) flat.size = options.size;
  if (Number.isSafeInteger(options.lengthMm) && options.lengthMm > 0) {
    flat.length = String(options.lengthMm);
  }
  for (const entry of Array.isArray(options.other) ? options.other : []) {
    if (isText(entry?.name) && isText(entry?.value)) flat[`other-${entry.name}`] = entry.value;
  }
  return flat;
}

const AXES = [
  { id: 'finish', kind: 'finish', label: 'Finish', format: humanize },
  { id: 'size', kind: 'size', label: 'Size', format: String },
  { id: 'length', kind: 'size', label: 'Length', format: lengthLabel },
];

function buildOptions(variants) {
  const keys = new Set(variants.flatMap((variant) => Object.keys(variant.options)));
  const axes = [
    ...AXES.filter((axis) => keys.has(axis.id)),
    ...[...keys]
      .filter((key) => key.startsWith('other-'))
      .sort()
      .map((key) => ({ id: key, kind: 'other', label: humanize(key.slice(6)), format: humanize })),
  ];
  return axes.map(({ id, kind, label, format }) => {
    const seen = [];
    for (const variant of variants) {
      const value = variant.options[id];
      if (value !== undefined && !seen.includes(value)) seen.push(value);
    }
    if (id === 'length') seen.sort((a, b) => Number(a) - Number(b));
    return Object.freeze({
      id,
      kind,
      label,
      required: true,
      values: seen.map((value) => ({ value, label: format(value) })),
    });
  });
}

/** Product detail DTO → PDP `detail`. Returns null when the record cannot be shown safely. */
export function mapProductDetail(dto) {
  const product = mapProductCard(dto);
  if (!product) return null;

  const gallery = [];
  const indexByUrl = new Map();
  const addImage = (ref) => {
    const entry = image(ref);
    if (!entry) return null;
    if (!indexByUrl.has(entry.src)) {
      indexByUrl.set(entry.src, gallery.length);
      gallery.push({ ...entry, index: gallery.length, subject: 'catalogue' });
    }
    return indexByUrl.get(entry.src);
  };
  for (const ref of Array.isArray(dto.images) ? dto.images : []) addImage(ref);
  if (gallery.length === 0 && dto.image) addImage(dto.image);

  const variants = (Array.isArray(dto.variants) ? dto.variants : [])
    .filter(
      (variant) =>
        variant &&
        isText(variant.id) &&
        isPaise(variant.pricePaise) &&
        // Membership is the API's stored relationship; a mismatching record is dropped.
        (variant.productId === undefined || variant.productId === product.id),
    )
    .map((variant) =>
      Object.freeze({
        id: variant.id,
        sku: isText(variant.sku) ? variant.sku : null,
        productId: product.id,
        options: Object.freeze(flattenVariantOptions(variant.options)),
        price: variant.pricePaise,
        available:
          variant.availability === 'in-stock' || variant.availability === 'confirm-on-order',
        ...(variant.fulfilment === 'demonstration' ? { demonstration: true } : {}),
        ...(variant.fulfilment === 'confirm_on_order' ||
        variant.availability === 'confirm-on-order'
          ? { confirmOnOrder: true }
          : {}),
        imageRefs: (Array.isArray(variant.images) ? variant.images : [])
          .map(addImage)
          .filter((index) => index !== null),
      }),
    );
  if (variants.length === 0) return null;

  const options = buildOptions(variants);
  // Preselect only axes with a single value (nothing to choose) — never a size by default.
  const defaultSelection = Object.fromEntries(
    options.filter((option) => option.values.length === 1).map((o) => [o.id, o.values[0].value]),
  );
  const stones = Array.isArray(dto.decorativeStones)
    ? dto.decorativeStones
        .map((stone) => (isText(stone) ? stone : (stone?.label ?? null)))
        .filter(isText)
    : [];
  const verified = Boolean(dto.baseMaterial || dto.plating || stones.length > 0);
  const prices = variants.map((variant) => variant.price);

  return Object.freeze({
    source: 'live',
    product: Object.freeze({
      ...product,
      description: isText(dto.description) ? dto.description : '',
      tags: Array.isArray(dto.tags) ? dto.tags.filter(isText) : [],
      price: Math.min(...prices),
      priceTo: Math.max(...prices),
      available: variants.some((variant) => variant.available),
    }),
    options,
    variants,
    gallery,
    mediaByVariant: true,
    defaultSelection: Object.freeze(defaultSelection),
    photographedMetal: null,
    photographedMetalLabel: null,
    productUnavailable: variants.every((variant) => !variant.available),
    materials: Object.freeze({
      baseMaterial: verified ? (dto.baseMaterial ?? null) : null,
      plating: verified ? (dto.plating ?? null) : null,
      finish: verified && isText(dto.finish) ? humanize(dto.finish) : null,
      decorativeStones: verified && stones.length ? stones.join(', ') : null,
      verified,
      listedAs: null,
    }),
    sizeSystem: null,
  });
}

/* ------------------------------------------------------------------ query mapping */

/** UI filter groups ↔ API listing groups. Availability values keep the UI vocabulary. */
export const LIVE_GROUPS = Object.freeze([
  { id: 'categories', param: 'category', label: 'Category', lock: 'category' },
  { id: 'subcategories', param: 'subcategory', label: 'Style', lock: 'subcategory' },
  { id: 'metals', param: 'finish', label: 'Finish' },
  { id: 'gemstones', param: 'stone', label: 'Stone' },
  { id: 'collections', param: 'collection', label: 'Collection', lock: 'collection' },
  { id: 'occasions', param: 'occasion', label: 'Occasion', lock: 'occasion' },
  { id: 'availability', param: 'availability', label: 'Availability' },
]);

const AVAILABILITY_TO_API = { available: 'in-stock', unavailable: 'out-of-stock' };
const AVAILABILITY_FROM_API = { 'in-stock': 'available', 'out-of-stock': 'unavailable' };
const AVAILABILITY_LABELS = { available: 'Ready to Order', unavailable: 'Currently Unavailable' };

const VALUE_PATTERN = /^[\p{L}\p{N}\p{M}]+(?:-[\p{L}\p{N}\p{M}]+)*$/u;

/** URL filter values accepted in live mode (the API validates them again). */
export function isLiveFilterValue(groupId, value) {
  if (groupId === 'availability') return value in AVAILABILITY_TO_API;
  return typeof value === 'string' && value.length <= 120 && VALUE_PATTERN.test(value);
}

/** The API accepts at most 100 characters and 8 terms; longer input is trimmed, not rejected. */
export function normalizeQuery(query = '') {
  return String(query)
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 8)
    .join(' ')
    .slice(0, 100)
    .trim();
}

/**
 * Listing request → API query. `scope` is the route context (`baseFilter`); route scopes lock
 * independently of selectable facets (`categoryScope`, `collectionScope`, curated `view`).
 */
export function toListingParams({
  scope = {},
  query = '',
  filters = {},
  sort,
  defaultSort,
  page = 1,
  pageSize = 12,
}) {
  const params = new URLSearchParams();
  const q = normalizeQuery(query);
  if (q) params.set('q', q);
  if (scope.category) params.set('categoryScope', scope.category);
  if (scope.category && scope.subcategory) params.set('subcategoryScope', scope.subcategory);
  if (scope.collection) params.set('collectionScope', scope.collection);
  if (scope.newArrivalOnly) params.set('view', 'new-arrivals');
  if (scope.bestsellerOnly) params.set('view', 'bestsellers');
  if (scope.excludeProductId) params.set('excludeProductId', scope.excludeProductId);

  const locked = { occasion: scope.occasion, gifting: scope.gifting };
  for (const group of LIVE_GROUPS) {
    let values = [...(filters[group.id] ?? [])];
    if (group.id === 'availability') values = values.map((v) => AVAILABILITY_TO_API[v]);
    if (group.id === 'occasions' && locked.occasion) values = [locked.occasion];
    values = values.filter(Boolean).slice(0, 8);
    if (values.length) params.set(group.param, values.join(','));
  }
  if (locked.gifting) params.set('gifting', locked.gifting);
  if (Number.isFinite(filters.minPrice))
    params.set('minPricePaise', String(Math.round(filters.minPrice) * 100));
  if (Number.isFinite(filters.maxPrice))
    params.set('maxPricePaise', String(Math.round(filters.maxPrice) * 100));

  // Search keeps the API's relevance order unless the customer picked another sort.
  if (sort && !(q && sort === defaultSort)) params.set('sort', sort);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return params;
}

/**
 * API facets → the sidebar's facet groups. Groups locked by the route are hidden; a group shows
 * when it offers a choice (two or more values) or holds a current selection.
 */
export function mapFacetGroups(facets = {}, filters = {}, scope = {}) {
  const groups = [];
  for (const group of LIVE_GROUPS) {
    if (group.lock === 'category' && scope.category) continue;
    if (group.lock === 'subcategory' && scope.subcategory) continue;
    if (group.lock === 'collection' && scope.collection) continue;
    if (group.lock === 'occasion' && scope.occasion) continue;
    const selected = filters[group.id] ?? [];
    const options = (Array.isArray(facets[group.param]) ? facets[group.param] : [])
      .filter((entry) => entry && (isText(entry.value) || Number.isFinite(entry.value)))
      .map((entry) => {
        const value =
          group.id === 'availability' ? AVAILABILITY_FROM_API[entry.value] : String(entry.value);
        if (!value) return null;
        const label =
          group.id === 'availability'
            ? AVAILABILITY_LABELS[value]
            : isText(entry.label) && entry.label !== entry.value
              ? entry.label
              : humanize(value);
        return {
          value,
          label,
          count: Number.isSafeInteger(entry.count) ? entry.count : 0,
          selected: selected.includes(value),
        };
      })
      .filter(Boolean);
    for (const value of selected) {
      if (!options.some((option) => option.value === value)) {
        options.push({ value, label: humanize(value), count: 0, selected: true });
      }
    }
    if (options.length > 1 || selected.length > 0) {
      groups.push({ id: group.id, label: group.label, options });
    }
  }
  return groups;
}

/** Validates `meta`; falls back to what the page itself proves when fields are missing. */
export function mapListingMeta(meta, itemCount, request) {
  const total =
    Number.isSafeInteger(meta?.totalItems) && meta.totalItems >= 0 ? meta.totalItems : null;
  return {
    totalItems: total ?? itemCount,
    hasNextPage: typeof meta?.hasNextPage === 'boolean' ? meta.hasNextPage : false,
    page: Number.isSafeInteger(meta?.page) ? meta.page : request.page,
    pageSize: Number.isSafeInteger(meta?.pageSize) ? meta.pageSize : request.pageSize,
    rankingSource: meta?.rankingSource ?? null,
  };
}
