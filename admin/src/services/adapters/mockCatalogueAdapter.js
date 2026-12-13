import { ERROR_CODES } from '@jewellery/shared/constants';
import { ApiClientError } from '@jewellery/shared/api';

import {
  MOCK_CATEGORIES,
  MOCK_COLLECTIONS,
  MOCK_INVENTORY,
  MOCK_INVENTORY_HISTORY,
  MOCK_MEDIA_ASSETS,
  MOCK_PRODUCTS,
  MOCK_VARIANTS,
} from '../../data/mockSeed.js';
import { deriveStockStatus, deriveVariantOptionKey, isValidSlug } from '../../utils/formatters.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function computeProductSummary(product, variants, inventory, categories) {
  const prodVariants = variants.filter((v) => v.productId === product.publicId);
  const category = categories.find((c) => c.id === product.categoryId);
  const subcategory = categories.find((c) => c.id === product.subcategoryId);

  let priceFromPaise = null;
  let priceMaxPaise = null;
  let availableTotal = 0;
  let reservedTotal = 0;
  let missingInventoryCount = 0;

  for (const variant of prodVariants) {
    if (priceFromPaise === null || variant.pricePaise < priceFromPaise) {
      priceFromPaise = variant.pricePaise;
    }
    if (priceMaxPaise === null || variant.pricePaise > priceMaxPaise) {
      priceMaxPaise = variant.pricePaise;
    }
    const inv = inventory.find((item) => item.variantId === variant.publicId);
    if (!inv) {
      missingInventoryCount += 1;
    } else {
      availableTotal += inv.availableStock;
      reservedTotal += inv.reservedStock;
    }
  }

  return {
    ...clone(product),
    id: product.publicId,
    categorySlug: category?.slug || product.categoryId,
    categoryName: category?.name || 'Uncategorized',
    subcategorySlug: subcategory?.slug || product.subcategoryId || '',
    subcategoryName: subcategory?.name || '',
    collections: product.collectionIds || [],
    specificationsVerified: Boolean(product.specificationsVerified ?? product.verifiedSpec),
    variantCount: prodVariants.length,
    priceFromPaise,
    priceMaxPaise,
    availableTotal,
    reservedTotal,
    missingInventoryCount,
  };
}

/**
 * Creates the development-only local stateful repository mirroring Phase 14/16 rules.
 * Kept isolated from `apiCatalogueAdapter` so production bundles tree-shake all fixture data.
 */
export function createMockCatalogueAdapter() {
  const categories = clone(MOCK_CATEGORIES);
  const collections = clone(MOCK_COLLECTIONS);
  const products = clone(MOCK_PRODUCTS);
  const variants = clone(MOCK_VARIANTS);
  const inventory = clone(MOCK_INVENTORY);
  const inventoryHistory = clone(MOCK_INVENTORY_HISTORY);
  const media = clone(MOCK_MEDIA_ASSETS);
  const idempotencyReceipts = new Map();

  return {
    mode: 'preview',
    isPreview: true,

    async getDashboardSummary() {
      const rootCategories = categories.filter((c) => !c.parentId);
      const activeProductIds = new Set(
        products.filter((p) => p.status === 'active').map((p) => p.publicId),
      );
      const activeVariantsOfActiveProducts = variants.filter(
        (v) => v.status === 'active' && activeProductIds.has(v.productId),
      );
      let lowStockVariants = 0;
      let outOfStockVariants = 0;
      let uninitializedVariants = 0;

      for (const v of activeVariantsOfActiveProducts) {
        const inv = inventory.find((i) => i.variantId === v.publicId);
        if (!inv) uninitializedVariants += 1;
        else if (inv.availableStock === 0) outOfStockVariants += 1;
        else if (inv.availableStock <= 3) lowStockVariants += 1;
      }

      const attention = products
        .filter(
          (p) =>
            p.status === 'draft' ||
            (p.status === 'active' && !(p.images || []).some((img) => img.role === 'primary')),
        )
        .slice(0, 5)
        .map((p) => ({
          publicId: p.publicId,
          name: p.name,
          status: p.status,
          reason: p.status === 'draft' ? 'DRAFT' : 'MISSING_PRIMARY_IMAGE',
        }));

      return {
        isPreview: true,
        products: {
          total: products.length,
          active: products.filter((p) => p.status === 'active').length,
          draft: products.filter((p) => p.status === 'draft').length,
          archived: products.filter((p) => p.status === 'archived').length,
        },
        taxonomy: {
          categories: rootCategories.length,
          collections: collections.length,
        },
        customers: {
          total: null,
        },
        orders: {
          available: false,
          scope: 'sandbox',
          total: null,
          pending: null,
          recent: null,
        },
        inventory: {
          lowStockVariants,
          outOfStockVariants,
          uninitializedVariants,
          lowStockThreshold: 3,
        },
        attention,
        sales: {
          available: false,
          reason: 'LOCAL_PREVIEW_MODE',
        },
      };
    },

    async listProducts({
      q = '',
      categoryId = '',
      subcategoryId = '',
      collectionId = '',
      status = '',
      sort = 'featured',
      page = 1,
      pageSize = 8,
    } = {}) {
      const query = String(q).trim().toLowerCase();
      let enriched = products.map((p) => computeProductSummary(p, variants, inventory, categories));

      enriched = enriched.filter((item) => {
        if (categoryId && item.categoryId !== categoryId) return false;
        if (subcategoryId && item.subcategoryId !== subcategoryId) return false;
        if (collectionId && !item.collectionIds.includes(collectionId)) return false;
        if (status && item.status !== status) return false;
        if (query) {
          const hay = [
            item.name,
            item.publicId,
            item.slug,
            item.subcategoryName,
            ...(item.tags || []),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });

      enriched.sort((a, b) => {
        if (sort === 'newest') return (a.newestOrder ?? 999) - (b.newestOrder ?? 999);
        if (sort === 'priceAsc' || sort === 'price-asc')
          return (
            (a.priceFromPaise ?? 0) - (b.priceFromPaise ?? 0) ||
            a.publicId.localeCompare(b.publicId)
          );
        if (sort === 'priceDesc' || sort === 'price-desc')
          return (
            (b.priceFromPaise ?? 0) - (a.priceFromPaise ?? 0) ||
            a.publicId.localeCompare(b.publicId)
          );
        if (sort === 'nameAsc')
          return a.name.localeCompare(b.name, 'en') || a.publicId.localeCompare(b.publicId);
        return (
          Number(b.featured) - Number(a.featured) ||
          (a.newestOrder ?? 999) - (b.newestOrder ?? 999) ||
          a.publicId.localeCompare(b.publicId)
        );
      });

      const boundedSize = Math.min(48, Math.max(1, Number(pageSize) || 8));
      const totalItems = enriched.length;
      const maxPage = Math.max(1, Math.ceil(totalItems / boundedSize));
      const currentPage = Math.min(maxPage, Math.max(1, Number(page) || 1));
      const start = (currentPage - 1) * boundedSize;
      const items = enriched.slice(start, start + boundedSize);

      return {
        items,
        meta: {
          page: currentPage,
          pageSize: boundedSize,
          totalItems,
          totalPages: maxPage,
          hasNextPage: currentPage < maxPage,
        },
      };
    },

    async getProduct(publicId) {
      const product = products.find((p) => p.publicId === publicId);
      if (!product) {
        throw new ApiClientError({
          message: 'Product not found in preview dataset.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      const prodVariants = variants
        .filter((v) => v.productId === product.publicId)
        .map((v) => {
          const inv = inventory.find((i) => i.variantId === v.publicId) || null;
          return {
            ...clone(v),
            optionKey: deriveVariantOptionKey(v.options),
            inventory: inv ? { ...clone(inv), stockStatus: deriveStockStatus(inv) } : null,
          };
        });

      return {
        product: computeProductSummary(product, variants, inventory, categories),
        variants: prodVariants,
      };
    },

    async verifyPublicProduct(slug) {
      const product = products.find((p) => p.slug === slug && p.status === 'active');
      if (!product) return null;
      return { product: computeProductSummary(product, variants, inventory, categories) };
    },

    async saveProduct(input, { isNew = false } = {}) {
      const slug = String(input.slug || '')
        .trim()
        .toLowerCase();
      if (!isValidSlug(slug)) {
        throw new ApiClientError({
          message: 'Slug must contain lowercase alphanumeric segments separated by hyphens.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }

      const hasRank = Object.hasOwn(input, 'bestsellerRank') && input.bestsellerRank !== undefined;
      if (hasRank && input.bestsellerRank !== null) {
        if (!Number.isSafeInteger(input.bestsellerRank) || input.bestsellerRank < 1) {
          throw new ApiClientError({
            message: 'Bestseller rank must be a positive safe integer or null.',
            status: 400,
            code: ERROR_CODES.VALIDATION_ERROR,
            details: [{ path: ['body', 'bestsellerRank'], message: 'Enter a positive integer' }],
          });
        }
      }

      if (isNew) {
        if (products.some((p) => p.publicId === input.publicId || p.slug === slug)) {
          throw new ApiClientError({
            message: 'A preview product already uses that publicId or slug.',
            status: 409,
            code: ERROR_CODES.VALIDATION_ERROR,
          });
        }
        const record = {
          ...clone(input),
          bestsellerRank: hasRank ? input.bestsellerRank : null,
          slug,
          mediaResolution: input.images?.length ? '864×1152' : 'None',
          newestOrder: products.length + 1,
        };
        products.unshift(record);
        return { product: clone(record), isPreviewMutation: true };
      }

      const idx = products.findIndex((p) => p.publicId === input.publicId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Product not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      if (products.some((p, i) => i !== idx && p.slug === slug)) {
        throw new ApiClientError({
          message: 'Slug already belongs to another product.',
          status: 409,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const nextPatch = clone(input);
      if (!hasRank) {
        delete nextPatch.bestsellerRank;
      }
      products[idx] = { ...products[idx], ...nextPatch, slug };
      return { product: clone(products[idx]), isPreviewMutation: true };
    },

    async archiveProduct(publicId) {
      const idx = products.findIndex((p) => p.publicId === publicId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Product not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      products[idx] = { ...products[idx], status: 'archived' };
      return { product: clone(products[idx]), isPreviewMutation: true };
    },

    async listVariants(productId = '') {
      const target = productId ? variants.filter((v) => v.productId === productId) : variants;
      return target.map((v) => {
        const product = products.find((p) => p.publicId === v.productId);
        const inv = inventory.find((i) => i.variantId === v.publicId) || null;
        return {
          ...clone(v),
          productName: product?.name || v.productId,
          productStatus: product?.status || 'draft',
          optionKey: deriveVariantOptionKey(v.options),
          inventory: inv ? { ...clone(inv), stockStatus: deriveStockStatus(inv) } : null,
        };
      });
    },

    async saveVariant(input, { isNew = false } = {}) {
      const optionKey = deriveVariantOptionKey(input.options);
      const duplicate = variants.find(
        (v) =>
          v.productId === input.productId &&
          deriveVariantOptionKey(v.options) === optionKey &&
          (isNew || v.publicId !== input.publicId),
      );
      if (duplicate) {
        throw new ApiClientError({
          message: `Duplicate option combination detected for this product (${optionKey}). Backend enforces unique { productId, optionKey }.`,
          status: 409,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }

      const sku = input.sku ? String(input.sku).trim().toUpperCase() : null;
      if (sku && variants.some((v) => v.sku === sku && (isNew || v.publicId !== input.publicId))) {
        throw new ApiClientError({
          message: `SKU "${sku}" is already assigned to another variant.`,
          status: 409,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }

      if (isNew) {
        const created = { ...clone(input), sku, optionKey };
        variants.push(created);
        return { variant: clone(created), isPreviewMutation: true };
      }

      const idx = variants.findIndex((v) => v.publicId === input.publicId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Variant not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      variants[idx] = { ...variants[idx], ...clone(input), sku, optionKey };
      return { variant: clone(variants[idx]), isPreviewMutation: true };
    },

    async listInventory({ q = '', categoryId = '', availability = '' } = {}) {
      const query = String(q).trim().toLowerCase();
      const rows = variants.map((v) => {
        const product = products.find((p) => p.publicId === v.productId);
        const category = categories.find((c) => c.id === product?.categoryId);
        const inv = inventory.find((i) => i.variantId === v.publicId) || null;
        const stockStatus = deriveStockStatus(inv);
        return {
          variantId: v.publicId,
          productId: v.productId,
          productName: product?.name || v.productId,
          productStatus: product?.status || 'draft',
          categoryId: product?.categoryId || '',
          categoryName: category?.name || 'Uncategorized',
          sku: v.sku || '',
          options: clone(v.options),
          saleEnabled: v.saleEnabled,
          variantStatus: v.status,
          availableStock: inv ? inv.availableStock : null,
          reservedStock: inv ? inv.reservedStock : null,
          stockStatus,
          updatedAt: inv ? inv.updatedAt : null,
        };
      });

      return {
        items: rows.filter((row) => {
          if (categoryId && row.categoryId !== categoryId) return false;
          if (availability && row.stockStatus !== availability) return false;
          if (query) {
            const hay = `${row.sku} ${row.productName} ${row.variantId}`.toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        }),
        history: clone(inventoryHistory),
      };
    },

    async getInventoryItem(variantId) {
      const v = variants.find((item) => item.publicId === variantId);
      if (!v) {
        throw new ApiClientError({
          message: 'Variant not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      const inv = inventory.find((i) => i.variantId === variantId) || null;
      return {
        variantId: v.publicId,
        productId: v.productId,
        initialized: Boolean(inv),
        availableStock: inv ? inv.availableStock : 0,
        reservedStock: inv ? inv.reservedStock : 0,
        totalStock: inv ? inv.availableStock + inv.reservedStock : 0,
        stockStatus: deriveStockStatus(inv),
        updatedAt: inv ? inv.updatedAt : null,
        lastAdjustment: null,
      };
    },

    async adjustInventory({ variantId, delta, nextAvailableStock, reason, idempotencyKey = '' }) {
      const trimmedReason = String(reason ?? '').trim();
      if (!trimmedReason) {
        throw new ApiClientError({
          message: 'An adjustment reason is required.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const v = variants.find((item) => item.publicId === variantId);
      if (!v) {
        throw new ApiClientError({
          message: 'Variant not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }

      let row = inventory.find((i) => i.variantId === variantId);
      const prev = row ? row.availableStock : 0;
      const computedDelta = Number.isSafeInteger(delta)
        ? delta
        : Number.isSafeInteger(nextAvailableStock)
          ? nextAvailableStock - prev
          : null;

      if (!Number.isSafeInteger(computedDelta) || computedDelta === 0) {
        throw new ApiClientError({
          message: 'Enter a nonzero integer adjustment delta.',
          status: 400,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }

      if (idempotencyKey && idempotencyReceipts.has(idempotencyKey)) {
        const receipt = idempotencyReceipts.get(idempotencyKey);
        if (
          receipt.variantId !== variantId ||
          receipt.delta !== computedDelta ||
          receipt.reason !== trimmedReason
        ) {
          throw new ApiClientError({
            message: 'Idempotency-Key was already used for a different stock adjustment.',
            status: 409,
            code: 'STOCK_CONFLICT',
          });
        }
        return clone(receipt.response);
      }

      const nextAvailable = prev + computedDelta;
      if (nextAvailable < 0) {
        throw new ApiClientError({
          message: 'Available stock cannot drop below zero.',
          status: 409,
          code: 'STOCK_CONFLICT',
        });
      }

      const now = new Date().toISOString();
      if (!row) {
        row = { variantId, availableStock: nextAvailable, reservedStock: 0, updatedAt: now };
        inventory.push(row);
      } else {
        row.availableStock = nextAvailable;
        row.updatedAt = now;
      }

      inventoryHistory.unshift({
        id: `hist-${Date.now()}`,
        timestamp: 'Just now (Preview)',
        sku: v.sku || v.publicId,
        delta: `${computedDelta >= 0 ? '+' : ''}${computedDelta}`,
        reason: trimmedReason,
        previousAvailable: prev,
        nextAvailable,
      });

      const response = {
        inventory: {
          ...clone(row),
          initialized: true,
          stockStatus: deriveStockStatus(row),
        },
        isPreviewMutation: true,
      };
      if (idempotencyKey) {
        idempotencyReceipts.set(idempotencyKey, {
          variantId,
          delta: computedDelta,
          reason: trimmedReason,
          response: clone(response),
        });
      }
      return response;
    },

    async listCategories({ q = '', status = '' } = {}) {
      const query = String(q).trim().toLowerCase();
      return clone(categories)
        .filter((cat) => {
          if (status && cat.status !== status) return false;
          if (query && !`${cat.name} ${cat.slug}`.toLowerCase().includes(query)) return false;
          return true;
        })
        .sort((a, b) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0) || a.sortOrder - b.sortOrder);
    },

    async saveCategory(input, { isNew = false } = {}) {
      if (input.parentId) {
        const parent = categories.find((c) => c.id === input.parentId);
        if (!parent || parent.parentId !== null) {
          throw new ApiClientError({
            message: 'Subcategories may only belong to a root category (2-level hierarchy limit).',
            status: 400,
            code: ERROR_CODES.VALIDATION_ERROR,
          });
        }
      }
      if (isNew) {
        const created = { ...clone(input), id: `cat-${Date.now()}` };
        categories.push(created);
        return { category: clone(created), isPreviewMutation: true };
      }
      const idx = categories.findIndex((c) => c.id === input.id);
      if (idx === -1)
        throw new ApiClientError({
          message: 'Category not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      categories[idx] = { ...categories[idx], ...clone(input), parentId: categories[idx].parentId };
      return { category: clone(categories[idx]), isPreviewMutation: true };
    },

    async archiveCategory(id) {
      const idx = categories.findIndex((c) => c.id === id);
      if (idx === -1)
        throw new ApiClientError({
          message: 'Category not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      categories[idx] = { ...categories[idx], status: 'archived' };
      return { category: clone(categories[idx]), isPreviewMutation: true };
    },

    async getPublishedCollectionCounts() {
      const bySlug = new Map();
      for (const col of collections) {
        const count = products.filter(
          (p) => p.status === 'active' && p.collectionIds.includes(col.id),
        ).length;
        bySlug.set(col.slug, count);
      }
      return { bySlug, totalPublishedProducts: products.filter((p) => p.status === 'active').length };
    },

    async listCollections({ q = '', status = '' } = {}) {
      const query = String(q).trim().toLowerCase();
      return clone(collections)
        .filter((col) => {
          if (status && col.status !== status) return false;
          if (query && !`${col.name} ${col.slug}`.toLowerCase().includes(query)) return false;
          return true;
        })
        .map((col) => ({
          ...col,
          memberCount: products.filter((p) => p.collectionIds.includes(col.id)).length,
        }));
    },

    async getCollection(slugOrId) {
      const col = collections.find((c) => c.slug === slugOrId || c.id === slugOrId);
      if (!col) {
        throw new ApiClientError({
          message: 'Collection not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      return {
        ...clone(col),
        memberCount: products.filter((p) => p.collectionIds.includes(col.id)).length,
      };
    },

    async listCollectionProducts(slugOrId) {
      const col = collections.find((c) => c.slug === slugOrId || c.id === slugOrId);
      if (!col) {
        throw new ApiClientError({
          message: 'Collection not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      const items = products
        .filter((p) => p.collectionIds.includes(col.id))
        .map((p) => computeProductSummary(p, variants, inventory, categories));
      return {
        items,
        meta: { page: 1, pageSize: 48, totalItems: items.length, totalPages: 1, hasNextPage: false },
        scope: 'all',
      };
    },

    async updateProductCollectionMembership(productId, slugOrId, { action }) {
      const col = collections.find((c) => c.slug === slugOrId || c.id === slugOrId);
      const targetId = col?.id || slugOrId;
      const idx = products.findIndex((p) => p.publicId === productId);
      if (idx === -1) {
        throw new ApiClientError({
          message: 'Product not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      }
      const current = Array.isArray(products[idx].collectionIds) ? products[idx].collectionIds : [];
      products[idx].collectionIds =
        action === 'remove'
          ? current.filter((id) => id !== targetId && id !== slugOrId)
          : [...new Set([...current, targetId])];
      return {
        product: computeProductSummary(products[idx], variants, inventory, categories),
        isPreviewMutation: true,
      };
    },

    async saveCollection(input, { isNew = false } = {}) {
      const slug = String(input.slug || '').trim();
      if (isNew) {
        if (collections.some((c) => c.slug === slug)) {
          throw new ApiClientError({
            message: 'A collection with this URL slug already exists.',
            status: 409,
            code: ERROR_CODES.VALIDATION_ERROR,
          });
        }
        const created = { ...clone(input), id: `col-${Date.now()}`, sortOrder: input.sortOrder ?? 0 };
        collections.push(created);
        return { collection: clone(created), isPreviewMutation: true };
      }
      const idx = collections.findIndex((c) => c.id === input.id || c.slug === input.slug);
      if (idx === -1)
        throw new ApiClientError({
          message: 'Collection not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      if (collections[idx].status === 'archived') {
        throw new ApiClientError({
          message: 'Archived collections are read-only.',
          status: 409,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      if (collections.some((c, i) => i !== idx && c.slug === slug)) {
        throw new ApiClientError({
          message: 'Another collection already uses that URL slug.',
          status: 409,
          code: ERROR_CODES.VALIDATION_ERROR,
        });
      }
      collections[idx] = { ...collections[idx], ...clone(input) };
      return { collection: clone(collections[idx]), isPreviewMutation: true };
    },

    async archiveCollection(idOrSlug) {
      const idx = collections.findIndex((c) => c.id === idOrSlug || c.slug === idOrSlug);
      if (idx === -1)
        throw new ApiClientError({
          message: 'Collection not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      const col = collections[idx];
      const hasDependent = products.some(
        (p) => p.status !== 'archived' && (p.collectionIds || []).includes(col.id),
      );
      if (hasDependent) {
        throw new ApiClientError({
          message: 'Archive or remove dependent products before archiving this collection.',
          status: 409,
          code: 'CATALOGUE_CONFLICT',
        });
      }
      collections[idx] = { ...collections[idx], status: 'archived' };
      return { collection: clone(collections[idx]), isPreviewMutation: true };
    },

    async listMedia({ q = '', role = '', provenance = '' } = {}) {
      const query = String(q).trim().toLowerCase();
      return clone(media).filter((m) => {
        if (role && m.role !== role) return false;
        if (provenance && m.provenance !== provenance) return false;
        if (query && !`${m.productName} ${m.filename} ${m.alt}`.toLowerCase().includes(query))
          return false;
        return true;
      });
    },

    async setPrimaryMedia(mediaOrId) {
      const targetId = typeof mediaOrId === 'string' ? mediaOrId : mediaOrId?.id;
      const target = media.find((m) => m.id === targetId);
      if (!target)
        throw new ApiClientError({
          message: 'Media entry not found.',
          status: 404,
          code: ERROR_CODES.NOT_FOUND,
        });
      for (const m of media) {
        if (m.productId === target.productId) {
          m.isPrimaryForProduct = m.id === targetId;
        }
      }
      return { media: clone(target), isPreviewMutation: true };
    },
  };
}
