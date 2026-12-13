import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
} from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';
import { formatInrRangeFromPaise, isSafeRenderableImageUrl } from '../../utils/formatters.js';

const STATUS_TONE = { active: 'success', draft: 'info', archived: 'error' };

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

  const [categories, setCategories] = useState([]);
  const [collections, setCollections] = useState([]);
  const [notice, setNotice] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [failedThumbUrls, setFailedThumbUrls] = useState(() => new Set());

  useEffect(() => {
    document.title = adminPageTitle('Products');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadMeta() {
      try {
        const [cats, cols] = await Promise.all([
          adapter.listCategories({}, { signal: controller.signal }),
          adapter.listCollections({}, { signal: controller.signal }),
        ]);
        if (!controller.signal.aborted) {
          setCategories(cats);
          setCollections(cols);
        }
      } catch {
        // Primary table handler surfaces connectivity issues
      }
    }
    loadMeta();
    return () => {
      controller.abort();
    };
  }, [adapter]);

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

  const rootCategories = categories.filter((c) => !c.parentId);
  const subcategories = categoryId ? categories.filter((c) => c.parentId === categoryId) : [];

  const clearAllFilters = () => {
    setQ('');
    setCategoryId('');
    setSubcategoryId('');
    setCollectionId('');
    setStatus('');
    setSort('featured');
    setPage(1);
  };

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
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to archive product.' });
      setArchiveTarget(null);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Phase 14 Product Model"
        title="Product Management"
        description="Search, filter, sort, paginate, and inspect product readiness without coupling UI components to fixture arrays."
        actions={
          <Link to={adminPath('/products/new')} className={ui.btn}>
            Create Product
          </Link>
        }
      />

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <section className={ui.panel}>
        <div className={ui.panelHead}>
          <div className={ui.filterBar}>
            <input
              type="search"
              className={ui.input}
              aria-label="Search products"
              placeholder="Search name, publicId, slug, tag…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />

            <select
              className={ui.select}
              aria-label="Filter by category"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setSubcategoryId('');
                setPage(1);
              }}
            >
              <option value="">All Categories</option>
              {rootCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              className={ui.select}
              aria-label="Filter by subcategory"
              value={subcategoryId}
              disabled={!subcategories.length}
              onChange={(e) => {
                setSubcategoryId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Subcategories</option>
              {subcategories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              className={ui.select}
              aria-label="Filter by collection"
              value={collectionId}
              onChange={(e) => {
                setCollectionId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Collections</option>
              {collections.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}
                </option>
              ))}
            </select>

            <select
              className={ui.select}
              aria-label="Filter by status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="active">active</option>
              <option value="draft">draft</option>
              <option value="archived">archived</option>
            </select>

            <select
              className={ui.select}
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

            {q || categoryId || subcategoryId || collectionId || status || sort !== 'featured' ? (
              <button
                type="button"
                className={`${ui.btnSecondary} ${ui.btnSm}`}
                onClick={clearAllFilters}
              >
                Clear Filters
              </button>
            ) : null}
          </div>

          <span className={ui.subtext}>
            <strong className="tabular">{result.meta?.totalItems ?? 0}</strong> matching pieces
            {result.queryScope === 'public-search' ? ' · Storefront active search index' : ''}
          </span>
        </div>

        {loading ? <LoadingState variant="table" label="Loading product catalogue…" /> : null}
        {!loading && error ? <ErrorState message={error} onRetry={loadProducts} /> : null}
        {!loading && !error && result.items.length === 0 ? (
          <EmptyState
            title="No products match these filters"
            description="Adjust or clear active search, taxonomy, or status filters."
            action={
              <button
                type="button"
                className={`${ui.btnSecondary} ${ui.btnSm}`}
                onClick={clearAllFilters}
              >
                Clear Filters
              </button>
            }
          />
        ) : null}

        {!loading && !error && result.items.length > 0 ? (
          <>
            <div
              className={ui.tableWrap}
              tabIndex={0}
              role="region"
              aria-label="Catalogue products directory"
            >
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th scope="col">Product</th>
                    <th scope="col">Category</th>
                    <th scope="col">Variants</th>
                    <th scope="col">INR Price</th>
                    <th scope="col">Inventory Summary</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((item) => {
                    const priceText = formatInrRangeFromPaise(
                      item.priceFromPaise,
                      item.priceMaxPaise,
                    );
                    return (
                      <tr key={item.publicId}>
                        <td>
                          <div className={ui.itemCell}>
                            <div className={ui.thumb} aria-hidden="true">
                              {isSafeRenderableImageUrl(item.images?.[0]?.url) &&
                              !failedThumbUrls.has(item.images[0].url) ? (
                                <img
                                  src={item.images[0].url}
                                  alt=""
                                  className={ui.thumbImg}
                                  onError={() =>
                                    setFailedThumbUrls((prev) => {
                                      const next = new Set(prev);
                                      next.add(item.images[0].url);
                                      return next;
                                    })
                                  }
                                />
                              ) : (
                                item.categoryName?.slice(0, 1) || item.name?.slice(0, 1) || 'P'
                              )}
                            </div>
                            <div>
                              <Link
                                to={adminPath(`/products/${item.publicId}`)}
                                className={ui.inlineActionLink}
                              >
                                <strong>{item.name}</strong>
                              </Link>
                              <div className={ui.subtext}>
                                <code>{item.publicId}</code> ·{' '}
                                {item.featured ? 'Featured' : 'Standard'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          {item.categoryName ? (
                            <>
                              {item.categoryName}
                              {item.subcategoryName ? (
                                <div className={ui.subtext}>{item.subcategoryName}</div>
                              ) : null}
                            </>
                          ) : (
                            <span className={ui.subtext}>In editor</span>
                          )}
                        </td>
                        <td className="tabular">
                          {Number.isSafeInteger(item.variantCount) ? item.variantCount : 'Manage'}
                        </td>
                        <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                          {item.priceFromPaise !== null && item.priceFromPaise !== undefined ? (
                            priceText
                          ) : (
                            <span className={ui.subtext}>Per variant</span>
                          )}
                        </td>
                        <td>
                          {Number.isSafeInteger(item.availableTotal) ? (
                            <>
                              {item.missingInventoryCount > 0 && item.availableTotal === 0 ? (
                                <Badge tone="warning">Unavailable (No Inventory)</Badge>
                              ) : item.availableTotal > 0 ? (
                                <Badge tone="success">{item.availableTotal} avail</Badge>
                              ) : (
                                <Badge tone="error">out_of_stock</Badge>
                              )}
                              <div className={ui.subtext}>{item.reservedTotal} reserved</div>
                            </>
                          ) : typeof item.inStock === 'boolean' ? (
                            <Badge tone={item.inStock ? 'success' : 'error'}>
                              {item.inStock ? 'in_stock' : 'out_of_stock'}
                            </Badge>
                          ) : (
                            <Link
                              to={adminPath(`/products/${item.publicId}/variants`)}
                              className={`${ui.subtext} ${ui.inlineActionLink}`}
                            >
                              Check variants
                            </Link>
                          )}
                        </td>
                        <td>
                          <Badge tone={STATUS_TONE[item.status] || 'neutral'}>{item.status}</Badge>
                        </td>
                        <td>
                          <div className={ui.rowActions}>
                            <Link
                              to={adminPath(`/products/${item.publicId}`)}
                              className={`${ui.btnSecondary} ${ui.btnSm}`}
                            >
                              Edit
                            </Link>
                            <Link
                              to={adminPath(`/products/${item.publicId}/variants`)}
                              className={`${ui.btnSecondary} ${ui.btnSm}`}
                            >
                              Variants
                            </Link>
                            {item.status !== 'archived' ? (
                              <button
                                type="button"
                                className={`${ui.btnSecondary} ${ui.btnSm}`}
                                onClick={() => setArchiveTarget(item)}
                              >
                                Archive
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination meta={result.meta} onPageChange={(next) => setPage(next)} />
          </>
        ) : null}
      </section>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive "${archiveTarget?.name || ''}"?`}
        message="Per Phase 14 DATABASE_ARCHITECTURE, referenced catalogue records are archived (status: 'archived') rather than hard-deleted."
        confirmLabel={adapter.isPreview ? 'Confirm Archive (Preview)' : 'Confirm Archive'}
        confirmTone="danger"
        onCancel={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </>
  );
}
