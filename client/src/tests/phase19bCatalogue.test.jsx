import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useLiveOverlaySearch } from '../components/navigation/SearchOverlay/useOverlaySearch.js';
import { useLiveListing } from '../hooks/useCatalogueDiscovery.js';
import { useLiveProductDetail, useLiveProductLookup } from '../hooks/useCatalogueProducts.js';
import { resolveBag } from '../services/bag';
import { EMPTY_FILTERS } from '../services/catalogue/catalogueFilters.js';
import {
  describeListingError,
  describeProductError,
  resolveListingEmptyState,
} from '../services/catalogue/catalogueMessages.js';
import { HTTP_ERROR_CODES, HttpError } from '../services/http';
import {
  isLiveFilterValue,
  mapFacetGroups,
  mapProductCard,
  mapProductDetail,
  normalizeQuery,
  toListingParams,
} from '../services/catalogue/live/mapCatalogue.js';
import {
  PRODUCT_REFS_KEY,
  rememberProductRefs,
  resetProductRefsForTests,
  slugForProduct,
} from '../services/catalogue/productRefs.js';
import { createRequestCache } from '../services/catalogue/requestCache.js';
import { liveCatalogue } from '../services/catalogue/source.js';
import { availabilityText } from '../components/product/productCopy.js';
import { getPurchaseState, initialSelection } from '../services/product';

/**
 * Phase 19B catalogue integration — MOCKED API (unit tests, no backend). Response bodies follow
 * the Phase 16 public DTOs. Real backend coverage lives in `client/e2e-live/catalogue.live.spec.js`.
 */

const card = (overrides = {}) => ({
  id: 'synthetic-band',
  slug: 'synthetic-band',
  name: 'Synthetic Band',
  featured: true,
  category: { slug: 'rings', name: 'Rings' },
  subcategory: { slug: 'bands', name: 'Bands' },
  collections: [{ slug: 'edit', name: 'The Edit' }],
  image: {
    url: 'https://media.example.test/band.webp',
    alt: 'Band on stone',
    role: 'primary',
  },
  priceFromPaise: 250000,
  priceToPaise: 310000,
  currency: 'INR',
  availability: 'in-stock',
  variantCount: 3,
  ...overrides,
});

const variant = (id, options, pricePaise, availability = 'in-stock', images = []) => ({
  id,
  productId: 'synthetic-band',
  sku: id.toUpperCase(),
  options,
  pricePaise,
  currency: 'INR',
  availability,
  images,
});

const detailDto = (overrides = {}) => ({
  ...card(),
  description: 'A synthetic test band.',
  tags: ['test'],
  images: [
    {
      url: 'https://media.example.test/band.webp',
      alt: 'Band on stone',
      role: 'primary',
    },
    {
      url: 'https://media.example.test/band-worn.webp',
      alt: 'Band worn',
      role: 'worn',
    },
  ],
  finish: 'polished',
  baseMaterial: null,
  plating: null,
  decorativeStones: [],
  status: 'active',
  variants: [
    variant('band-gold-6', { finish: 'gold', size: '6', other: [] }, 250000),
    variant('band-gold-7', { finish: 'gold', size: '7', other: [] }, 250000, 'out-of-stock'),
    variant('band-silver-6', { finish: 'silver', size: '6', other: [] }, 310000, 'in-stock', [
      {
        url: 'https://media.example.test/band-silver.webp',
        alt: 'Silver band',
        role: 'primary',
      },
    ]),
  ],
  ...overrides,
});

function envelope(data, meta) {
  return {
    success: true,
    data,
    ...(meta ? { meta } : {}),
    requestId: 'req-test',
  };
}

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Catalogue fetch stub: `handler(url)` returns `[status, payload]` (or a promise of it). */
function stubCatalogue(handler) {
  const calls = [];
  const fetchMock = vi.fn(async (input, init = {}) => {
    const url = new URL(String(input), 'http://localhost');
    calls.push(url);
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const result = await handler(url, init);
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (result instanceof Error) throw result;
    return json(...result);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

function listingPayload(items, { page = 1, pageSize = 12, totalItems = items.length } = {}) {
  const totalPages = Math.ceil(totalItems / pageSize);
  return envelope(
    {
      items,
      facets: {
        category: [{ value: 'rings', label: 'Rings', count: totalItems }],
        finish: [
          { value: 'gold', label: 'gold', count: 2 },
          { value: 'silver', label: 'silver', count: 1 },
        ],
        availability: [
          { value: 'in-stock', label: 'in-stock', count: 2 },
          { value: 'out-of-stock', label: 'out-of-stock', count: 1 },
        ],
      },
    },
    { page, pageSize, totalItems, totalPages, hasNextPage: page < totalPages },
  );
}

const cards = (from, count) =>
  Array.from({ length: count }, (_, index) =>
    card({
      id: `p-${from + index}`,
      slug: `p-${from + index}`,
      name: `Piece ${from + index}`,
    }),
  );

const wrapper = ({ children }) => <MemoryRouter>{children}</MemoryRouter>;

beforeEach(() => {
  liveCatalogue.cache.clear();
  window.localStorage.clear();
  resetProductRefsForTests();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Phase 16 DTO mapping', () => {
  it('maps a listing card without inventing material, labels or compare-at prices', () => {
    const product = mapProductCard(card());
    expect(product).toMatchObject({
      id: 'synthetic-band',
      slug: 'synthetic-band',
      href: '/products/synthetic-band',
      category: 'Rings',
      categorySlug: 'rings',
      subcategory: 'Bands',
      collections: ['edit'],
      collectionNames: ['The Edit'],
      price: 250000,
      priceTo: 310000,
      compareAtPrice: null,
      material: null,
      label: null,
      available: true,
      variantNote: '3 options',
    });
    expect(product.images).toEqual([
      {
        src: 'https://media.example.test/band.webp',
        alt: 'Band on stone',
        role: 'primary',
      },
    ]);
    expect(mapProductCard(card({ image: null })).images).toEqual([]);
    expect(mapProductCard(card({ availability: 'out-of-stock' })).available).toBe(false);
  });

  it('rejects records without identity or a valid integer paise price', () => {
    expect(mapProductCard(card({ id: '' }))).toBeNull();
    expect(mapProductCard(card({ priceFromPaise: 12.5 }))).toBeNull();
    expect(mapProductCard(card({ priceFromPaise: -1 }))).toBeNull();
    expect(mapProductCard(null)).toBeNull();
  });

  it('builds options only from real variant combinations, with server availability', () => {
    const detail = mapProductDetail(detailDto());
    expect(detail.options.map((option) => [option.id, option.values.map((v) => v.value)])).toEqual([
      ['finish', ['gold', 'silver']],
      ['size', ['6', '7']],
    ]);
    expect(detail.variants).toHaveLength(3);
    // silver/7 is not a combination the API returned: it cannot be bought.
    const missing = getPurchaseState(detail, { finish: 'silver', size: '7' });
    expect(missing.status).toBe('unavailable');
    expect(missing.variant).toBeNull();
    expect(getPurchaseState(detail, { finish: 'gold', size: '7' }).status).toBe('unavailable');
    expect(getPurchaseState(detail, { finish: 'gold', size: '6' }).status).toBe('available');
    const demonstration = mapProductDetail(
      detailDto({
        fulfilment: 'demonstration',
        variants: detailDto().variants.map((entry) =>
          entry.availability === 'in-stock' ? { ...entry, fulfilment: 'demonstration' } : entry,
        ),
      }),
    );
    const demonstrationState = getPurchaseState(demonstration, { finish: 'gold', size: '6' });
    expect(demonstrationState).toMatchObject({ status: 'available', demonstration: true });
    expect(availabilityText(demonstrationState, '')).toBe(
      'Available to add to your bag. Purchases are not yet available.',
    );
    expect(getPurchaseState(demonstration, { finish: 'gold', size: '7' }).status).toBe(
      'unavailable',
    );
    // Sizes are never preselected; a single-valued axis would be.
    expect(initialSelection(detail, null)).toEqual({});
    expect(initialSelection(detail, 'band-silver-6')).toEqual({
      finish: 'silver',
      size: '6',
    });
    expect(detail.product).toMatchObject({
      price: 250000,
      priceTo: 310000,
      available: true,
    });
  });

  it('keeps variant photographs in one de-duplicated gallery', () => {
    const detail = mapProductDetail(detailDto());
    expect(detail.gallery.map((image) => image.src)).toEqual([
      'https://media.example.test/band.webp',
      'https://media.example.test/band-worn.webp',
      'https://media.example.test/band-silver.webp',
    ]);
    expect(detail.variants.find((v) => v.id === 'band-silver-6').imageRefs).toEqual([2]);
  });

  it('shows material facts only when the API returns verified specifications', () => {
    expect(mapProductDetail(detailDto()).materials).toMatchObject({
      verified: false,
      baseMaterial: null,
      plating: null,
      decorativeStones: null,
      listedAs: null,
    });
    const verified = mapProductDetail(
      detailDto({
        baseMaterial: 'brass',
        plating: 'gold tone',
        decorativeStones: [{ label: 'glass' }],
      }),
    ).materials;
    expect(verified).toMatchObject({
      verified: true,
      baseMaterial: 'brass',
      plating: 'gold tone',
      decorativeStones: 'glass',
    });
  });

  it('maps length and additional option axes, and drops foreign or unpriced variants', () => {
    const detail = mapProductDetail(
      detailDto({
        variants: [
          variant(
            'chain-40',
            { lengthMm: 400, other: [{ name: 'clasp', value: 'Lobster' }] },
            1000,
          ),
          variant(
            'chain-45',
            { lengthMm: 450, other: [{ name: 'clasp', value: 'Lobster' }] },
            1200,
          ),
          {
            ...variant('foreign', { lengthMm: 500, other: [] }, 1300),
            productId: 'other',
          },
          variant('unpriced', { lengthMm: 550, other: [] }, null),
        ],
      }),
    );
    expect(detail.variants.map((v) => v.id)).toEqual(['chain-40', 'chain-45']);
    expect(detail.options.map((option) => option.label)).toEqual(['Length', 'Clasp']);
    expect(detail.options[0].values.map((v) => v.label)).toEqual(['40 cm', '45 cm']);
    expect(mapProductDetail(detailDto({ variants: [] }))).toBeNull();
  });

  it('maps listing requests onto the API query (scopes, OR groups, paise prices)', () => {
    const params = toListingParams({
      scope: { category: 'rings', subcategory: 'bands' },
      filters: {
        ...EMPTY_FILTERS,
        metals: ['gold', 'silver'],
        availability: ['available'],
        minPrice: 1000,
        maxPrice: 5000,
      },
      sort: 'price-asc',
      defaultSort: 'featured',
      page: 2,
      pageSize: 12,
    });
    expect(Object.fromEntries(params)).toEqual({
      categoryScope: 'rings',
      subcategoryScope: 'bands',
      finish: 'gold,silver',
      availability: 'in-stock',
      minPricePaise: '100000',
      maxPricePaise: '500000',
      sort: 'price-asc',
      page: '2',
      pageSize: '12',
    });
    const curated = Object.fromEntries(
      toListingParams({
        scope: { bestsellerOnly: true },
        page: 1,
        pageSize: 2,
      }),
    );
    expect(curated.view).toBe('bestsellers');
    const occasion = Object.fromEntries(toListingParams({ scope: { occasion: 'bridal' } }));
    expect(occasion.occasion).toBe('bridal');
  });

  it('leaves search in API relevance order unless another sort is chosen', () => {
    const relevance = toListingParams({
      query: ' gold  band ',
      sort: 'featured',
      defaultSort: 'featured',
    });
    expect(relevance.get('q')).toBe('gold band');
    expect(relevance.has('sort')).toBe(false);
    const sorted = toListingParams({
      query: 'band',
      sort: 'newest',
      defaultSort: 'featured',
    });
    expect(sorted.get('sort')).toBe('newest');
    expect(normalizeQuery('a b c d e f g h i j')).toBe('a b c d e f g h');
    expect(normalizeQuery('x'.repeat(140))).toHaveLength(100);
  });

  it('maps facets: exact counts, honest labels, locked groups hidden, selections kept', () => {
    const facets = listingPayload([]).data.facets;
    const groups = mapFacetGroups(
      facets,
      { ...EMPTY_FILTERS, gemstones: ['opal'] },
      {
        category: 'rings',
      },
    );
    expect(groups.map((group) => group.id)).toEqual(['metals', 'gemstones', 'availability']);
    const finish = groups.find((group) => group.id === 'metals');
    expect(finish.label).toBe('Finish');
    expect(finish.options).toEqual([
      { value: 'gold', label: 'Gold', count: 2, selected: false },
      { value: 'silver', label: 'Silver', count: 1, selected: false },
    ]);
    expect(groups.find((group) => group.id === 'gemstones').options).toEqual([
      { value: 'opal', label: 'Opal', count: 0, selected: true },
    ]);
    expect(groups.find((group) => group.id === 'availability').options[0]).toMatchObject({
      value: 'available',
      label: 'Ready to Order',
      count: 2,
    });
  });

  it('validates URL filter values by pattern in live mode', () => {
    expect(isLiveFilterValue('metals', 'rose-gold')).toBe(true);
    expect(isLiveFilterValue('metals', '<script>')).toBe(false);
    expect(isLiveFilterValue('metals', 'a--b')).toBe(false);
    expect(isLiveFilterValue('availability', 'available')).toBe(true);
    expect(isLiveFilterValue('availability', 'in-stock')).toBe(false);
  });
});

describe('bounded request cache', () => {
  it('shares one request between callers and caches the result', async () => {
    const cache = createRequestCache();
    const loader = vi.fn(async () => 'value');
    const a = cache.load('k', loader);
    const b = cache.load('k', loader);
    await expect(a.promise).resolves.toBe('value');
    await expect(b.promise).resolves.toBe('value');
    expect(loader).toHaveBeenCalledTimes(1);
    expect(cache.get('k')).toBe('value');
  });

  it('aborts a request only when every caller has released it', async () => {
    const cache = createRequestCache();
    let signal;
    const loader = vi.fn((s) => {
      signal = s;
      return new Promise(() => {});
    });
    const a = cache.load('k', loader);
    const b = cache.load('k', loader);
    await Promise.resolve();
    a.release();
    expect(signal.aborted).toBe(false);
    b.release();
    expect(signal.aborted).toBe(true);
    expect(cache.pending).toBe(0);
  });

  it('never caches failures, evicts least recently used entries and expires old ones', async () => {
    let now = 0;
    const cache = createRequestCache({ max: 2, ttlMs: 100, now: () => now });
    const failing = cache.load('x', async () => {
      throw new Error('down');
    });
    await expect(failing.promise).rejects.toThrow('down');
    expect(cache.get('x')).toBeUndefined();
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a');
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    now = 500;
    expect(cache.get('a')).toBeUndefined();
  });
});

describe('product references (MOCKED storage)', () => {
  it('remembers id → slug pairs across reloads, ignoring invalid ones', async () => {
    rememberProductRefs([
      { id: 'p--1', slug: 'piece-one' },
      { id: 'bad id', slug: 'x' },
    ]);
    await Promise.resolve();
    resetProductRefsForTests();
    expect(slugForProduct('p--1')).toBe('piece-one');
    expect(slugForProduct('bad id')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(PRODUCT_REFS_KEY))).toEqual({
      version: 1,
      refs: [['p--1', 'piece-one']],
    });
  });
});

describe('live listing (MOCKED API)', () => {
  const context = {
    baseFilter: { category: 'rings' },
    defaultSort: 'featured',
  };
  const stateFor = (filters = EMPTY_FILTERS, page = 1) => ({
    query: '',
    filters,
    sort: 'featured',
    page,
  });

  it('loads the first page server-side with exact totals and facets', async () => {
    const { calls } = stubCatalogue(() => [200, listingPayload(cards(1, 12), { totalItems: 30 })]);
    const { result } = renderHook(() => useLiveListing(context, stateFor()), {
      wrapper,
    });
    expect(result.current.result.status).toBe('loading');
    await waitFor(() => expect(result.current.result.status).toBe('success'));
    expect(calls[0].pathname).toBe('/api/v1/products');
    expect(Object.fromEntries(calls[0].searchParams)).toMatchObject({
      categoryScope: 'rings',
      page: '1',
      pageSize: '12',
    });
    expect(result.current.result).toMatchObject({
      totalCount: 30,
      visibleCount: 12,
      hasMore: true,
    });
    expect(result.current.result.facetGroups.map((group) => group.id)).toContain('metals');
  });

  it('restores a deep-linked page in one request and appends Load More pages once', async () => {
    const { calls } = stubCatalogue((url) => {
      const page = Number(url.searchParams.get('page'));
      const size = Number(url.searchParams.get('pageSize'));
      // Page 4 repeats one product from page 3 to prove de-duplication.
      const items =
        page === 4
          ? [card({ id: 'p-24', slug: 'p-24' }), ...cards(37, 11)]
          : cards((page - 1) * size + 1, size);
      return [200, listingPayload(items, { page, pageSize: size, totalItems: 60 })];
    });
    const commitPage = vi.fn();
    const { result } = renderHook(() => useLiveListing(context, stateFor(EMPTY_FILTERS, 3)), {
      wrapper,
    });
    await waitFor(() => expect(result.current.result.status).toBe('success'));
    expect(calls[0].searchParams.get('pageSize')).toBe('36');
    expect(result.current.result.visibleCount).toBe(36);

    act(() => {
      result.current.loadNextPage(commitPage);
      result.current.loadNextPage(commitPage); // ignored while the first is in flight
    });
    await waitFor(() => expect(commitPage).toHaveBeenCalledWith(4));
    expect(calls).toHaveLength(2);
    expect(calls[1].searchParams.get('page')).toBe('4');
    expect(calls[1].searchParams.get('pageSize')).toBe('12');
    const ids = result.current.result.items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(result.current.result.visibleCount).toBe(47);
  });

  it('advances past a page that overlaps previously displayed products', async () => {
    const { calls } = stubCatalogue((url) => {
      const page = Number(url.searchParams.get('page'));
      const items = page < 3 ? cards(1, 12) : cards(13, 12);
      return [200, listingPayload(items, { page, totalItems: 36 })];
    });
    const commitPage = vi.fn();
    const { result } = renderHook(() => useLiveListing(context, stateFor()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.result.status).toBe('success'));
    act(() => result.current.loadNextPage(commitPage));
    await waitFor(() => expect(commitPage).toHaveBeenCalledWith(2));
    expect(result.current.result.visibleCount).toBe(12);
    act(() => result.current.loadNextPage(commitPage));
    await waitFor(() => expect(commitPage).toHaveBeenCalledWith(3));
    expect(calls.map((url) => url.searchParams.get('page'))).toEqual(['1', '2', '3']);
    expect(result.current.result.visibleCount).toBe(24);
  });

  it('drops a slow Load More response that belongs to a previous filter', async () => {
    let release;
    stubCatalogue((url) => {
      const page = Number(url.searchParams.get('page'));
      if (page === 2) {
        return new Promise((resolve) => {
          release = () =>
            resolve([200, listingPayload(cards(100, 12), { page: 2, totalItems: 24 })]);
        });
      }
      const filtered = url.searchParams.has('finish');
      return [
        200,
        listingPayload(filtered ? cards(500, 2) : cards(1, 12), {
          totalItems: filtered ? 2 : 24,
        }),
      ];
    });
    const commitPage = vi.fn();
    const { result, rerender } = renderHook(({ state }) => useLiveListing(context, state), {
      wrapper,
      initialProps: { state: stateFor() },
    });
    await waitFor(() => expect(result.current.result.status).toBe('success'));
    act(() => result.current.loadNextPage(commitPage));
    rerender({ state: stateFor({ ...EMPTY_FILTERS, metals: ['gold'] }) });
    await waitFor(() => expect(result.current.result.totalCount).toBe(2));
    // The obsolete request is aborted (usually before it is even sent); if it does answer, the
    // answer is ignored.
    await act(async () => release?.());
    expect(commitPage).not.toHaveBeenCalled();
    expect(result.current.result.items.map((item) => item.id)).toEqual(['p-500', 'p-501']);
  });

  it('shows an error with retry when the catalogue is unavailable, then recovers', async () => {
    let down = true;
    stubCatalogue(() =>
      down
        ? [
            503,
            {
              success: false,
              error: { code: 'SERVICE_UNAVAILABLE', message: 'down' },
            },
          ]
        : [200, listingPayload(cards(1, 2))],
    );
    const { result } = renderHook(() => useLiveListing(context, stateFor()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.result.status).toBe('error'));
    expect(result.current.result.items).toEqual([]);
    down = false;
    act(() => result.current.result.retry());
    await waitFor(() => expect(result.current.result.status).toBe('success'));
    expect(result.current.result.totalCount).toBe(2);
  });

  it('reports an honest empty catalogue (no fallback pieces)', async () => {
    stubCatalogue(() => [200, listingPayload([], { totalItems: 0 })]);
    const { result } = renderHook(() => useLiveListing(context, stateFor()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.result.status).toBe('success'));
    expect(result.current.result).toMatchObject({
      items: [],
      totalCount: 0,
      hasMore: false,
    });
  });

  it('distinguishes API unavailable, DB unavailable, missing collection, empty collection, filtered-empty, and populated responses', async () => {
    const collectionContext = {
      mode: 'collection',
      baseFilter: { collection: 'modern-heirlooms' },
      defaultSort: 'featured',
      unknownContext: false,
    };

    // 1. API unavailable (transport error)
    stubCatalogue(() => new TypeError('offline'));
    const apiFail = renderHook(() => useLiveListing(collectionContext, stateFor()), { wrapper });
    await waitFor(() => expect(apiFail.result.current.result.status).toBe('error'));
    expect(describeListingError(apiFail.result.current.result.error)).toMatchObject({
      kind: 'api_unavailable',
      title: 'Unable to load pieces.',
    });
    expect(describeProductError(apiFail.result.current.result.error)).toMatchObject({
      kind: 'api_unavailable',
      eyebrow: 'API unavailable',
    });

    // 2. Database unavailable (503 SERVICE_UNAVAILABLE)
    liveCatalogue.cache.clear();
    stubCatalogue(() => [
      503,
      {
        success: false,
        error: { code: 'SERVICE_UNAVAILABLE', message: 'db down' },
      },
    ]);
    const dbFail = renderHook(() => useLiveListing(collectionContext, stateFor()), { wrapper });
    await waitFor(() => expect(dbFail.result.current.result.status).toBe('error'));
    expect(describeListingError(dbFail.result.current.result.error)).toMatchObject({
      kind: 'database_unavailable',
      title: 'Unable to load pieces.',
    });
    expect(describeProductError(dbFail.result.current.result.error)).toMatchObject({
      kind: 'database_unavailable',
      eyebrow: 'Database unavailable',
    });

    // 3. Collection not found (empty /products + 404 on /collections/:slug)
    liveCatalogue.cache.clear();
    stubCatalogue((url) =>
      url.pathname.endsWith('/collections/modern-heirlooms')
        ? [
            404,
            {
              success: false,
              error: { code: 'NOT_FOUND', message: 'missing' },
            },
          ]
        : [200, listingPayload([], { totalItems: 0 })],
    );
    const missing = renderHook(() => useLiveListing(collectionContext, stateFor()), { wrapper });
    await waitFor(() => expect(missing.result.current.result.status).toBe('success'));
    expect(missing.result.current.result.collectionStatus).toBe('not_found');
    expect(
      resolveListingEmptyState({
        context: collectionContext,
        query: '',
        activeFilterCount: 0,
        collectionStatus: missing.result.current.result.collectionStatus,
      }),
    ).toMatchObject({ title: 'Collection not found.' });

    // 4. Empty collection (empty /products + 200 on /collections/:slug)
    liveCatalogue.cache.clear();
    stubCatalogue((url) =>
      url.pathname.endsWith('/collections/modern-heirlooms')
        ? [
            200,
            envelope({
              collection: {
                slug: 'modern-heirlooms',
                name: 'Modern Heirlooms',
              },
            }),
          ]
        : [200, listingPayload([], { totalItems: 0 })],
    );
    const emptyCollection = renderHook(() => useLiveListing(collectionContext, stateFor()), {
      wrapper,
    });
    await waitFor(() => expect(emptyCollection.result.current.result.status).toBe('success'));
    expect(emptyCollection.result.current.result.collectionStatus).toBe('found');
    expect(
      resolveListingEmptyState({
        context: collectionContext,
        query: '',
        activeFilterCount: 0,
        collectionStatus: emptyCollection.result.current.result.collectionStatus,
      }),
    ).toMatchObject({ title: 'This collection is currently empty.' });

    // 5. No matching filter results (skips extra /collections lookup)
    liveCatalogue.cache.clear();
    const filteredCalls = stubCatalogue(() => [200, listingPayload([], { totalItems: 0 })]);
    const filteredEmpty = renderHook(
      () => useLiveListing(collectionContext, stateFor({ ...EMPTY_FILTERS, metals: ['gold'] })),
      { wrapper },
    );
    await waitFor(() => expect(filteredEmpty.result.current.result.status).toBe('success'));
    expect(filteredCalls.calls.some((url) => url.pathname.includes('/collections/'))).toBe(false);
    expect(
      resolveListingEmptyState({
        context: collectionContext,
        query: '',
        activeFilterCount: filteredEmpty.result.current.result.activeFilterCount,
        collectionStatus: filteredEmpty.result.current.result.collectionStatus,
      }),
    ).toMatchObject({ title: 'No pieces found.' });

    // 6. Successful catalogue response (skips extra /collections lookup)
    liveCatalogue.cache.clear();
    const okCalls = stubCatalogue(() => [200, listingPayload(cards(1, 2), { totalItems: 2 })]);
    const ok = renderHook(() => useLiveListing(collectionContext, stateFor()), {
      wrapper,
    });
    await waitFor(() => expect(ok.result.current.result.status).toBe('success'));
    expect(ok.result.current.result.totalCount).toBe(2);
    expect(okCalls.calls.some((url) => url.pathname.includes('/collections/'))).toBe(false);
    expect(
      describeListingError(
        new HttpError({
          code: HTTP_ERROR_CODES.INVALID_RESPONSE,
          message: 'invalid json',
          status: 502,
        }),
      ).kind,
    ).toBe('api_unavailable');
  });
});

describe('live product detail (MOCKED API)', () => {
  it('loads by slug, treats 404 as not found and keeps errors retryable', async () => {
    const { calls } = stubCatalogue((url) => {
      if (url.pathname.endsWith('/synthetic-band')) {
        return [200, envelope({ product: detailDto() })];
      }
      if (url.pathname.endsWith('/gone')) {
        return [404, { success: false, error: { code: 'NOT_FOUND', message: 'nope' } }];
      }
      return [
        503,
        {
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: 'down' },
        },
      ];
    });
    const found = renderHook(() => useLiveProductDetail('synthetic-band'));
    await waitFor(() => expect(found.result.current.status).toBe('success'));
    expect(found.result.current.data.product.name).toBe('Synthetic Band');

    const gone = renderHook(() => useLiveProductDetail('gone'));
    await waitFor(() => expect(gone.result.current.status).toBe('success'));
    expect(gone.result.current.data).toBeNull();

    const failing = renderHook(() => useLiveProductDetail('flaky'));
    await waitFor(() => expect(failing.result.current.status).toBe('error'));

    const invalid = renderHook(() => useLiveProductDetail('Not A Slug'));
    expect(invalid.result.current).toMatchObject({
      status: 'success',
      data: null,
    });
    expect(calls.some((url) => url.pathname.includes('Not'))).toBe(false);

    // A second consumer of a loaded product (Quick View → product page) makes no request.
    const before = calls.length;
    const again = renderHook(() => useLiveProductDetail('synthetic-band'));
    expect(again.result.current.status).toBe('success');
    expect(calls).toHaveLength(before);
  });
});

describe('bag and wishlist resolution against the live catalogue (MOCKED API)', () => {
  const line = (productId, variantId, quantity = 1) => ({
    productId,
    variantId,
    options: {},
    quantity,
    addedAt: 0,
  });

  it('uses catalogue prices, separates confirmed removal from network failure', async () => {
    rememberProductRefs([
      { id: 'synthetic-band', slug: 'synthetic-band' },
      { id: 'gone-piece', slug: 'gone-piece' },
      { id: 'flaky-piece', slug: 'flaky-piece' },
    ]);
    stubCatalogue((url) => {
      if (url.pathname.endsWith('/synthetic-band'))
        return [200, envelope({ product: detailDto() })];
      if (url.pathname.endsWith('/gone-piece')) {
        return [404, { success: false, error: { code: 'NOT_FOUND', message: 'nope' } }];
      }
      return new TypeError('offline');
    });
    const lines = [
      line('synthetic-band', 'band-silver-6', 2),
      line('gone-piece', 'gone-variant'),
      line('flaky-piece', 'flaky-variant'),
      line('never-seen', 'unknown-variant'),
    ];
    const { result } = renderHook(() => useLiveProductLookup(lines.map((l) => l.productId)));
    expect(resolveBag(lines, result.current.lookup).items[0].status).toBe('pending');
    await waitFor(() => expect(result.current.pending).toBe(false));

    const bag = resolveBag(lines, result.current.lookup);
    expect(bag.items.map((item) => item.status)).toEqual([
      'available',
      'removed',
      'unverified',
      'unverified',
    ]);
    expect(bag.items[0]).toMatchObject({
      unitPrice: 310000,
      lineTotal: 620000,
    });
    expect(bag.subtotal).toBe(620000);
    expect(bag.checkoutReady).toBe(false);
    expect(bag.blockedCount).toBe(1);
    expect(bag.unverifiedCount).toBe(2);
    // Resolution never edits the stored lines.
    expect(bag.items.map((item) => item.line)).toEqual(lines);
    expect(result.current.failed).toBe(true);
  });

  it('retries pieces that could not be checked', async () => {
    rememberProductRefs([{ id: 'synthetic-band', slug: 'synthetic-band' }]);
    let online = false;
    stubCatalogue(() =>
      online ? [200, envelope({ product: detailDto() })] : new TypeError('offline'),
    );
    const { result } = renderHook(() => useLiveProductLookup(['synthetic-band']));
    await waitFor(() => expect(result.current.failed).toBe(true));
    online = true;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.lookup('synthetic-band').status).toBe('success'));
  });
});

describe('live overlay search (MOCKED API)', () => {
  it('debounces typing into one cancellable /search request with exact totals', async () => {
    const { calls } = stubCatalogue((url) =>
      url.pathname.endsWith('/search')
        ? [200, listingPayload(cards(1, 6), { pageSize: 6, totalItems: 9 })]
        : [200, listingPayload(cards(50, 4), { pageSize: 4 })],
    );
    const { result, rerender } = renderHook(({ query }) => useLiveOverlaySearch(query, true), {
      initialProps: { query: '' },
    });
    for (const query of ['r', 'ri', 'rin', 'ring']) rerender({ query });
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('success'));
    const searches = calls.filter((url) => url.pathname.endsWith('/search'));
    expect(searches).toHaveLength(1);
    expect(searches[0].searchParams.get('q')).toBe('ring');
    expect(searches[0].searchParams.has('sort')).toBe(false);
    expect(result.current.results.totalProducts).toBe(9);
    expect(result.current.results.products).toHaveLength(6);
  });
});
