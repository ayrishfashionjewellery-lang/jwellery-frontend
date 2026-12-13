import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, List, Plus, Search, X } from 'lucide-react';
import { Link } from 'react-router';

import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';

import ProductFiltersPopover from './ProductFiltersPopover.jsx';
import ProductStudioCard from './ProductStudioCard.jsx';
import {
  StudioEmptyCatalogue,
  StudioErrorState,
  StudioFilteredEmpty,
  StudioLoadingSkeleton,
  StudioPagination,
} from './ProductStudioStates.jsx';
import ProductStudioTable from './ProductStudioTable.jsx';
import { STATUS_META } from './productStudioUtils.js';
import styles from './ProductsPage.module.css';

const VIEW_STORAGE_KEY = 'ayra:admin:products-view';

const STATUS_TABS = [
  { value: '', label: 'All products', summaryKey: 'total' },
  { value: 'active', label: 'Active', summaryKey: 'active' },
  { value: 'draft', label: 'Drafts', summaryKey: 'draft' },
  { value: 'archived', label: 'Archived', summaryKey: 'archived' },
];

const SORT_LABELS = {
  featured: 'Featured',
  newest: 'Newest',
  priceAsc: 'Price: Low to High',
  priceDesc: 'Price: High to Low',
  nameAsc: 'Name: A–Z',
  bestselling: 'Bestselling',
  relevance: 'Relevance',
};

function readInitialViewMode() {
  try {
    const saved = window.sessionStorage?.getItem(VIEW_STORAGE_KEY);
    return saved === 'table' || saved === 'gallery' ? saved : 'gallery';
  } catch {
    return 'gallery';
  }
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export default function ProductsPage() {
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();

  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('featured');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState(readInitialViewMode);

  const [categories, setCategories] = useState([]);
  const [collections, setCollections] = useState([]);
  const [notice, setNotice] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [failedThumbUrls, setFailedThumbUrls] = useState(() => new Set());
  const tabRefs = useRef([]);

  useEffect(() => {
    document.title = adminPageTitle('Products');
  }, []);

  const handleViewModeChange = (nextMode) => {
    setViewMode(nextMode);
    try {
      window.sessionStorage?.setItem(VIEW_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage failures in restricted contexts
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    async function loadMeta() {
      try {
        const [cats, cols] = await Promise.all([
          adapter.listCategories({}, { signal: controller.signal }),
          adapter.listCollections({}, { signal: controller.signal }),
        ]);
        if (!controller.signal.aborted) {
          setCategories(Array.isArray(cats) ? cats : []);
          setCollections(Array.isArray(cols) ? cols : []);
        }
      } catch {
        // Primary listing handler surfaces connectivity issues
      }
    }
    loadMeta();
    return () => {
      controller.abort();
    };
  }, [adapter]);

  const fetchSummary = useCallback(
    async (signal) => {
      if (typeof adapter.getDashboardSummary !== 'function') return null;
      try {
        return await adapter.getDashboardSummary({ signal });
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        return null;
      }
    },
    [adapter],
  );
  const { data: summary, reload: reloadSummary } = useAsyncResource(fetchSummary, null);

  const fetchProducts = useCallback(
    (signal) =>
      adapter.listProducts(
        {
          q,
          categoryId,
          subcategoryId,
          collectionId,
          status,
          sort,
          page,
          pageSize: 8,
        },
        { signal },
      ),
    [adapter, q, categoryId, subcategoryId, collectionId, status, sort, page],
  );
  const {
    data: result,
    loading,
    error,
    reload: loadProducts,
  } = useAsyncResource(fetchProducts, { items: [], meta: null });

  const rootCategories = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const subcategories = useMemo(
    () => (categoryId ? categories.filter((c) => c.parentId === categoryId) : []),
    [categories, categoryId],
  );

  const attentionMap = useMemo(() => {
    const map = new Map();
    if (Array.isArray(summary?.attention)) {
      for (const entry of summary.attention) {
        if (entry?.publicId && entry?.reason) {
          map.set(entry.publicId, entry.reason);
        }
      }
    }
    return map;
  }, [summary]);

  const productCounts = summary?.products || null;
  const hasServerCounts = Boolean(
    productCounts &&
      isCount(productCounts.total) &&
      isCount(productCounts.active) &&
      isCount(productCounts.draft) &&
      isCount(productCounts.archived),
  );

  const hasActiveFilters = Boolean(
    q.trim() || categoryId || subcategoryId || collectionId || status || sort !== 'featured',
  );

  const activeChips = useMemo(() => {
    const chips = [];
    if (q.trim()) {
      chips.push({
        key: 'q',
        label: `Search: “${q.trim()}”`,
        onRemove: () => {
          setQ('');
          setPage(1);
        },
      });
    }
    if (status) {
      chips.push({
        key: 'status',
        label: `Status: ${STATUS_META[status]?.label || status}`,
        onRemove: () => {
          setStatus('');
          setPage(1);
        },
      });
    }
    if (categoryId) {
      const cat = rootCategories.find((c) => c.id === categoryId);
      chips.push({
        key: 'category',
        label: `Category: ${cat?.name || categoryId}`,
        onRemove: () => {
          setCategoryId('');
          setSubcategoryId('');
          setPage(1);
        },
      });
    }
    if (subcategoryId) {
      const sub = subcategories.find((s) => s.id === subcategoryId);
      chips.push({
        key: 'subcategory',
        label: `Subcategory: ${sub?.name || subcategoryId}`,
        onRemove: () => {
          setSubcategoryId('');
          setPage(1);
        },
      });
    }
    if (collectionId) {
      const col = collections.find((c) => c.id === collectionId);
      chips.push({
        key: 'collection',
        label: `Collection: ${col?.name || collectionId}`,
        onRemove: () => {
          setCollectionId('');
          setPage(1);
        },
      });
    }
    if (sort !== 'featured') {
      chips.push({
        key: 'sort',
        label: `Sort: ${SORT_LABELS[sort] || sort}`,
        onRemove: () => {
          setSort('featured');
          setPage(1);
        },
      });
    }
    return chips;
  }, [q, status, categoryId, subcategoryId, collectionId, sort, rootCategories, subcategories, collections]);

  const clearAllFilters = () => {
    setQ('');
    setCategoryId('');
    setSubcategoryId('');
    setCollectionId('');
    setStatus('');
    setSort('featured');
    setPage(1);
  };

  const handleStatusSelect = (nextStatus) => {
    setStatus(nextStatus);
    setPage(1);
  };

  const handleTabKeyDown = (event, index) => {
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % STATUS_TABS.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + STATUS_TABS.length) % STATUS_TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = STATUS_TABS.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      handleStatusSelect(STATUS_TABS[nextIndex].value);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const handleImageError = useCallback((url) => {
    if (!url) return;
    setFailedThumbUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    try {
      const res = await adapter.archiveProduct(archiveTarget.publicId);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: "${archiveTarget.name}" set to status "archived" in local preview memory only (not persisted to MongoDB).`
          : `Archived "${archiveTarget.name}".`,
      });
      setArchiveTarget(null);
      loadProducts();
      reloadSummary();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to archive product.' });
      setArchiveTarget(null);
    }
  };

  const items = Array.isArray(result?.items) ? result.items : [];
  const totalMatching = result?.meta?.totalItems ?? items.length;
  const isConfirmedEmptyCatalogue =
    !hasActiveFilters &&
    items.length === 0 &&
    (hasServerCounts ? productCounts.total === 0 : (result?.meta?.totalItems ?? 0) === 0);

  return (
    <div className={styles.studioRoot}>
      <header className={styles.pageHead}>
        <div className={styles.titleGroup}>
          <p className={styles.eyebrow}>AYRA / CATALOGUE</p>
          <h1 className={styles.pageTitle}>Product studio.</h1>
          <p className={styles.pageDesc}>Curate, organize and manage your jewellery catalogue.</p>
        </div>

        <div className={styles.headActions}>
          <Link to={adminPath('/products/new')} className={styles.primaryCta}>
            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
            <span>Create product</span>
          </Link>
        </div>
      </header>

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <section className={styles.kpiStrip} aria-label="Catalogue lifecycle summary">
        <button
          type="button"
          className={`${styles.kpiCell} ${status === '' ? styles.kpiCellActive : ''}`}
          aria-pressed={status === ''}
          onClick={() => handleStatusSelect('')}
        >
          <span className={styles.kpiLabel}>
            <span className={`${styles.kpiDot} ${styles.kpiDotTotal}`} aria-hidden="true" />
            <span>Total products</span>
          </span>
          {hasServerCounts ? (
            <span className={styles.kpiValue}>{productCounts.total}</span>
          ) : (
            <span className={styles.kpiUnavailable}>—</span>
          )}
        </button>

        <button
          type="button"
          className={`${styles.kpiCell} ${status === 'active' ? styles.kpiCellActive : ''}`}
          aria-pressed={status === 'active'}
          onClick={() => handleStatusSelect('active')}
        >
          <span className={styles.kpiLabel}>
            <span className={`${styles.kpiDot} ${styles.kpiDotActive}`} aria-hidden="true" />
            <span>Active</span>
          </span>
          {hasServerCounts ? (
            <span className={styles.kpiValue}>{productCounts.active}</span>
          ) : (
            <span className={styles.kpiUnavailable}>—</span>
          )}
        </button>

        <button
          type="button"
          className={`${styles.kpiCell} ${status === 'draft' ? styles.kpiCellActive : ''}`}
          aria-pressed={status === 'draft'}
          onClick={() => handleStatusSelect('draft')}
        >
          <span className={styles.kpiLabel}>
            <span className={`${styles.kpiDot} ${styles.kpiDotDraft}`} aria-hidden="true" />
            <span>Drafts</span>
          </span>
          {hasServerCounts ? (
            <span className={styles.kpiValue}>{productCounts.draft}</span>
          ) : (
            <span className={styles.kpiUnavailable}>—</span>
          )}
        </button>

        <button
          type="button"
          className={`${styles.kpiCell} ${status === 'archived' ? styles.kpiCellActive : ''}`}
          aria-pressed={status === 'archived'}
          onClick={() => handleStatusSelect('archived')}
        >
          <span className={styles.kpiLabel}>
            <span className={`${styles.kpiDot} ${styles.kpiDotArchived}`} aria-hidden="true" />
            <span>Archived</span>
          </span>
          {hasServerCounts ? (
            <span className={styles.kpiValue}>{productCounts.archived}</span>
          ) : (
            <span className={styles.kpiUnavailable}>—</span>
          )}
        </button>
      </section>

      <section className={styles.studioSurface} aria-label="Product catalogue workspace">
        <div className={styles.navRow}>
          <div className={styles.statusTabs} role="tablist" aria-label="Product status filter">
            {STATUS_TABS.map((tab, idx) => {
              const selected = status === tab.value;
              const tabCount = hasServerCounts ? productCounts[tab.summaryKey] : null;
              return (
                <button
                  key={tab.value || 'all'}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  className={`${styles.statusTab} ${selected ? styles.statusTabActive : ''}`}
                  onClick={() => handleStatusSelect(tab.value)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  <span>{tab.label}</span>
                  {isCount(tabCount) ? <span className={styles.tabCount}>{tabCount}</span> : null}
                </button>
              );
            })}
          </div>

          <div className={styles.viewSwitcher} role="group" aria-label="Catalogue presentation mode">
            <button
              type="button"
              className={`${styles.viewBtn} ${viewMode === 'gallery' ? styles.viewBtnActive : ''}`}
              aria-label="Gallery view"
              aria-pressed={viewMode === 'gallery'}
              title="Gallery view"
              onClick={() => handleViewModeChange('gallery')}
            >
              <LayoutGrid size={15} strokeWidth={1.65} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`${styles.viewBtn} ${viewMode === 'table' ? styles.viewBtnActive : ''}`}
              aria-label="Table view"
              aria-pressed={viewMode === 'table'}
              title="Table view"
              onClick={() => handleViewModeChange('table')}
            >
              <List size={15} strokeWidth={1.65} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className={styles.toolbar}>
          <div className={styles.searchField}>
            <Search size={15} strokeWidth={1.65} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              aria-label="Search products"
              placeholder="Search products..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
            {q ? (
              <button
                type="button"
                className={styles.searchClearBtn}
                aria-label="Clear search"
                onClick={() => {
                  setQ('');
                  setPage(1);
                }}
              >
                <X size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <select
            className={styles.controlSelect}
            aria-label="Filter by category"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setSubcategoryId('');
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {rootCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <ProductFiltersPopover
            categoryId={categoryId}
            subcategories={subcategories}
            subcategoryId={subcategoryId}
            onSubcategoryChange={(nextSub) => {
              setSubcategoryId(nextSub);
              setPage(1);
            }}
            collections={collections}
            collectionId={collectionId}
            onCollectionChange={(nextCol) => {
              setCollectionId(nextCol);
              setPage(1);
            }}
            onResetSecondary={() => {
              setSubcategoryId('');
              setCollectionId('');
              setPage(1);
            }}
          />

          <select
            className={styles.controlSelect}
            aria-label="Sort products"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="featured">Sort: Featured</option>
            <option value="newest">Sort: Newest</option>
            <option value="priceAsc">Price: Low to High</option>
            <option value="priceDesc">Price: High to Low</option>
            {adapter.isPreview ? (
              <option value="nameAsc">Name: A–Z</option>
            ) : (
              <>
                <option value="bestselling">Sort: Bestselling</option>
                {q.trim() ? <option value="relevance">Sort: Relevance</option> : null}
              </>
            )}
          </select>
        </div>

        <div className={styles.metaBar}>
          <div className={styles.metaLeft}>
            <span className={styles.countSummary}>
              {loading ? (
                'Updating catalogue…'
              ) : (
                <>
                  <span className={styles.countNumber}>{totalMatching}</span>{' '}
                  {totalMatching === 1 ? 'product' : 'products'}
                </>
              )}
            </span>

            {activeChips.length > 0 ? (
              <div className={styles.chipList} aria-label="Active filters">
                {activeChips.map((chip) => (
                  <span key={chip.key} className={styles.filterChip}>
                    <span>{chip.label}</span>
                    <button
                      type="button"
                      className={styles.chipRemoveBtn}
                      aria-label={`Remove ${chip.label}`}
                      onClick={chip.onRemove}
                    >
                      <X size={12} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {hasActiveFilters ? (
            <button type="button" className={styles.clearAllBtn} onClick={clearAllFilters}>
              Clear filters
            </button>
          ) : null}
        </div>

        {loading ? <StudioLoadingSkeleton viewMode={viewMode} /> : null}

        {!loading && error ? <StudioErrorState message={error} onRetry={loadProducts} /> : null}

        {!loading && !error && items.length === 0 && isConfirmedEmptyCatalogue ? (
          <StudioEmptyCatalogue />
        ) : null}

        {!loading && !error && items.length === 0 && !isConfirmedEmptyCatalogue ? (
          <StudioFilteredEmpty onClearFilters={clearAllFilters} />
        ) : null}

        {!loading && !error && items.length > 0 ? (
          <>
            {viewMode === 'gallery' ? (
              <div className={styles.catalogueBody}>
                <div className={styles.productGallery}>
                  {items.map((item) => (
                    <ProductStudioCard
                      key={item.publicId}
                      product={item}
                      attentionReason={attentionMap.get(item.publicId)}
                      failedThumbUrls={failedThumbUrls}
                      onImageError={handleImageError}
                      onArchive={setArchiveTarget}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <ProductStudioTable
                items={items}
                attentionMap={attentionMap}
                failedThumbUrls={failedThumbUrls}
                onImageError={handleImageError}
                onArchive={setArchiveTarget}
              />
            )}

            <StudioPagination
              meta={result?.meta}
              itemCount={items.length}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          </>
        ) : null}
      </section>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive "${archiveTarget?.name || ''}"?`}
        message={`"${archiveTarget?.name || 'This product'}" will be moved to Archived and hidden from the storefront catalogue while preserving order history.`}
        confirmLabel={adapter.isPreview ? 'Confirm Archive (Preview)' : 'Confirm Archive'}
        confirmTone="danger"
        onCancel={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
