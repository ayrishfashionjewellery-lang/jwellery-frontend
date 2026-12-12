import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import {
  applyBaseContext,
  buildFacetGroups,
  EMPTY_FILTERS,
  listActiveFilterTokens,
} from '../services/catalogue/catalogueFilters.js';
import {
  countMatchingProducts,
  listAllCatalogueProducts,
  queryCatalogue,
} from '../services/catalogue/catalogueService.js';
import { PAGE_SIZE } from '../services/catalogue/filterMeta.js';
import {
  isLiveFilterValue,
  mapFacetGroups,
  toListingParams,
} from '../services/catalogue/live/mapCatalogue.js';
import { isLiveCatalogue, liveCatalogue } from '../services/catalogue/source.js';
import {
  isAllowlistedFilterValue,
  parseCatalogueSearchParams,
  serializeCatalogueSearchParams,
} from '../services/catalogue/urlState.js';

import { useCatalogueRequest } from './useCatalogueRequest.js';

/** Restored deep links load at most this many pages in one request (API maximum is 48). */
const MAX_RESTORED_PAGES = 4;

function lockedFor(context) {
  return {
    category: context.lockedCategory,
    subcategory: context.lockedSubcategory,
  };
}

function baseRequestFor(context, state) {
  return {
    scope: context.baseFilter,
    query: state.query,
    filters: state.filters,
    sort: state.sort,
    defaultSort: context.defaultSort,
  };
}

/* ---------------------------------------------------------------- illustrative catalogue */

/** Development/test catalogue: synchronous, computed in the browser from the 24 mock pieces. */
function useMockListing(context, state) {
  const result = useMemo(
    () => ({
      ...queryCatalogue({
        baseFilter: context.baseFilter,
        locked: lockedFor(context),
        query: state.query,
        filters: state.filters,
        sort: state.sort,
        defaultSort: context.defaultSort,
        page: state.page,
        pageSize: PAGE_SIZE,
      }),
      status: 'success',
      error: null,
      collectionStatus: context.unknownContext ? 'not_found' : null,
      retry: () => {},
      loadingMore: false,
      loadMoreError: null,
    }),
    [context, state.query, state.filters, state.sort, state.page],
  );
  return { result, loadNextPage: (commitPage) => commitPage(state.page + 1) };
}

/* ---------------------------------------------------------------------- live catalogue */

/** The latest defined value: keeps the previous answer on screen while the next one loads. */
function useLastDefined(value) {
  const [last, setLast] = useState(value);
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}

function labelTokens(filters, facetGroups) {
  const labels = new Map(
    facetGroups.flatMap((group) =>
      group.options.map((option) => [`${group.id}:${option.value}`, option.label]),
    ),
  );
  return listActiveFilterTokens(filters).map((token) => ({
    ...token,
    label: labels.get(token.id) ?? token.label,
  }));
}

function appendUnique(existing, incoming) {
  const seen = new Set(existing.map((item) => item.id));
  return [...existing, ...incoming.filter((item) => !seen.has(item.id) && seen.add(item.id))];
}

/**
 * Live catalogue: server-side filters, sort and pagination (`GET /products` or `/search`).
 * - The first request covers the URL's page (a restored `?page=3` loads 36 pieces at once).
 * - "Load More" requests exactly the next page; one request at a time; results are appended
 *   only if they still belong to the current query, and de-duplicated by product id.
 * - Any change of query, filter or sort starts a new first request and drops appended pages;
 *   the obsolete requests are aborted.
 * - Facets stay visible (marked busy) while a new query loads, but results never do.
 */
export function useLiveListing(context, state) {
  const baseRequest = baseRequestFor(context, state);
  const baseKey = toListingParams({
    ...baseRequest,
    page: 1,
    pageSize: PAGE_SIZE,
  }).toString();

  const [anchor, setAnchor] = useState(() => ({
    baseKey,
    pages: Math.min(state.page, MAX_RESTORED_PAGES),
  }));
  let { pages } = anchor;
  if (anchor.baseKey !== baseKey) {
    pages = Math.min(state.page, MAX_RESTORED_PAGES);
    setAnchor({ baseKey, pages });
  }

  const head = useCatalogueRequest(
    liveCatalogue.listing({
      ...baseRequest,
      page: 1,
      pageSize: pages * PAGE_SIZE,
    }),
  );

  const [more, setMore] = useState({
    baseKey,
    items: [],
    meta: null,
    status: 'idle',
    error: null,
  });
  const moreState = more.baseKey === baseKey ? more : null;
  if (!moreState) setMore({ baseKey, items: [], meta: null, status: 'idle', error: null });

  // Abort an in-flight "Load More" when the query changes or the page unmounts.
  const pendingRef = useRef(null);
  const baseKeyRef = useRef(baseKey);
  useEffect(() => {
    baseKeyRef.current = baseKey;
    return () => {
      pendingRef.current?.release();
      pendingRef.current = null;
    };
  }, [baseKey]);

  const facetSource = useLastDefined(head.status === 'success' ? head.data.facets : undefined);

  const facetGroups = useMemo(
    () => mapFacetGroups(facetSource ?? {}, state.filters, context.baseFilter),
    [facetSource, state.filters, context.baseFilter],
  );
  const activeTokens = useMemo(
    () => labelTokens(state.filters, facetGroups),
    [state.filters, facetGroups],
  );

  const appended = moreState?.items ?? [];
  const items = head.status === 'success' ? appendUnique(head.data.items, appended) : [];
  const latestMeta = moreState?.meta ?? (head.status === 'success' ? head.data : null);
  const totalCount = latestMeta ? Math.max(latestMeta.totalItems, items.length) : 0;
  const hasMore = Boolean(latestMeta?.hasNextPage) && items.length < totalCount;

  const collectionSlug =
    context.mode === 'collection' && context.baseFilter?.collection
      ? context.baseFilter.collection
      : null;
  const shouldCheckCollection = Boolean(
    collectionSlug &&
    head.status === 'success' &&
    head.data.items.length === 0 &&
    activeTokens.length === 0,
  );
  const collectionCheck = useCatalogueRequest(
    shouldCheckCollection ? liveCatalogue.collectionStatus(collectionSlug) : null,
  );

  let status = head.status === 'idle' ? 'loading' : head.status;
  let error = head.error;
  let retry = head.retry;
  if (shouldCheckCollection) {
    if (collectionCheck.status === 'idle' || collectionCheck.status === 'loading') {
      status = 'loading';
    } else if (collectionCheck.status === 'error') {
      status = 'error';
      error = collectionCheck.error;
      retry = collectionCheck.retry;
    }
  }

  const result = {
    status,
    error,
    collectionStatus:
      shouldCheckCollection && collectionCheck.status === 'success' ? collectionCheck.data : null,
    retry,
    items,
    totalCount,
    visibleCount: items.length,
    hasMore,
    facetGroups,
    facetsBusy: head.status === 'loading',
    activeTokens,
    activeFilterCount: activeTokens.length,
    rankingSource: latestMeta?.rankingSource ?? null,
    loadingMore: moreState?.status === 'loading',
    loadMoreError: moreState?.status === 'error' ? moreState.error : null,
  };

  const loadNextPage = (commitPage) => {
    if (head.status !== 'success' || !hasMore || pendingRef.current) return;
    // A backend page can overlap earlier rows after catalogue changes. Use its page, not the
    // number of distinct cards, to advance the requested offset.
    const loadedPages = moreState?.meta?.page ?? pages;
    const request = liveCatalogue.listing({
      ...baseRequest,
      page: loadedPages + 1,
      pageSize: PAGE_SIZE,
    });
    const requestKey = baseKey;
    setMore((prev) => ({ ...prev, status: 'loading', error: null }));
    const handle = request.load();
    pendingRef.current = handle;
    handle.promise.then(
      (data) => {
        if (baseKeyRef.current !== requestKey || pendingRef.current !== handle) return;
        pendingRef.current = null;
        setMore((prev) =>
          prev.baseKey !== requestKey
            ? prev
            : {
                ...prev,
                items: appendUnique(prev.items, data.items),
                meta: data,
                status: 'idle',
              },
        );
        commitPage(loadedPages + 1);
      },
      (error) => {
        if (baseKeyRef.current !== requestKey || pendingRef.current !== handle) return;
        if (error?.name === 'AbortError') return;
        pendingRef.current = null;
        setMore((prev) =>
          prev.baseKey !== requestKey ? prev : { ...prev, status: 'error', error },
        );
      },
    );
  };

  return { result, loadNextPage };
}

const useListing = isLiveCatalogue ? useLiveListing : useMockListing;

/* ---------------------------------------------------------------- drawer previews */

const PREVIEW_DELAY_MS = 250;

function useDebouncedValue(value, delay, enabled) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay, enabled]);
  return enabled ? settled : value;
}

function useMockFilterPreview({ context, query, filters, open }) {
  return useMemo(
    () =>
      open
        ? {
            status: 'success',
            count: countMatchingProducts({
              baseFilter: context.baseFilter,
              query,
              filters,
            }),
            facetGroups: buildFacetGroups(
              applyBaseContext(listAllCatalogueProducts(), context.baseFilter),
              filters,
              lockedFor(context),
            ),
          }
        : { status: 'idle', count: 0, facetGroups: [] },
    [open, context, query, filters],
  );
}

/**
 * Mobile drawer preview against the live API: one `pageSize=1` request per settled draft
 * (debounced, cancelled when the draft changes), giving the exact count and the draft's facets.
 */
export function useLiveFilterPreview({ context, query, filters, open }) {
  const draftKey = JSON.stringify(filters);
  const settledKey = useDebouncedValue(draftKey, PREVIEW_DELAY_MS, open);
  const settledFilters = useMemo(() => JSON.parse(settledKey), [settledKey]);
  const request = open
    ? liveCatalogue.listing({
        scope: context.baseFilter,
        query,
        filters: settledFilters,
        sort: context.defaultSort,
        defaultSort: context.defaultSort,
        page: 1,
        pageSize: 1,
      })
    : null;
  const response = useCatalogueRequest(request);
  const data = useLastDefined(response.status === 'success' ? response.data : undefined);
  const facetGroups = useMemo(
    () => mapFacetGroups(data?.facets ?? {}, filters, context.baseFilter),
    [data, filters, context.baseFilter],
  );
  if (!open) return { status: 'idle', count: 0, facetGroups: [] };
  const settled = settledKey === draftKey && response.status === 'success';
  return {
    status: settled ? 'success' : response.status === 'error' ? 'error' : 'loading',
    count: settled ? response.data.totalItems : null,
    facetGroups,
    retry: response.retry,
  };
}

export const useFilterPreview = isLiveCatalogue ? useLiveFilterPreview : useMockFilterPreview;

/* ------------------------------------------------------------------------ URL state */

const isAllowed = isLiveCatalogue ? isLiveFilterValue : isAllowlistedFilterValue;

/**
 * Unifies React Router search parameters with catalogue querying, filtering (OR within a
 * group, AND across groups), sorting, search, and Load More pagination. The URL is the single
 * source of truth for filters, sort, query and page.
 */
export function useCatalogueDiscovery(context) {
  const { pathname } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // Tracks the latest serialized query across rapid back-to-back updates before React Router commits.
  const pendingQueryRef = useRef(null);

  useEffect(() => {
    pendingQueryRef.current = null;
  }, [pathname]);

  useEffect(() => {
    if (pendingQueryRef.current !== null && searchParams.toString() === pendingQueryRef.current) {
      pendingQueryRef.current = null;
    }
  }, [searchParams]);

  const state = useMemo(
    () =>
      parseCatalogueSearchParams(searchParams, {
        defaultSort: context.defaultSort,
        isAllowed,
      }),
    [searchParams, context.defaultSort],
  );

  const commitState = useCallback(
    (updater, { preventScrollReset = true, replace = false } = {}) => {
      setSearchParams(
        (prev) => {
          const base = pendingQueryRef.current !== null ? pendingQueryRef.current : prev;
          const current = parseCatalogueSearchParams(base, {
            defaultSort: context.defaultSort,
            isAllowed,
          });
          const next = updater(current);
          const serialized = serializeCatalogueSearchParams({
            ...next,
            defaultSort: context.defaultSort,
          });
          pendingQueryRef.current = serialized.toString();
          return serialized;
        },
        { preventScrollReset, replace },
      );
    },
    [setSearchParams, context.defaultSort],
  );

  const { result, loadNextPage } = useListing(context, state);

  const toggleFilter = useCallback(
    (groupKey, value) => {
      commitState((current) => {
        const list = current.filters[groupKey] ?? [];
        const exists = list.includes(value);
        const nextList = exists ? list.filter((v) => v !== value) : [...list, value];
        return {
          ...current,
          filters: { ...current.filters, [groupKey]: nextList },
          page: 1,
        };
      });
    },
    [commitState],
  );

  const setPriceRange = useCallback(
    (minPrice, maxPrice) => {
      commitState((current) => ({
        ...current,
        filters: {
          ...current.filters,
          minPrice: Number.isFinite(minPrice) ? minPrice : null,
          maxPrice: Number.isFinite(maxPrice) ? maxPrice : null,
        },
        page: 1,
      }));
    },
    [commitState],
  );

  const applyFilters = useCallback(
    (nextFilters) => {
      commitState((current) => ({ ...current, filters: nextFilters, page: 1 }));
    },
    [commitState],
  );

  const removeFilterToken = useCallback(
    (token) => {
      commitState((current) => {
        if (token.groupKey === 'price') {
          return {
            ...current,
            filters: { ...current.filters, minPrice: null, maxPrice: null },
            page: 1,
          };
        }
        const list = current.filters[token.groupKey] ?? [];
        return {
          ...current,
          filters: {
            ...current.filters,
            [token.groupKey]: list.filter((v) => v !== token.value),
          },
          page: 1,
        };
      });
    },
    [commitState],
  );

  const clearFilters = useCallback(() => {
    commitState((current) => ({ ...current, filters: EMPTY_FILTERS, page: 1 }));
  }, [commitState]);

  const setSort = useCallback(
    (nextSort) => {
      commitState((current) => ({ ...current, sort: nextSort, page: 1 }));
    },
    [commitState],
  );

  const setSearchQuery = useCallback(
    (nextQuery) => {
      commitState((current) => ({ ...current, query: nextQuery, page: 1 }));
    },
    [commitState],
  );

  const commitPage = useCallback(
    (page) =>
      commitState((current) => ({ ...current, page }), {
        replace: isLiveCatalogue,
      }),
    [commitState],
  );

  const loadMore = () => loadNextPage(commitPage);

  return {
    state,
    result,
    toggleFilter,
    setPriceRange,
    applyFilters,
    removeFilterToken,
    clearFilters,
    setSort,
    setSearchQuery,
    loadMore,
  };
}
