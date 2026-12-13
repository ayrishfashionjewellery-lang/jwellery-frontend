import { ERROR_CODES } from '@jewellery/shared/constants';
import { ApiClientError } from '@jewellery/shared/api';

import { deriveStockStatus, deriveVariantOptionKey } from '../../utils/formatters.js';

const SORT_TO_PUBLIC_PARAM = {
  featured: 'featured',
  newest: 'newest',
  priceAsc: 'price-asc',
  priceDesc: 'price-desc',
  'price-asc': 'price-asc',
  'price-desc': 'price-desc',
  bestselling: 'bestselling',
  relevance: 'relevance',
};

function normalizeTaxonomyRow(row, parentSlug = null) {
  return {
    ...row,
    id: row.slug,
    slug: row.slug,
    parentId: parentSlug || null,
    parentSlug: parentSlug || null,
  };
}

function normalizeProductRow(row) {
  const id = row.id || row.publicId || '';
  const categorySlug =
    typeof row.category === 'string' ? row.category : row.category?.slug || row.categoryId || '';
  const categoryName =
    typeof row.category === 'string' ? row.category : row.category?.name || row.categoryName || '';
  const subcategorySlug =
    typeof row.subcategory === 'string'
      ? row.subcategory
      : row.subcategory?.slug || row.subcategoryId || '';
  const subcategoryName =
    typeof row.subcategory === 'string'
      ? row.subcategory
      : row.subcategory?.name || row.subcategoryName || '';
  const collections = Array.isArray(row.collections)
    ? row.collections.map((c) => (typeof c === 'string' ? c : c.slug)).filter(Boolean)
    : Array.isArray(row.collectionIds)
      ? row.collectionIds
      : [];
  const images = Array.isArray(row.images)
    ? row.images
    : row.primaryImage
      ? [row.primaryImage]
      : [];

  return {
    ...row,
    id,
    publicId: id,
    category: categorySlug,
    categoryId: categorySlug,
    categoryName,
    subcategory: subcategorySlug || null,
    subcategoryId: subcategorySlug || '',
    subcategoryName,
    collections,
    collectionIds: collections,
    specificationsVerified: Boolean(row.specificationsVerified ?? row.verifiedSpec),
    verifiedSpec: Boolean(row.specificationsVerified ?? row.verifiedSpec),
    priceFromPaise: row.minPricePaise ?? row.priceFromPaise ?? row.pricePaise ?? null,
    priceMaxPaise:
      row.maxPricePaise ?? row.priceMaxPaise ?? row.priceToPaise ?? row.pricePaise ?? null,
    images,
  };
}

function normalizeVariantRow(row) {
  const id = row.id || row.publicId || '';
  return {
    ...row,
    id,
    publicId: id,
    optionKey: row.optionKey || deriveVariantOptionKey(row.options || {}),
  };
}

function normalizeInventoryRow(row) {
  const initialized = row?.initialized !== false && Number.isSafeInteger(row?.availableStock);
  return {
    variantId: row.variantId,
    productId: row.productId,
    initialized,
    availableStock: initialized ? row.availableStock : 0,
    reservedStock: initialized && Number.isSafeInteger(row.reservedStock) ? row.reservedStock : 0,
    totalStock:
      initialized && Number.isSafeInteger(row.totalStock)
        ? row.totalStock
        : initialized
          ? row.availableStock + (row.reservedStock || 0)
          : 0,
    stockStatus: initialized ? row.stockStatus || deriveStockStatus(row) : 'missing',
    saleEnabled: row?.saleEnabled === true,
    variantStatus: row?.variantStatus ?? row?.status ?? null,
    updatedAt: row.updatedAt || null,
    lastAdjustment: row.lastAdjustment || null,
  };
}

function sanitizeImages(images = []) {
  return images
    .filter((img) => img && String(img.url || '').trim() && String(img.alt || '').trim())
    .slice(0, 24)
    .map((img) => ({
      url: String(img.url).trim(),
      alt: String(img.alt).trim(),
      ...(img.role ? { role: img.role } : {}),
    }));
}

function sanitizeVariantOptions(options = {}) {
  const clean = {};
  const finish = String(options.finish ?? '').trim();
  const size = String(options.size ?? '').trim();
  const rawLength =
    options.lengthMm !== undefined && options.lengthMm !== null && options.lengthMm !== ''
      ? Number(options.lengthMm)
      : undefined;
  if (finish) clean.finish = finish;
  if (size) clean.size = size;
  if (Number.isSafeInteger(rawLength) && rawLength >= 1) clean.lengthMm = rawLength;
  if (Array.isArray(options.other) && options.other.length > 0) {
    const other = options.other
      .filter((entry) => String(entry?.name || '').trim() && String(entry?.value || '').trim())
      .map((entry) => ({
        name: String(entry.name).trim().toLowerCase(),
        value: String(entry.value).trim(),
      }));
    if (other.length > 0) clean.other = other;
  }
  return clean;
}

function cleanOptionalText(nextVal, prevVal, isNew) {
  const trimmed = String(nextVal ?? '').trim();
  if (trimmed) return trimmed;
  if (!isNew && prevVal) return null;
  return undefined;
}

function sanitizeProductBody(input, { isNew, existingProduct } = {}) {
  const body = {
    name: String(input.name || '').trim(),
    description: String(input.description || '').trim(),
    category: String(input.category || input.categoryId || '').trim(),
  };

  if (
    isNew ||
    existingProduct?.status !== 'active' ||
    existingProduct.slug !== input.slug?.trim()
  ) {
    body.slug = String(input.slug || '').trim();
  }
  if (isNew && String(input.publicId || input.id || '').trim()) {
    body.id = String(input.publicId || input.id).trim();
  }

  const sub = String(input.subcategory || input.subcategoryId || '').trim();
  if (sub) {
    body.subcategory = sub;
  } else if (!isNew) {
    body.subcategory = null;
  }

  if (Array.isArray(input.collections || input.collectionIds)) {
    body.collections = [
      ...new Set((input.collections || input.collectionIds).filter(Boolean)),
    ].slice(0, 24);
  }
  if (Array.isArray(input.tags)) {
    body.tags = input.tags
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 40);
  }
  if (Array.isArray(input.occasions)) {
    body.occasions = [...new Set(input.occasions.filter(Boolean))].slice(0, 16);
  }
  if (Array.isArray(input.gifting)) {
    body.gifting = [...new Set(input.gifting.filter(Boolean))].slice(0, 16);
  }

  const baseMaterial = cleanOptionalText(input.baseMaterial, existingProduct?.baseMaterial, isNew);
  if (baseMaterial !== undefined) body.baseMaterial = baseMaterial;

  const finish = cleanOptionalText(input.finish, existingProduct?.finish, isNew);
  if (finish !== undefined) body.finish = finish;

  const plating = cleanOptionalText(input.plating, existingProduct?.plating, isNew);
  if (plating !== undefined) body.plating = plating;

  if (Array.isArray(input.decorativeStones)) {
    body.decorativeStones = input.decorativeStones
      .filter((stone) => String(stone?.label || '').trim())
      .slice(0, 16)
      .map((stone) => {
        const entry = { label: String(stone.label).trim() };
        if (String(stone.color || '').trim()) entry.color = String(stone.color).trim();
        if (String(stone.shape || '').trim()) entry.shape = String(stone.shape).trim();
        if (String(stone.setting || '').trim()) entry.setting = String(stone.setting).trim();
        return entry;
      });
  }

  if (Array.isArray(input.images)) {
    body.images = sanitizeImages(input.images);
  }

  if (typeof input.featured === 'boolean') body.featured = input.featured;
  if (typeof input.newArrival === 'boolean') body.newArrival = input.newArrival;
  if (Object.hasOwn(input, 'bestsellerRank') && input.bestsellerRank !== undefined) {
    if (input.bestsellerRank === null) {
      body.bestsellerRank = null;
    } else if (input.bestsellerRank === '') {
      if (!isNew && Number.isSafeInteger(existingProduct?.bestsellerRank)) {
        body.bestsellerRank = null;
      }
    } else {
      body.bestsellerRank = Number(input.bestsellerRank);
    }
  }

  const verified = Boolean(input.specificationsVerified ?? input.verifiedSpec);
  if (verified || (!isNew && existingProduct?.specificationsVerified && verified === false)) {
    body.specificationsVerified = verified;
  }

  if (!isNew && (input.status === 'active' || input.status === 'archived')) {
    body.status = input.status;
  }

  return body;
}

async function fetchAllAdminPages(
  apiClient,
  basePath,
  { signal, status, maxPages = 6, complete = false, validate = complete } = {},
) {
  const items = [];
  let page = 1;
  let lastMeta = { page: 1, pageSize: 48, totalItems: 0, totalPages: 1, hasNextPage: false };

  while (page <= maxPages) {
    const sp = new URLSearchParams({ page: String(page), pageSize: '48' });
    if (status) sp.set('status', status);
    const res = await apiClient.get(`${basePath}?${sp.toString()}`, { signal });
    if (
      validate &&
      (!Array.isArray(res?.data?.items) || !Number.isSafeInteger(res?.meta?.totalItems))
    ) {
      throw new Error('The catalogue response is incomplete. Try again.');
    }
    const pageItems = res?.data?.items || [];
    items.push(...pageItems);
    lastMeta = res?.meta || lastMeta;
    if (!lastMeta.hasNextPage) break;
    page += 1;
  }

  if (complete && (lastMeta.hasNextPage || lastMeta.totalItems !== items.length)) {
    throw new Error('The catalogue totals are incomplete. Try again.');
  }
  return { items, meta: lastMeta };
}

/**
 * Live Phase 16 Administration Repository Adapter.
 *
 * Connects exclusively to verified `/api/v1/admin/*` and public `/api/v1/*` Phase 16
 * endpoints, contains zero mock fixture imports, and preserves fail-closed behaviour.
 */
const mediaPaths = { product: 'products', category: 'categories', collection: 'collections' };
const mediaRoles = new Set(['primary', 'alternate', 'detail', 'scale', 'other']);

async function updateMediaReference(apiClient, asset, { alt, role } = {}) {
  const sourceType = asset?.sourceType;
  const recordId = asset?.sourceId || asset?.productId;
  if (!Object.hasOwn(mediaPaths, sourceType) || !recordId || !asset?.url) {
    throw new Error('Select an image on a catalogue record.');
  }
  const endpoint = `/admin/${mediaPaths[sourceType]}/${encodeURIComponent(recordId)}`;
  const response = await apiClient.get(endpoint);
  const record = response.data?.[sourceType];
  if (record?.status === 'archived') throw new Error('Archived galleries are read-only.');
  const images = record?.images;
  if (!Array.isArray(images)) throw new Error('The current gallery is unavailable.');
  const matches = images.filter((image) => image.url === asset.url);
  if (matches.length !== 1) {
    throw new Error(
      matches.length
        ? 'This image appears more than once. Open the catalogue record to review its gallery.'
        : 'This image is no longer linked to the record.',
    );
  }
  const image = matches[0];
  const nextAlt = (alt ?? image.alt ?? '').trim();
  const nextRole = role ?? image.role ?? 'other';
  if (!nextAlt || nextAlt.length > 250 || !mediaRoles.has(nextRole)) {
    throw new Error('Enter alternative text of 1–250 characters and a valid image role.');
  }
  const updated = {
    ...asset,
    alt: nextAlt,
    role: nextRole,
    isPrimaryForProduct: nextRole === 'primary',
  };
  if (nextAlt !== image.alt || nextRole !== (image.role || 'other')) {
    const nextImages = images.map(({ url, alt, role }) => {
      if (url === asset.url) return { url, alt: nextAlt, role: nextRole };
      const next = nextRole === 'primary' && role === 'primary' ? 'alternate' : role;
      return { url, alt, ...(next ? { role: next } : {}) };
    });
    await apiClient.patch(endpoint, { images: nextImages });
  }
  return { media: updated, isPreviewMutation: false };
}

export function createApiCatalogueAdapter(apiClient) {
  if (!apiClient) {
    throw new Error('createApiCatalogueAdapter requires an initialized apiClient');
  }

  return {
    mode: 'api',
    isPreview: false,

    async getDashboardSummary({ signal } = {}) {
      const res = await apiClient.get('/admin/dashboard/summary', { signal });
      const raw = res?.data?.summary;
      if (!raw || typeof raw !== 'object') {
        throw new ApiClientError({
          message: 'Dashboard summary payload was missing or malformed.',
          status: 502,
          code: ERROR_CODES.INVALID_RESPONSE,
        });
      }

      const safeCount = (val) => (Number.isSafeInteger(val) && val >= 0 ? val : null);
      const ordersAvailable = raw.orders?.available === true;

      return {
        isPreview: false,
        products: {
          total: safeCount(raw.products?.total),
          active: safeCount(raw.products?.active),
          draft: safeCount(raw.products?.draft),
          archived: safeCount(raw.products?.archived),
        },
        taxonomy: {
          categories: safeCount(raw.taxonomy?.categories),
          collections: safeCount(raw.taxonomy?.collections),
        },
        customers: {
          total: safeCount(raw.customers?.total),
        },
        orders: {
          available: ordersAvailable,
          scope: raw.orders?.scope || 'sandbox',
          total: ordersAvailable ? safeCount(raw.orders?.total) : null,
          pending: ordersAvailable ? safeCount(raw.orders?.pending) : null,
          recent: ordersAvailable && Array.isArray(raw.orders?.recent) ? raw.orders.recent : null,
        },
        inventory: {
          lowStockVariants: safeCount(raw.inventory?.lowStockVariants),
          outOfStockVariants: safeCount(raw.inventory?.outOfStockVariants),
          uninitializedVariants: safeCount(raw.inventory?.uninitializedVariants),
          lowStockThreshold: safeCount(raw.inventory?.lowStockThreshold) ?? 3,
        },
        attention: Array.isArray(raw.attention)
          ? raw.attention.map((item) => ({
              publicId: item.publicId,
              name: item.name,
              status: item.status,
              reason: item.reason,
            }))
          : [],
        sales: {
          available: raw.sales?.available === true,
          reason: raw.sales?.reason || null,
        },
      };
    },

    async getProductLifecycleCounts({ signal } = {}) {
      const scope = { total: '', active: 'active', draft: 'draft', archived: 'archived' };
      const totals = await Promise.all(
        Object.entries(scope).map(async ([key, status]) => {
          const query = new URLSearchParams({ page: '1', pageSize: '1' });
          if (status) query.set('status', status);
          try {
            const response = await apiClient.get(`/admin/products?${query}`, { signal });
            const total = response?.meta?.totalItems;
            return [key, Number.isSafeInteger(total) && total >= 0 ? total : null];
          } catch (error) {
            if (error?.name === 'AbortError') throw error;
            return [key, null];
          }
        }),
      );
      return Object.fromEntries(totals);
    },

    async getProductStudioPublishedDetails({ signal } = {}) {
      const { items } = await fetchAllAdminPages(apiClient, '/products', { signal, maxPages: 6 });
      return new Map(
        items
          .filter((row) => row?.id)
          .map((row) => [row.id, normalizeProductRow({ ...row, status: 'active' })]),
      );
    },

    async listProducts(params = {}, { signal } = {}) {
      const {
        q = '',
        categoryId = '',
        subcategoryId = '',
        collectionId = '',
        status = '',
        sort = 'featured',
        page = 1,
        pageSize = 12,
      } = params;

      const trimmedQ = String(q).trim();
      const hasTaxonomyFilter = Boolean(categoryId || subcategoryId || collectionId);
      const isPublicSort = sort && sort !== 'featured';

      // Default Admin Directory or explicit status-scoped browse -> GET /admin/products
      if (!trimmedQ && !hasTaxonomyFilter && !isPublicSort) {
        const sp = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
        });
        if (status) sp.set('status', status);
        const res = await apiClient.get(`/admin/products?${sp.toString()}`, { signal });
        return {
          items: (res?.data?.items || []).map(normalizeProductRow),
          meta: res?.meta || {
            page: 1,
            pageSize,
            totalItems: 0,
            totalPages: 1,
            hasNextPage: false,
          },
          queryScope: 'admin',
        };
      }

      // If filtering within explicitly non-active records (draft/archived), apply client match over admin page
      if (status === 'draft' || status === 'archived') {
        const sp = new URLSearchParams({
          page: '1',
          pageSize: '48',
          status,
        });
        const res = await apiClient.get(`/admin/products?${sp.toString()}`, { signal });
        const allItems = (res?.data?.items || []).map(normalizeProductRow);
        const ql = trimmedQ.toLowerCase();
        const filtered = allItems.filter(
          (item) =>
            !ql ||
            item.name.toLowerCase().includes(ql) ||
            item.slug.toLowerCase().includes(ql) ||
            item.publicId.toLowerCase().includes(ql),
        );
        return {
          items: filtered,
          meta: {
            page: 1,
            pageSize: filtered.length || pageSize,
            totalItems: filtered.length,
            totalPages: 1,
            hasNextPage: false,
          },
          queryScope: 'admin-filtered',
        };
      }

      // Search / taxonomy / price sorting -> live Phase 16 Storefront Catalogue endpoints
      const sp = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      const mappedSort = SORT_TO_PUBLIC_PARAM[sort] || 'featured';
      if (trimmedQ) sp.set('q', trimmedQ);
      if (categoryId) sp.set('category', categoryId);
      if (subcategoryId) sp.set('subcategory', subcategoryId);
      if (collectionId) sp.set('collection', collectionId);
      if (mappedSort) sp.set('sort', trimmedQ && sort === 'featured' ? 'relevance' : mappedSort);

      const endpoint = trimmedQ ? '/search' : '/products';
      const res = await apiClient.get(`${endpoint}?${sp.toString()}`, { signal });
      return {
        items: (res?.data?.items || []).map((row) =>
          normalizeProductRow({ ...row, status: row.status || 'active' }),
        ),
        facets: res?.data?.facets || null,
        meta: res?.meta || { page: 1, pageSize, totalItems: 0, totalPages: 1, hasNextPage: false },
        queryScope: 'public-search',
      };
    },

    async getProduct(idOrSlug, { signal } = {}) {
      const encoded = encodeURIComponent(idOrSlug);
      const [prodRes, varsRes, invRes] = await Promise.all([
        apiClient.get(`/admin/products/${encoded}`, { signal }),
        apiClient.get(`/admin/products/${encoded}/variants?page=1&pageSize=48`, { signal }),
        apiClient.get('/admin/inventory?page=1&pageSize=48', { signal }).catch((err) => {
          if (err?.name === 'AbortError') throw err;
          return { data: { items: [] }, meta: { hasNextPage: false } };
        }),
      ]);

      const invMap = new Map(
        (invRes?.data?.items || []).map((row) => [row.variantId, normalizeInventoryRow(row)]),
      );
      const variants = (varsRes?.data?.items || []).map(normalizeVariantRow);

      // Fill any missing inventory lookups cleanly when catalogue exceeds 48 variants
      if (invRes?.meta?.hasNextPage) {
        const missing = variants.filter((v) => !invMap.has(v.publicId));
        if (missing.length > 0 && missing.length <= 24) {
          const singleRows = await Promise.all(
            missing.map((v) =>
              apiClient
                .get(`/admin/inventory/${encodeURIComponent(v.publicId)}`, { signal })
                .then((r) => normalizeInventoryRow(r.data.inventory))
                .catch((err) => {
                  if (err?.name === 'AbortError') throw err;
                  return null;
                }),
            ),
          );
          for (const entry of singleRows) {
            if (entry) invMap.set(entry.variantId, entry);
          }
        }
      }

      const mergedVariants = variants.map((v) => ({
        ...v,
        inventory: invMap.get(v.publicId) || null,
      }));

      return {
        product: normalizeProductRow(prodRes?.data?.product || {}),
        variants: mergedVariants,
      };
    },

    async verifyPublicProduct(slug, { signal } = {}) {
      try {
        const res = await apiClient.get(`/products/${encodeURIComponent(slug)}`, { signal });
        return res?.data || null;
      } catch (err) {
        if (err?.status === 404) return null;
        throw err;
      }
    },

    async saveProduct(input, { isNew = false, existingProduct = null } = {}) {
      const body = sanitizeProductBody(input, { isNew, existingProduct });
      if (isNew) {
        const created = await apiClient.post('/admin/products', body);
        let saved = normalizeProductRow(created?.data?.product || {});
        if (input.status === 'active' && saved.status === 'draft') {
          const patched = await apiClient.patch(`/admin/products/${encodeURIComponent(saved.id)}`, {
            status: 'active',
          });
          saved = normalizeProductRow(patched?.data?.product || saved);
        }
        return { product: saved, isPreviewMutation: false };
      }

      const targetId = input.id || input.publicId || existingProduct?.id;
      const patched = await apiClient.patch(
        `/admin/products/${encodeURIComponent(targetId)}`,
        body,
      );
      return {
        product: normalizeProductRow(patched?.data?.product || {}),
        isPreviewMutation: false,
      };
    },

    async archiveProduct(publicId) {
      const res = await apiClient.patch(`/admin/products/${encodeURIComponent(publicId)}`, {
        status: 'archived',
      });
      return {
        product: normalizeProductRow(res?.data?.product || {}),
        isPreviewMutation: false,
      };
    },

    async listVariants(productId, _query = {}, { signal } = {}) {
      const detail = await this.getProduct(productId, { signal });
      return detail.variants.map((v) => ({
        ...v,
        productName: detail.product.name,
        productStatus: detail.product.status,
      }));
    },

    async saveVariant(input, { isNew = false } = {}) {
      const productId = input.productId;
      const cleanOptions = sanitizeVariantOptions(input.options);
      const trimmedSku = input.sku ? String(input.sku).trim().toUpperCase() : '';
      const baseBody = {
        ...(trimmedSku ? { sku: trimmedSku } : isNew ? {} : { sku: null }),
        options: cleanOptions,
        pricePaise: Number(input.pricePaise),
        currency: 'INR',
        ...(Array.isArray(input.images) ? { images: sanitizeImages(input.images) } : {}),
      };

      if (isNew) {
        const createBody = {
          ...(String(input.publicId || input.id || '').trim()
            ? { id: String(input.publicId || input.id).trim() }
            : {}),
          ...baseBody,
        };
        const createdRes = await apiClient.post(
          `/admin/products/${encodeURIComponent(productId)}/variants`,
          createBody,
        );
        let variant = normalizeVariantRow(createdRes?.data?.variant || {});

        const desiredStatus =
          input.status === 'active' || input.status === 'archived' ? input.status : undefined;
        const desiredSale = typeof input.saleEnabled === 'boolean' ? input.saleEnabled : false;
        if (desiredStatus || desiredSale) {
          const followUp = {};
          if (desiredStatus) followUp.status = desiredStatus;
          if (desiredSale) followUp.saleEnabled = true;
          const patched = await apiClient.patch(
            `/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variant.id)}`,
            followUp,
          );
          variant = normalizeVariantRow(patched?.data?.variant || variant);
        }
        return { variant, isPreviewMutation: false };
      }

      const variantId = input.id || input.publicId;
      const patchBody = {
        ...baseBody,
        ...(typeof input.saleEnabled === 'boolean' ? { saleEnabled: input.saleEnabled } : {}),
        ...(input.status === 'active' || input.status === 'archived'
          ? { status: input.status }
          : {}),
      };
      const patched = await apiClient.patch(
        `/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`,
        patchBody,
      );
      return {
        variant: normalizeVariantRow(patched?.data?.variant || {}),
        isPreviewMutation: false,
      };
    },

    async listInventory(
      { q = '', availability = '', page = 1, pageSize = 48 } = {},
      { signal } = {},
    ) {
      const sp = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      const res = await apiClient.get(`/admin/inventory?${sp.toString()}`, { signal });
      const rows = (res?.data?.items || []).map((row) => ({
        ...normalizeInventoryRow(row),
        sku: row.sku || '',
        options: row.options || null,
        productName: row.productName || '',
        productStatus: row.productStatus || null,
        image: typeof row.image === 'string' ? row.image : row.image?.url || null,
        reservedStock: Number.isSafeInteger(row.reservedStock) ? row.reservedStock : null,
      }));

      const query = String(q).trim().toLowerCase();
      const filtered = rows.filter((row) => {
        if (availability && row.stockStatus !== availability) return false;
        if (query) {
          const hay =
            `${row.variantId} ${row.productId} ${row.sku} ${row.productName} ${row.lastAdjustment?.reason || ''}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });

      const history = rows
        .filter((row) => row.lastAdjustment)
        .sort(
          (a, b) =>
            new Date(b.lastAdjustment.at || 0).getTime() -
            new Date(a.lastAdjustment.at || 0).getTime(),
        )
        .map((row) => ({
          id: `${row.variantId}-${row.lastAdjustment.at || 'last'}`,
          variantId: row.variantId,
          sku: row.sku || row.variantId,
          delta:
            row.lastAdjustment.delta > 0
              ? `+${row.lastAdjustment.delta}`
              : String(row.lastAdjustment.delta),
          reason: row.lastAdjustment.reason,
          previousAvailable: '—',
          nextAvailable: row.availableStock,
          timestamp: row.lastAdjustment.at || row.updatedAt || 'Recorded',
        }));

      return {
        items: filtered,
        hasServerPagination: Boolean(res?.meta),
        meta: res?.meta || {
          page,
          pageSize,
          totalItems: filtered.length,
          totalPages: 1,
          hasNextPage: false,
        },
        history,
        isPreview: false,
      };
    },

    async getInventoryItem(variantId, { signal } = {}) {
      const res = await apiClient.get(`/admin/inventory/${encodeURIComponent(variantId)}`, {
        signal,
      });
      return normalizeInventoryRow(res?.data?.inventory || {});
    },

    async adjustInventory({
      variantId,
      delta,
      nextAvailableStock,
      currentAvailableStock = 0,
      reason,
      idempotencyKey,
    }) {
      const computedDelta = Number.isSafeInteger(delta)
        ? delta
        : Number.isSafeInteger(nextAvailableStock)
          ? nextAvailableStock - currentAvailableStock
          : 0;

      if (!Number.isSafeInteger(computedDelta) || computedDelta === 0) {
        throw new ApiClientError({
          message: 'Enter a nonzero integer adjustment delta.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const trimmedReason = String(reason ?? '').trim();
      if (!trimmedReason || trimmedReason.length > 300) {
        throw new ApiClientError({
          message: 'An adjustment reason (1–300 chars) is required.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const key = String(idempotencyKey || '').trim();
      if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
        throw new ApiClientError({
          message: 'A valid Idempotency-Key header is required.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }

      const res = await apiClient.post(
        `/admin/inventory/${encodeURIComponent(variantId)}/adjustments`,
        { delta: computedDelta, reason: trimmedReason },
        { headers: { 'Idempotency-Key': key } },
      );

      return {
        inventory: normalizeInventoryRow(res?.data?.inventory || {}),
        isPreviewMutation: false,
      };
    },

    async getPublishedCategoryCounts({ signal } = {}) {
      const { items, meta } = await fetchAllAdminPages(apiClient, '/products', {
        signal,
        complete: true,
      });
      const byCategory = new Map();
      const seen = new Set();
      for (const row of items) {
        if (!row.id || seen.has(row.id) || !row.category?.slug) {
          throw new Error('Published product totals could not be verified.');
        }
        seen.add(row.id);
        const category = row.category.slug;
        byCategory.set(category, (byCategory.get(category) ?? 0) + 1);
        if (row.subcategory?.slug) {
          const key = category + '/' + row.subcategory.slug;
          byCategory.set(key, (byCategory.get(key) ?? 0) + 1);
        }
      }
      return { total: meta.totalItems, byCategory };
    },

    async listCategories({ q = '', status = '' } = {}, { signal, requireComplete = false } = {}) {
      const { items: rawRoots } = await fetchAllAdminPages(apiClient, '/admin/categories', {
        signal,
        complete: requireComplete,
        status: status || undefined,
      });
      const roots = rawRoots.map((row) => normalizeTaxonomyRow(row, null));

      // Fetch scoped subcategories under all root categories
      const allRootCandidates = status
        ? (
            await fetchAllAdminPages(apiClient, '/admin/categories', {
              signal,
              complete: requireComplete,
            })
          ).items
        : rawRoots;
      const subBatches = await Promise.all(
        allRootCandidates.map((root) =>
          fetchAllAdminPages(
            apiClient,
            `/admin/categories/${encodeURIComponent(root.slug)}/subcategories`,
            { signal, status: status || undefined, complete: requireComplete },
          )
            .then((res) => res.items.map((sub) => normalizeTaxonomyRow(sub, root.slug)))
            .catch((err) => {
              if (requireComplete || err?.name === 'AbortError') throw err;
              return [];
            }),
        ),
      );

      const combined = [...roots, ...subBatches.flat()];
      const query = String(q).trim().toLowerCase();
      return combined.filter(
        (cat) => !query || `${cat.name} ${cat.slug}`.toLowerCase().includes(query),
      );
    },

    async saveCategory(input, { isNew = false, existingCategory = null } = {}) {
      const parentSlug = String(input.parentSlug || input.parentId || '').trim();
      const targetSlug = String(existingCategory?.slug || input.slug || '').trim();
      const desc = cleanOptionalText(input.description, existingCategory?.description, isNew);

      const body = {
        name: String(input.name || '').trim(),
        ...(desc !== undefined ? { description: desc } : {}),
        ...(Array.isArray(input.images) ? { images: sanitizeImages(input.images) } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: Number(input.sortOrder) } : {}),
      };

      if (
        isNew ||
        existingCategory?.status !== 'active' ||
        existingCategory.slug !== input.slug?.trim()
      ) {
        body.slug = String(input.slug || '').trim();
      }

      const basePath = parentSlug
        ? `/admin/categories/${encodeURIComponent(parentSlug)}/subcategories`
        : '/admin/categories';

      if (isNew) {
        const res = await apiClient.post(basePath, body);
        let record = parentSlug ? res?.data?.subcategory || {} : res?.data?.category || {};
        if (input.status === 'active' && record.status !== 'active') {
          try {
            const patchRes = await apiClient.patch(
              `${basePath}/${encodeURIComponent(record.slug)}`,
              {
                status: 'active',
              },
            );
            record =
              (parentSlug ? patchRes?.data?.subcategory : patchRes?.data?.category) || record;
          } catch (error) {
            const reason = error?.message || 'Try again from the draft.';
            const publicationError = new Error(`Saved as draft. Could not publish: ${reason}`, {
              cause: error,
            });
            publicationError.savedDraft = normalizeTaxonomyRow(record, parentSlug || null);
            throw publicationError;
          }
        }
        return {
          category: normalizeTaxonomyRow(record, parentSlug || null),
          isPreviewMutation: false,
        };
      }

      if (input.status === 'active' || input.status === 'archived') {
        body.status = input.status;
      }
      const patchRes = await apiClient.patch(`${basePath}/${encodeURIComponent(targetSlug)}`, body);
      const record = (parentSlug ? patchRes?.data?.subcategory : patchRes?.data?.category) || {};
      return {
        category: normalizeTaxonomyRow(record, parentSlug || null),
        isPreviewMutation: false,
      };
    },

    async archiveCategory(slugOrId, { parentSlug = '' } = {}) {
      const path = parentSlug
        ? `/admin/categories/${encodeURIComponent(parentSlug)}/subcategories/${encodeURIComponent(slugOrId)}`
        : `/admin/categories/${encodeURIComponent(slugOrId)}`;
      const res = await apiClient.patch(path, { status: 'archived' });
      const record = (parentSlug ? res?.data?.subcategory : res?.data?.category) || {};
      return {
        category: normalizeTaxonomyRow(record, parentSlug || null),
        isPreviewMutation: false,
      };
    },

    async getPublishedCollectionCounts({ signal } = {}) {
      const res = await apiClient.get('/products?page=1&pageSize=1', { signal });
      const facetRows = res?.data?.facets?.collection;
      if (!Array.isArray(facetRows)) {
        throw new Error('Published collection totals could not be verified.');
      }
      const bySlug = new Map();
      for (const entry of facetRows) {
        if (entry?.value && Number.isSafeInteger(entry.count) && entry.count >= 0) {
          bySlug.set(entry.value, entry.count);
        }
      }
      return {
        bySlug,
        totalPublishedProducts: Number.isSafeInteger(res?.meta?.totalItems)
          ? res.meta.totalItems
          : null,
      };
    },

    async listCollections({ q = '', status = '' } = {}, { signal, requireComplete = false } = {}) {
      const { items } = await fetchAllAdminPages(apiClient, '/admin/collections', {
        signal,
        complete: requireComplete,
        status: status || undefined,
      });
      const query = String(q).trim().toLowerCase();
      return items
        .map((row) => normalizeTaxonomyRow(row, null))
        .filter((col) => !query || `${col.name} ${col.slug}`.toLowerCase().includes(query));
    },

    async getCollection(slug, { signal } = {}) {
      const res = await apiClient.get(`/admin/collections/${encodeURIComponent(slug)}`, { signal });
      return normalizeTaxonomyRow(res?.data?.collection || {}, null);
    },

    async listCollectionProducts(collectionSlug, { signal } = {}) {
      const items = [];
      let page = 1;
      let lastMeta = { page: 1, pageSize: 48, totalItems: 0, totalPages: 1, hasNextPage: false };
      while (page <= 6) {
        const sp = new URLSearchParams({
          page: String(page),
          pageSize: '48',
          collection: collectionSlug,
        });
        const res = await apiClient.get(`/products?${sp.toString()}`, { signal });
        const pageItems = (res?.data?.items || []).map((row) =>
          normalizeProductRow({ ...row, status: row.status || 'active' }),
        );
        items.push(...pageItems);
        lastMeta = res?.meta || lastMeta;
        if (!lastMeta.hasNextPage) break;
        page += 1;
      }
      return { items, meta: lastMeta, scope: 'published' };
    },

    async updateProductCollectionMembership(productId, collectionSlug, { action }) {
      const prodRes = await apiClient.get(`/admin/products/${encodeURIComponent(productId)}`);
      const product = normalizeProductRow(prodRes?.data?.product || {});
      const current = Array.isArray(product.collections) ? product.collections : [];
      const next =
        action === 'remove'
          ? current.filter((slug) => slug !== collectionSlug)
          : [...new Set([...current, collectionSlug])];
      const patched = await apiClient.patch(`/admin/products/${encodeURIComponent(productId)}`, {
        collections: next,
      });
      return {
        product: normalizeProductRow(patched?.data?.product || {}),
        isPreviewMutation: false,
      };
    },

    async saveCollection(input, { isNew = false, existingCollection = null } = {}) {
      const desc = cleanOptionalText(input.description, existingCollection?.description, isNew);
      const body = {
        name: String(input.name || '').trim(),
        ...(desc !== undefined ? { description: desc } : {}),
        ...(Array.isArray(input.images) ? { images: sanitizeImages(input.images) } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: Number(input.sortOrder) } : {}),
      };

      if (
        isNew ||
        existingCollection?.status !== 'active' ||
        existingCollection.slug !== input.slug?.trim()
      ) {
        body.slug = String(input.slug || '').trim();
      }

      if (isNew) {
        const res = await apiClient.post('/admin/collections', body);
        let record = res?.data?.collection || {};
        if (input.status === 'active' && record.status !== 'active') {
          try {
            const patchRes = await apiClient.patch(
              `/admin/collections/${encodeURIComponent(record.slug)}`,
              { status: 'active' },
            );
            record = patchRes?.data?.collection || record;
          } catch (error) {
            const reason = error?.message || 'Try again from the draft.';
            const publicationError = new Error(`Saved as draft. Could not publish: ${reason}`, {
              cause: error,
            });
            publicationError.savedDraft = normalizeTaxonomyRow(record, null);
            throw publicationError;
          }
        }
        return {
          collection: normalizeTaxonomyRow(record, null),
          isPreviewMutation: false,
        };
      }

      if (input.status === 'active' || input.status === 'archived') {
        body.status = input.status;
      }
      const targetSlug = existingCollection?.slug || input.slug;
      const patchRes = await apiClient.patch(
        `/admin/collections/${encodeURIComponent(targetSlug)}`,
        body,
      );
      return {
        collection: normalizeTaxonomyRow(patchRes?.data?.collection || {}, null),
        isPreviewMutation: false,
      };
    },

    async archiveCollection(slugOrId) {
      const res = await apiClient.patch(`/admin/collections/${encodeURIComponent(slugOrId)}`, {
        status: 'archived',
      });
      return {
        collection: normalizeTaxonomyRow(res?.data?.collection || {}, null),
        isPreviewMutation: false,
      };
    },

    async listMedia({ q = '', role = '' } = {}, { signal } = {}) {
      const sources = [
        { sourceType: 'product', path: '/admin/products', maxPages: 10 },
        { sourceType: 'category', path: '/admin/categories', maxPages: 4 },
        { sourceType: 'collection', path: '/admin/collections', maxPages: 4 },
      ];
      const results = await Promise.all(
        sources.map(async ({ sourceType, path, maxPages }) => ({
          sourceType,
          ...(await fetchAllAdminPages(apiClient, path, { signal, maxPages, validate: true })),
        })),
      );
      const search = q.trim().toLowerCase();
      const items = results
        .flatMap(({ sourceType, items: rows }) =>
          rows.flatMap((row) => {
            const id = sourceType === 'product' ? row.id : row.slug;
            return (row.images || []).map((image, index) => ({
              id: `${sourceType}-${id}-${index}`,
              sourceType,
              sourceId: id,
              productId: id,
              productName: row.name,
              recordStatus: row.status,
              filename: image.url.split('/').pop() || image.url,
              url: image.url,
              alt: image.alt,
              role: image.role || 'other',
              isPrimaryForProduct: image.role === 'primary',
            }));
          }),
        )
        .filter(
          (asset) =>
            (!role || asset.role === role) &&
            (!search ||
              [asset.filename, asset.productName, asset.alt].some((value) =>
                value?.toLowerCase().includes(search),
              )),
        );
      return {
        items,
        partial: results.some(
          (result) => result.meta.hasNextPage || result.items.length !== result.meta.totalItems,
        ),
      };
    },

    updateMediaMetadata(asset, value) {
      return updateMediaReference(apiClient, asset, value);
    },

    setPrimaryMedia(asset) {
      return updateMediaReference(apiClient, asset, { role: 'primary' });
    },
  };
}
