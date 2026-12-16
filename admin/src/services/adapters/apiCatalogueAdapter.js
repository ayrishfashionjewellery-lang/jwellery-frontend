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
  const availableStock = initialized ? row.availableStock : 0;
  const threshold = Number.isSafeInteger(row?.lowStockThreshold) ? row.lowStockThreshold : 3;
  const lowStock =
    typeof row?.lowStock === 'boolean'
      ? row.lowStock
      : initialized && availableStock > 0 && availableStock <= threshold;
  return {
    variantId: row.variantId,
    productId: row.productId,
    productName: row.productName || '',
    sku: row.sku || '',
    options: row.options && typeof row.options === 'object' ? row.options : {},
    initialized,
    availableStock,
    reservedStock: initialized && Number.isSafeInteger(row.reservedStock) ? row.reservedStock : 0,
    totalStock:
      initialized && Number.isSafeInteger(row.totalStock)
        ? row.totalStock
        : initialized
          ? availableStock + (row.reservedStock || 0)
          : 0,
    stockStatus: initialized ? row.stockStatus || deriveStockStatus(row) : 'missing',
    lowStockThreshold: threshold,
    lowStock,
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

function isBackendImageId(asset) {
  return Boolean(asset?.imageId) || /^[a-f0-9]{64}$/.test(String(asset?.id || ''));
}

function normalizeMediaGroup(group) {
  const productId = group?.productId || '';
  const productName = group?.productName || productId || 'Untitled product';
  const productStatus = group?.productStatus || 'draft';
  const rawImages = Array.isArray(group?.images) ? group.images : [];
  const images = rawImages.map((img, idx) => {
    const role = img?.role || 'other';
    const imageId = img?.id || '';
    const url = img?.url || '';
    return {
      id: imageId || `prod-${productId}-${idx}`,
      imageId,
      sourceType: 'product',
      sourceId: productId,
      sourceSlug: productId,
      recordStatus: productStatus,
      imageIndex: idx,
      productId,
      productName,
      productStatus,
      filename: url.split('/').pop() || url,
      url,
      alt: img?.alt || '',
      role,
      provenance: 'product_gallery',
      qualityStatus: 'approved_origin',
      isPrimaryForProduct: role === 'primary',
    };
  });
  return {
    productId,
    productName,
    productStatus,
    images,
  };
}

const ALLOWED_UPLOAD_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

function validateRawImageUpload(file, alt, { requireAlt = true } = {}) {
  if (!file || typeof file !== 'object') {
    throw new ApiClientError({
      message: 'Select a JPEG, PNG, or WebP image file to upload.',
      status: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
  }
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type)) {
    throw new ApiClientError({
      message: 'Only JPEG, PNG, or WebP images are accepted (up to 3 MiB).',
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
    });
  }
  if (Number(file.size) > MAX_UPLOAD_BYTES) {
    throw new ApiClientError({
      message: 'Image file size must not exceed 3 MiB.',
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
  }
  const trimmedAlt = String(alt ?? '').trim();
  if (requireAlt && (!trimmedAlt || trimmedAlt.length > 250)) {
    throw new ApiClientError({
      message: 'Alternative text (1–250 characters) is required.',
      status: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return trimmedAlt;
}

/**
 * Live ADM-02 Administration Repository Adapter.
 *
 * Connects exclusively to verified `/api/v1/admin/*` and public `/api/v1/*` endpoints,
 * contains zero mock fixture imports, and preserves fail-closed behaviour.
 */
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

      // If filtering within explicitly non-active records (draft/archived), use collection admin endpoint when scoped by collectionId
      if (status === 'draft' || status === 'archived') {
        if (collectionId && !trimmedQ && !categoryId && !subcategoryId) {
          const sp = new URLSearchParams({
            page: String(page),
            pageSize: String(pageSize),
            status,
          });
          const res = await apiClient.get(
            `/admin/collections/${encodeURIComponent(collectionId)}/products?${sp.toString()}`,
            { signal },
          );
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
        apiClient
          .get(`/admin/inventory?productId=${encoded}&page=1&pageSize=48`, { signal })
          .catch((err) => {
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
        const desiredPolicy =
          input.stockPolicy === 'tracked' || input.stockPolicy === 'confirm_on_order'
            ? input.stockPolicy
            : undefined;
        if (desiredStatus || desiredSale || desiredPolicy) {
          const followUp = {};
          if (desiredStatus) followUp.status = desiredStatus;
          if (desiredSale) followUp.saleEnabled = true;
          if (desiredPolicy) followUp.stockPolicy = desiredPolicy;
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
        ...(input.stockPolicy === 'tracked' || input.stockPolicy === 'confirm_on_order'
          ? { stockPolicy: input.stockPolicy }
          : {}),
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
      {
        q = '',
        productId = '',
        status = '',
        stock = '',
        availability = '',
        page = 1,
        pageSize = 24,
      } = {},
      { signal } = {},
    ) {
      const sp = new URLSearchParams({
        page: String(page),
        pageSize: String(Math.min(48, Math.max(1, Number(pageSize) || 24))),
      });
      if (status) sp.set('status', status);
      if (productId) sp.set('productId', productId);
      const resolvedStock =
        stock || (availability === 'missing' ? 'uninitialized' : availability || '');
      if (resolvedStock) sp.set('stock', resolvedStock);

      const res = await apiClient.get(`/admin/inventory?${sp.toString()}`, { signal });
      const rows = (res?.data?.items || []).map((row) => ({
        ...normalizeInventoryRow(row),
        productStatus: row.productStatus || null,
        image: typeof row.image === 'string' ? row.image : row.image?.url || null,
        reservedStock: Number.isSafeInteger(row.reservedStock) ? row.reservedStock : null,
      }));

      const query = String(q).trim().toLowerCase();
      const filtered = rows.filter((row) => {
        if (query) {
          const hay =
            `${row.sku} ${row.productName} ${row.variantId} ${row.productId} ${row.lastAdjustment?.reason || ''}`.toLowerCase();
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
          sku: row.sku || row.variantId,
          variantId: row.variantId,
          productName: row.productName || row.productId,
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
        qFiltered: Boolean(query),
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

    async verifyPublicCollection(slug, { signal } = {}) {
      try {
        const [colRes, prodsRes] = await Promise.all([
          apiClient.get(`/collections/${encodeURIComponent(slug)}`, { signal }),
          apiClient.get(`/products?collection=${encodeURIComponent(slug)}&page=1&pageSize=12`, {
            signal,
          }),
        ]);
        return {
          collection: colRes?.data?.collection || null,
          products: (prodsRes?.data?.items || []).map((row) =>
            normalizeProductRow({ ...row, status: row.status || 'active' }),
          ),
          totalProducts: prodsRes?.meta?.totalItems ?? 0,
        };
      } catch (err) {
        if (err?.status === 404) return null;
        throw err;
      }
    },

    async listCollectionProducts(collectionSlug, { signal } = {}) {
      const [{ items, meta }, publishedRes] = await Promise.all([
        fetchAllAdminPages(
          apiClient,
          `/admin/collections/${encodeURIComponent(collectionSlug)}/products`,
          { signal, maxPages: 6 },
        ),
        apiClient
          .get(`/products?collection=${encodeURIComponent(collectionSlug)}&page=1&pageSize=48`, {
            signal,
          })
          .catch(() => null),
      ]);
      const publishedMap = new Map(
        (publishedRes?.data?.items || [])
          .filter((row) => row?.id)
          .map((row) => [row.id, normalizeProductRow({ ...row, status: 'active' })]),
      );
      return {
        items: items.map((raw) => {
          const base = normalizeProductRow(raw);
          const pub = publishedMap.get(base.publicId);
          return pub
            ? {
                ...base,
                categoryName: base.categoryName || pub.categoryName,
                subcategoryName: base.subcategoryName || pub.subcategoryName,
                priceFromPaise: base.priceFromPaise ?? pub.priceFromPaise,
                priceMaxPaise: base.priceMaxPaise ?? pub.priceMaxPaise,
              }
            : base;
        }),
        meta,
        scope: 'all',
      };
    },

    async updateCollectionProducts(collectionSlug, { add = [], remove = [] } = {}) {
      const res = await apiClient.patch(
        `/admin/collections/${encodeURIComponent(collectionSlug)}/products`,
        { add, remove },
      );
      return {
        membership: res?.data?.membership || null,
        isPreviewMutation: false,
      };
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

    async listMediaGroups(
      { status = '', productId = '', role = '', page = 1, pageSize = 12 } = {},
      { signal } = {},
    ) {
      const sp = new URLSearchParams({
        page: String(page),
        pageSize: String(Math.min(48, Math.max(1, Number(pageSize) || 12))),
      });
      if (status) sp.set('status', status);
      if (productId) sp.set('productId', productId);
      if (role) sp.set('role', role);
      const res = await apiClient.get(`/admin/media?${sp.toString()}`, { signal });
      const groups = (res?.data?.items || []).map(normalizeMediaGroup);
      return {
        groups,
        assets: groups.flatMap((g) => g.images),
        meta: res?.meta || {
          page: 1,
          pageSize: Number(pageSize) || 12,
          totalItems: groups.length,
          totalPages: 1,
          hasNextPage: false,
        },
      };
    },

    async getProductMedia(productId, { signal } = {}) {
      const res = await apiClient.get(`/admin/media/products/${encodeURIComponent(productId)}`, {
        signal,
      });
      return normalizeMediaGroup(res?.data?.media || {});
    },

    async uploadProductMediaImage({ productId, file, alt, role = '' } = {}) {
      if (!productId) {
        throw new ApiClientError({
          message: 'Select a target product before uploading an image.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const trimmedAlt = validateRawImageUpload(file, alt, { requireAlt: true });
      const sp = new URLSearchParams({ alt: trimmedAlt });
      if (role) sp.set('role', role);
      const res = await apiClient.requestRaw(
        `/admin/media/products/${encodeURIComponent(productId)}/images?${sp.toString()}`,
        { method: 'POST', body: file, contentType: file.type },
      );
      return {
        mediaGroup: normalizeMediaGroup(res?.data?.media || {}),
        isPreviewMutation: false,
      };
    },

    async replaceProductMediaImage({ productId, imageId, file, alt, role = '' } = {}) {
      if (!productId || !imageId) {
        throw new ApiClientError({
          message: 'Select an image entry to replace.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const trimmedAlt = validateRawImageUpload(file, alt, { requireAlt: true });
      const sp = new URLSearchParams({ alt: trimmedAlt });
      if (role) sp.set('role', role);
      const res = await apiClient.requestRaw(
        `/admin/media/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}?${sp.toString()}`,
        { method: 'PUT', body: file, contentType: file.type },
      );
      return {
        mediaGroup: normalizeMediaGroup(res?.data?.media || {}),
        isPreviewMutation: false,
      };
    },

    async unlinkProductMediaImage(asset) {
      const targetProductId = asset?.productId || asset?.sourceId;
      const targetImageId = asset?.imageId || asset?.id;
      if (!targetProductId || !isBackendImageId({ ...asset, id: targetImageId })) {
        throw new ApiClientError({
          message: 'Select a valid product image to unlink.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const res = await apiClient.delete(
        `/admin/media/products/${encodeURIComponent(targetProductId)}/images/${encodeURIComponent(targetImageId)}`,
      );
      return {
        mediaGroup: normalizeMediaGroup(res?.data?.media || {}),
        isPreviewMutation: false,
      };
    },

    async listMedia(
      { q = '', role = '', sourceType = '', primaryOnly = false, status = '', productId = '' } = {},
      { signal } = {},
    ) {
      const needsProductMedia = !sourceType || sourceType === 'product';
      const needsEditorial =
        !sourceType || sourceType === 'category' || sourceType === 'collection';

      const [mediaPages, catsRes, colsRes] = await Promise.all([
        needsProductMedia
          ? fetchAllAdminPages(apiClient, '/admin/media', {
              signal,
              status: status || undefined,
              maxPages: 10,
              validate: true,
            })
          : Promise.resolve({ items: [], meta: { totalItems: 0, hasNextPage: false } }),
        needsEditorial && (!sourceType || sourceType === 'category')
          ? fetchAllAdminPages(apiClient, '/admin/categories', {
              signal,
              maxPages: 4,
              validate: true,
            })
          : Promise.resolve({ items: [], meta: { totalItems: 0, hasNextPage: false } }),
        needsEditorial && (!sourceType || sourceType === 'collection')
          ? fetchAllAdminPages(apiClient, '/admin/collections', {
              signal,
              maxPages: 4,
              validate: true,
            })
          : Promise.resolve({ items: [], meta: { totalItems: 0, hasNextPage: false } }),
      ]);

      const entries = [];
      for (const rawGroup of mediaPages.items) {
        const group = normalizeMediaGroup(rawGroup);
        if (productId && group.productId !== productId) continue;
        entries.push(...group.images);
      }
      for (const c of catsRes.items) {
        const imgs = Array.isArray(c.images) ? c.images : [];
        imgs.forEach((img, idx) => {
          const imgRole = img.role || 'primary';
          entries.push({
            id: `cat-${c.slug}-${idx}`,
            sourceType: 'category',
            sourceId: c.slug,
            sourceSlug: c.slug,
            recordStatus: c.status,
            imageIndex: idx,
            productId: c.slug,
            productName: c.name,
            filename: img.url.split('/').pop() || img.url,
            url: img.url,
            alt: img.alt,
            role: imgRole,
            provenance: 'external_ref',
            qualityStatus: 'external_origin',
            isPrimaryForProduct: imgRole === 'primary',
          });
        });
      }
      for (const col of colsRes.items) {
        const imgs = Array.isArray(col.images) ? col.images : [];
        imgs.forEach((img, idx) => {
          const imgRole = img.role || 'primary';
          entries.push({
            id: `col-${col.slug}-${idx}`,
            sourceType: 'collection',
            sourceId: col.slug,
            sourceSlug: col.slug,
            recordStatus: col.status,
            imageIndex: idx,
            productId: col.slug,
            productName: col.name,
            filename: img.url.split('/').pop() || img.url,
            url: img.url,
            alt: img.alt,
            role: imgRole,
            provenance: 'external_ref',
            qualityStatus: 'external_origin',
            isPrimaryForProduct: imgRole === 'primary',
          });
        });
      }

      const query = String(q).trim().toLowerCase();
      const filtered = entries.filter((item) => {
        if (role && item.role !== role) return false;
        if (sourceType && item.sourceType !== sourceType) return false;
        if (primaryOnly && !item.isPrimaryForProduct) return false;
        if (
          query &&
          !`${item.productName} ${item.filename} ${item.alt} ${item.sourceType}`
            .toLowerCase()
            .includes(query)
        ) {
          return false;
        }
        return true;
      });
      const partial = [mediaPages, catsRes, colsRes].some(
        (result) => result.meta?.hasNextPage || result.items.length !== result.meta?.totalItems,
      );
      return { items: filtered, partial };
    },

    async updateMediaMetadata(asset, { alt, role } = {}) {
      if (!asset || !(asset.sourceId || asset.productId)) {
        throw new ApiClientError({
          message: 'Select a valid media entry to update.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const trimmedAlt = String(alt ?? asset.alt ?? '').trim();
      if (!trimmedAlt || trimmedAlt.length > 250) {
        throw new ApiClientError({
          message: 'Alternative text (1–250 characters) is required.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const nextRole = role || asset.role || 'other';
      const sourceType = asset.sourceType || 'product';
      const targetId = asset.sourceId || asset.productId;

      if (sourceType === 'product' && isBackendImageId(asset)) {
        if (trimmedAlt === String(asset.alt ?? '').trim() && nextRole === (asset.role || 'other')) {
          return {
            media: {
              ...asset,
              alt: trimmedAlt,
              role: nextRole,
              isPrimaryForProduct: nextRole === 'primary',
            },
            isPreviewMutation: false,
          };
        }
        const imageId = asset.imageId || asset.id;
        const body = {};
        if (alt !== undefined) body.alt = trimmedAlt;
        if (role !== undefined) body.role = nextRole;
        const res = await apiClient.patch(
          `/admin/media/products/${encodeURIComponent(targetId)}/images/${encodeURIComponent(imageId)}`,
          body,
        );
        const mediaGroup = normalizeMediaGroup(res?.data?.media || {});
        const updated = mediaGroup.images.find(
          (i) => i.imageId === imageId || i.url === asset.url,
        ) || {
          ...asset,
          alt: trimmedAlt,
          role: nextRole,
          isPrimaryForProduct: nextRole === 'primary',
        };
        return {
          media: updated,
          mediaGroup,
          isPreviewMutation: false,
        };
      }

      const endpoint =
        sourceType === 'product'
          ? `/admin/products/${encodeURIComponent(targetId)}`
          : sourceType === 'category'
            ? `/admin/categories/${encodeURIComponent(targetId)}`
            : `/admin/collections/${encodeURIComponent(targetId)}`;
      const recordKey = sourceType;
      const res = await apiClient.get(endpoint);
      const record = res?.data?.[recordKey];
      if (record?.status === 'archived') {
        throw new ApiClientError({
          message: 'Archived galleries are read-only.',
          status: 409,
          code: 'CATALOGUE_CONFLICT',
        });
      }
      const currentImages = record?.images;
      if (!Array.isArray(currentImages)) {
        throw new ApiClientError({
          message: 'The current gallery is unavailable.',
          status: 500,
          code: ERROR_CODES.INVALID_RESPONSE,
        });
      }
      const urlMatches = currentImages.filter((img) => img.url === asset.url);
      if (urlMatches.length !== 1) {
        throw new ApiClientError({
          message: urlMatches.length
            ? 'This image appears more than once. Open the catalogue record to review its gallery.'
            : 'This image is no longer linked to the record.',
          status: urlMatches.length ? 409 : 404,
          code: urlMatches.length ? 'CATALOGUE_CONFLICT' : ERROR_CODES.NOT_FOUND,
        });
      }
      const matchIdx = currentImages.findIndex((img) => img.url === asset.url);
      const matched = currentImages[matchIdx];
      if (trimmedAlt !== matched.alt || nextRole !== (matched.role || 'other')) {
        const updatedImages = currentImages.map((img, idx) => {
          if (idx === matchIdx) {
            return { url: img.url, alt: trimmedAlt, role: nextRole };
          }
          const resolvedRole =
            nextRole === 'primary' && img.role === 'primary' ? 'alternate' : img.role || 'other';
          return { url: img.url, alt: img.alt, ...(resolvedRole ? { role: resolvedRole } : {}) };
        });
        await apiClient.patch(endpoint, { images: updatedImages });
      }
      return {
        media: {
          ...asset,
          alt: trimmedAlt,
          role: nextRole,
          isPrimaryForProduct: nextRole === 'primary',
        },
        isPreviewMutation: false,
      };
    },

    async setPrimaryMedia(asset) {
      if (!asset || !asset.url || !(asset.sourceId || asset.productId)) {
        throw new ApiClientError({
          message: 'Select a valid media entry to promote as primary.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const sourceType = asset.sourceType || 'product';
      const targetId = asset.sourceId || asset.productId;

      if (sourceType === 'product' && isBackendImageId(asset)) {
        const imageId = asset.imageId || asset.id;
        const res = await apiClient.patch(
          `/admin/media/products/${encodeURIComponent(targetId)}/images/${encodeURIComponent(imageId)}`,
          { role: 'primary' },
        );
        const mediaGroup = normalizeMediaGroup(res?.data?.media || {});
        const updated = mediaGroup.images.find(
          (i) => i.imageId === imageId || i.url === asset.url,
        ) || {
          ...asset,
          role: 'primary',
          isPrimaryForProduct: true,
        };
        return {
          media: updated,
          mediaGroup,
          isPreviewMutation: false,
        };
      }

      const endpoint =
        sourceType === 'product'
          ? `/admin/products/${encodeURIComponent(targetId)}`
          : sourceType === 'category'
            ? `/admin/categories/${encodeURIComponent(targetId)}`
            : `/admin/collections/${encodeURIComponent(targetId)}`;
      const prodRes = await apiClient.get(endpoint);
      const record = prodRes?.data?.[sourceType];
      if (record?.status === 'archived') {
        throw new ApiClientError({
          message: 'Archived galleries are read-only.',
          status: 409,
          code: 'CATALOGUE_CONFLICT',
        });
      }
      const currentImages = record?.images;
      if (!Array.isArray(currentImages)) {
        throw new ApiClientError({
          message: 'The current gallery is unavailable.',
          status: 500,
          code: ERROR_CODES.INVALID_RESPONSE,
        });
      }
      const urlMatches = currentImages.filter((img) => img.url === asset.url);
      if (urlMatches.length !== 1) {
        throw new ApiClientError({
          message: urlMatches.length
            ? 'This image appears more than once. Open the catalogue record to review its gallery.'
            : 'This image is no longer linked to the record.',
          status: urlMatches.length ? 409 : 404,
          code: urlMatches.length ? 'CATALOGUE_CONFLICT' : ERROR_CODES.NOT_FOUND,
        });
      }
      const matched = urlMatches[0];
      if ((matched.role || 'other') !== 'primary') {
        const nextImages = currentImages.map((img) => {
          if (img.url === asset.url) return { url: img.url, alt: img.alt, role: 'primary' };
          const resolvedRole = img.role === 'primary' ? 'alternate' : img.role;
          return { url: img.url, alt: img.alt, ...(resolvedRole ? { role: resolvedRole } : {}) };
        });
        await apiClient.patch(endpoint, { images: nextImages });
      }
      return {
        media: { ...asset, role: 'primary', isPrimaryForProduct: true },
        isPreviewMutation: false,
      };
    },

    async attachMediaReference({ targetType = 'product', targetId, url, alt, role = 'alternate' }) {
      const cleanId = String(targetId || '').trim();
      const cleanUrl = String(url || '').trim();
      const cleanAlt = String(alt || '').trim();
      if (!cleanId || !cleanUrl || !cleanAlt) {
        throw new ApiClientError({
          message: 'Select a target record and provide an image URL and alt text.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const endpoint =
        targetType === 'product'
          ? `/admin/products/${encodeURIComponent(cleanId)}`
          : targetType === 'category'
            ? `/admin/categories/${encodeURIComponent(cleanId)}`
            : `/admin/collections/${encodeURIComponent(cleanId)}`;
      const currentImages =
        targetType === 'product'
          ? ((await apiClient.get(`/admin/media/products/${encodeURIComponent(cleanId)}`))?.data
              ?.media?.images ?? [])
          : ((await apiClient.get(endpoint))?.data?.[targetType]?.images ?? []);
      if (currentImages.length >= 24) {
        throw new ApiClientError({
          message: 'This record already has the maximum of 24 image references.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const nextImages = currentImages.map((img) => ({
        url: img.url,
        alt: img.alt,
        role: role === 'primary' && img.role === 'primary' ? 'alternate' : img.role || 'other',
      }));
      const entry = { url: cleanUrl, alt: cleanAlt, role };
      if (role === 'primary') {
        nextImages.unshift(entry);
      } else {
        nextImages.push(entry);
      }
      await apiClient.patch(endpoint, { images: nextImages });
      return { isPreviewMutation: false };
    },

    async getSettings({ signal } = {}) {
      const res = await apiClient.get('/admin/settings', { signal });
      return res?.data?.settings || null;
    },

    async updateGeneralSettings({ expectedRevision, displayName, timezone } = {}) {
      const body = { expectedRevision };
      if (displayName !== undefined) body.displayName = displayName;
      if (timezone !== undefined) body.timezone = timezone;
      const res = await apiClient.patch('/admin/settings/general', body);
      return {
        general: res?.data?.general || null,
        isPreviewMutation: false,
      };
    },

    async validateSettingsProposal({ section, proposal } = {}) {
      const res = await apiClient.post('/admin/settings/proposals/validate', {
        section,
        proposal,
      });
      return {
        validation: res?.data?.validation || null,
        isPreviewMutation: false,
      };
    },
  };
}
