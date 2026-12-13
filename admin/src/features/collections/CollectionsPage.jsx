import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Globe,
  Layers,
  LayoutGrid,
  List,
  PenLine,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router';

import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';

import CollectionActionMenu from './CollectionActionMenu.jsx';
import {
  COLLECTION_TABS,
  formatCollectionUpdated,
  formatPieceCountLabel,
  getStorefrontCollectionPath,
  resolveCollectionCover,
  resolveCollectionPieceCount,
  SORT_OPTIONS,
  sortCollectionItems,
  STATUS_META,
} from './collectionAtelierUtils.js';
import styles from './CollectionsPage.module.css';
import CollectionWorkspace from './CollectionWorkspace.jsx';
import CreateCollectionDrawer from './CreateCollectionDrawer.jsx';

const VIEW_STORAGE_KEY = 'ayra:admin:collections-view';

function readInitialViewMode() {
  try {
    const saved = window.sessionStorage?.getItem(VIEW_STORAGE_KEY);
    return saved === 'list' || saved === 'grid' ? saved : 'grid';
  } catch {
    return 'grid';
  }
}

export default function CollectionsPage() {
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();
  const navigate = useNavigate();
  const location = useLocation();
  const { slug: routeSlug } = useParams();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusTab, setStatusTab] = useState('');
  const [sortBy, setSortBy] = useState('editorial');
  const [viewMode, setViewMode] = useState(readInitialViewMode);
  const [notice, setNotice] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiving, setArchiving] = useState(false);
  const [failedUrls, setFailedUrls] = useState(() => new Set());

  useEffect(() => {
    document.title = adminPageTitle('Collections');
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchCollections = useCallback(
    (signal) => adapter.listCollections({}, { signal, requireComplete: true }),
    [adapter],
  );
  const {
    data: collections,
    loading,
    error,
    reload: reloadCollections,
  } = useAsyncResource(fetchCollections, []);

  const fetchCounts = useCallback(
    async (signal) => {
      if (typeof adapter.getPublishedCollectionCounts !== 'function') return null;
      try {
        return await adapter.getPublishedCollectionCounts({ signal });
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        return null;
      }
    },
    [adapter],
  );
  const { data: counts, reload: reloadCounts } = useAsyncResource(fetchCounts, null);

  const reloadAll = useCallback(() => {
    reloadCollections();
    reloadCounts();
  }, [reloadCollections, reloadCounts]);

  const handleViewChange = (mode) => {
    setViewMode(mode);
    try {
      window.sessionStorage?.setItem(VIEW_STORAGE_KEY, mode);
    } catch {
      // Ignore storage restriction
    }
  };

  const markFailedUrl = (url) => {
    if (!url) return;
    setFailedUrls((prev) => new Set(prev).add(url));
  };

  const openWorkspace = (col, focusSection = '') => {
    const base = location.pathname.includes('/catalog/collections')
      ? '/catalog/collections'
      : '/collections';
    navigate(adminPath(`${base}/${encodeURIComponent(col.slug)}`), {
      state: focusSection ? { focusSection } : undefined,
    });
  };

  const backToGallery = () => {
    const base = location.pathname.includes('/catalog/collections')
      ? '/catalog/collections'
      : '/collections';
    navigate(adminPath(base));
  };

  const handleCopyLink = async (col) => {
    const path = getStorefrontCollectionPath(col.slug);
    const fullUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}${path}`
        : path;
    try {
      await navigator.clipboard?.writeText(fullUrl);
      setNotice({
        tone: 'success',
        text: `Copied storefront link for "${col.name}" (${path}).`,
      });
    } catch {
      setNotice({
        tone: 'info',
        text: `Storefront link for "${col.name}": ${fullUrl}`,
      });
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget || archiving) return;
    setArchiving(true);
    try {
      const res = await adapter.archiveCollection(archiveTarget.slug || archiveTarget.id);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Collection "${archiveTarget.name}" set to archived.`
          : `Archived "${archiveTarget.name}".`,
      });
      setArchiveTarget(null);
      reloadAll();
    } catch (err) {
      const isGenericConflict = /Archive or move dependent catalogue records first/i.test(
        err?.message || '',
      );
      const text = isGenericConflict
        ? `"${archiveTarget.name}" cannot be archived while active or draft products remain linked to it. Unlink or archive those pieces first.`
        : err?.message || 'Unable to archive collection.';
      setNotice({ tone: 'error', text });
      setArchiveTarget(null);
    } finally {
      setArchiving(false);
    }
  };

  const lifecycleCounts = useMemo(() => {
    if (loading || error) {
      return { total: null, active: null, draft: null, archived: null };
    }
    return {
      total: collections.length,
      active: collections.filter((c) => c.status === 'active').length,
      draft: collections.filter((c) => c.status === 'draft').length,
      archived: collections.filter((c) => c.status === 'archived').length,
    };
  }, [collections, loading, error]);

  const filteredCollections = useMemo(() => {
    const ql = debouncedQuery.toLowerCase();
    const matched = collections.filter((col) => {
      if (statusTab && col.status !== statusTab) return false;
      if (ql) {
        const hay = `${col.name} ${col.description || ''} ${col.slug}`.toLowerCase();
        if (!hay.includes(ql)) return false;
      }
      return true;
    });
    return sortCollectionItems(matched, sortBy, counts);
  }, [collections, statusTab, debouncedQuery, sortBy, counts]);

  const isFiltered = Boolean(statusTab || searchInput.trim() || sortBy !== 'editorial');

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setStatusTab('');
    setSortBy('editorial');
  };

  const activeCollection = useMemo(() => {
    if (!routeSlug) return null;
    return collections.find((c) => c.slug === routeSlug || c.id === routeSlug) || null;
  }, [collections, routeSlug]);

  if (routeSlug) {
    return (
      <div className={styles.atelierRoot}>
        {loading && !activeCollection ? (
          <div className={styles.galleryGrid} role="status" aria-label="Loading collection">
            <div className={styles.skeletonCard}>
              <div className={styles.skeletonMedia} />
              <div className={styles.skeletonBody}>
                <div className={styles.skeletonLine} />
                <div className={`${styles.skeletonLine} ${styles.skeletonLineShort}`} />
              </div>
            </div>
          </div>
        ) : !loading && error && !activeCollection ? (
          <ErrorState
            title="Collections are temporarily unavailable"
            message={error}
            onRetry={reloadAll}
          />
        ) : !activeCollection ? (
          <EmptyState
            title="Collection not found"
            description="This collection may have been removed or its URL may have changed."
            action={
              <button type="button" className={styles.primaryBtn} onClick={backToGallery}>
                Back to Collections
              </button>
            }
          />
        ) : (
          <CollectionWorkspace
            key={`${activeCollection.slug}-${activeCollection.status}-${activeCollection.name}`}
            collection={activeCollection}
            counts={counts}
            adapter={adapter}
            initialFocusSection={location.state?.focusSection || ''}
            onBack={backToGallery}
            onSaved={(_saved, opts) => {
              reloadAll();
              if (!opts?.keepWorkspace && _saved?.slug && _saved.slug !== routeSlug) {
                openWorkspace(_saved);
              }
            }}
            onArchived={(archived, isPreviewMutation) => {
              setNotice({
                tone: isPreviewMutation ? 'warning' : 'success',
                text: isPreviewMutation
                  ? `Preview Action: Archived "${archived.name}".`
                  : `Archived "${archived.name}".`,
              });
              reloadAll();
              backToGallery();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className={styles.atelierRoot}>
      <header className={styles.pageHead}>
        <div className={styles.titleGroup}>
          <div className={styles.breadcrumb}>
            <span>Catalogue</span>
            <ChevronRight size={12} aria-hidden="true" />
            <span aria-current="page">Collections</span>
          </div>
          <h1 className={styles.pageTitle}>Collections</h1>
          <p className={styles.pageDesc}>Curate your pieces into meaningful collections.</p>
        </div>
        <button type="button" className={styles.primaryBtn} onClick={() => setCreateOpen(true)}>
          <Plus size={16} strokeWidth={1.85} aria-hidden="true" />
          <span>Create collection</span>
        </button>
      </header>

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <section className={styles.summaryStrip} aria-label="Collections summary">
        {[
          { label: 'Total collections', value: lifecycleCounts.total, icon: Layers },
          { label: 'Published collections', value: lifecycleCounts.active, icon: Globe },
          { label: 'Draft collections', value: lifecycleCounts.draft, icon: PenLine },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className={styles.summaryCell}>
            <div className={styles.summaryLabelWrap}>
              <span className={styles.summaryIcon} aria-hidden="true">
                <Icon size={15} strokeWidth={1.7} />
              </span>
              <span className={styles.summaryLabel}>{label}</span>
            </div>
            <span className={styles.summaryValue}>{value === null ? '—' : value}</span>
          </div>
        ))}
      </section>

      <section className={styles.surface} aria-label="Collections workspace">
        <div className={styles.tabsRow}>
          <div className={styles.tabs} role="tablist" aria-label="Filter collections by status">
            {COLLECTION_TABS.map((tab) => {
              const tabCount =
                tab.value === ''
                  ? lifecycleCounts.total
                  : tab.value === 'active'
                    ? lifecycleCounts.active
                    : tab.value === 'draft'
                      ? lifecycleCounts.draft
                      : lifecycleCounts.archived;
              const active = statusTab === tab.value;
              return (
                <button
                  key={tab.value || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`${styles.tabBtn} ${active ? styles.tabBtnActive : ''}`}
                  onClick={() => setStatusTab(tab.value)}
                >
                  <span>{tab.label}</span>
                  <span className={styles.tabCount}>{tabCount === null ? '—' : tabCount}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.toolbar}>
          <div className={styles.searchWrap}>
            <Search size={15} strokeWidth={1.75} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              aria-label="Search collections"
              placeholder="Search collections…"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            {searchInput ? (
              <button
                type="button"
                className={styles.searchClearBtn}
                aria-label="Clear search"
                onClick={() => setSearchInput('')}
              >
                <X size={14} strokeWidth={1.8} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className={styles.toolbarControls}>
            <select
              className={styles.sortSelect}
              aria-label="Sort collections"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {`Sort: ${opt.label}`}
                </option>
              ))}
            </select>

            {isFiltered ? (
              <button type="button" className={styles.clearBtn} onClick={clearFilters}>
                Clear filters
              </button>
            ) : null}

            <span className={styles.resultCount} aria-live="polite">
              {!loading && !error
                ? `${filteredCollections.length} ${filteredCollections.length === 1 ? 'collection' : 'collections'}`
                : '—'}
            </span>

            <div className={styles.viewSwitcher} role="group" aria-label="View mode">
              <button
                type="button"
                className={`${styles.viewBtn} ${viewMode === 'grid' ? styles.viewBtnActive : ''}`}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                onClick={() => handleViewChange('grid')}
              >
                <LayoutGrid size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>Grid</span>
              </button>
              <button
                type="button"
                className={`${styles.viewBtn} ${viewMode === 'list' ? styles.viewBtnActive : ''}`}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                onClick={() => handleViewChange('list')}
              >
                <List size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>List</span>
              </button>
            </div>
          </div>
        </div>

        <div className={viewMode === 'grid' ? styles.galleryBody : undefined}>
          {loading ? (
            <div
              className={styles.galleryGrid}
              role="status"
              aria-label="Loading collections"
              style={viewMode === 'list' ? { padding: '1.25rem' } : undefined}
            >
              {Array.from({ length: 4 }, (_, idx) => (
                <div key={idx} className={styles.skeletonCard} aria-hidden="true">
                  <div className={styles.skeletonMedia} />
                  <div className={styles.skeletonBody}>
                    <div className={styles.skeletonLine} />
                    <div className={`${styles.skeletonLine} ${styles.skeletonLineShort}`} />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {!loading && error ? (
            <ErrorState
              title="Collections are temporarily unavailable"
              message={error}
              onRetry={reloadAll}
            />
          ) : null}

          {!loading && !error && collections.length === 0 ? (
            <EmptyState
              title="Create your first collection."
              description="Bring your jewellery pieces together into beautifully curated edits."
              action={
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => setCreateOpen(true)}
                >
                  <Plus size={16} strokeWidth={1.85} aria-hidden="true" />
                  <span>Create collection</span>
                </button>
              }
            />
          ) : null}

          {!loading && !error && collections.length > 0 && filteredCollections.length === 0 ? (
            <EmptyState
              title="No collections match your search"
              description="Try another name or clear your current filters."
              action={
                <button type="button" className={styles.secondaryBtn} onClick={clearFilters}>
                  Clear filters
                </button>
              }
            />
          ) : null}

          {!loading && !error && filteredCollections.length > 0 && viewMode === 'grid' ? (
            <div className={styles.galleryGrid}>
              {filteredCollections.map((col) => {
                const cover = resolveCollectionCover(col, failedUrls);
                const pieceCount = resolveCollectionPieceCount(col, counts);
                const statusMeta = STATUS_META[col.status] || {
                  label: col.status || 'Unknown',
                  tone: 'archived',
                };

                return (
                  <article key={col.id || col.slug} className={styles.card}>
                    <div className={styles.cardCoverWrap}>
                      <a
                        href={`#${col.slug}`}
                        className={styles.cardCoverLink}
                        aria-label={`Manage ${col.name}`}
                        onClick={(event) => {
                          event.preventDefault();
                          openWorkspace(col);
                        }}
                      >
                        {cover ? (
                          <img
                            src={cover.url}
                            alt={cover.alt}
                            loading="lazy"
                            decoding="async"
                            className={styles.cardCoverImg}
                            onError={() => markFailedUrl(cover.url)}
                          />
                        ) : (
                          <div className={styles.cardFallback}>
                            <Layers size={20} strokeWidth={1.4} aria-hidden="true" />
                            <span>No cover image</span>
                          </div>
                        )}
                      </a>

                      <div className={styles.cardOverlay}>
                        <span className={styles.statusPill}>
                          <span
                            className={`${styles.statusDot} ${
                              statusMeta.tone === 'success'
                                ? styles.statusDotSuccess
                                : statusMeta.tone === 'draft'
                                  ? styles.statusDotDraft
                                  : styles.statusDotArchived
                            }`}
                            aria-hidden="true"
                          />
                          <span>{statusMeta.label}</span>
                        </span>
                        <CollectionActionMenu
                          collection={col}
                          onEdit={(item) => openWorkspace(item)}
                          onManageProducts={(item) => openWorkspace(item, 'products')}
                          onCopyLink={handleCopyLink}
                          onArchive={setArchiveTarget}
                        />
                      </div>
                    </div>

                    <div className={styles.cardBody}>
                      <a
                        href={`#${col.slug}`}
                        className={styles.cardTitleLink}
                        onClick={(event) => {
                          event.preventDefault();
                          openWorkspace(col);
                        }}
                      >
                        <h2 className={styles.cardTitle}>{col.name}</h2>
                      </a>
                      <p className={styles.cardDesc}>
                        {col.description || 'Curated edit of AYRA jewellery pieces.'}
                      </p>

                      <div className={styles.cardFooter}>
                        <span className={styles.pieceCount}>
                          {formatPieceCountLabel(pieceCount)}
                        </span>
                        <button
                          type="button"
                          className={styles.manageLink}
                          onClick={() => openWorkspace(col)}
                        >
                          <span>Manage collection</span>
                          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}

          {!loading && !error && filteredCollections.length > 0 && viewMode === 'list' ? (
            <div
              className={styles.tableScroll}
              tabIndex={0}
              role="region"
              aria-label="Collections list"
            >
              <table className={styles.listTable}>
                <thead>
                  <tr>
                    <th scope="col">Collection</th>
                    <th scope="col">Pieces</th>
                    <th scope="col">Status</th>
                    <th scope="col">Last updated</th>
                    <th scope="col" style={{ textAlign: 'right' }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCollections.map((col) => {
                    const cover = resolveCollectionCover(col, failedUrls);
                    const pieceCount = resolveCollectionPieceCount(col, counts);
                    const statusMeta = STATUS_META[col.status] || {
                      label: col.status || 'Unknown',
                      tone: 'archived',
                    };

                    return (
                      <tr key={col.id || col.slug}>
                        <td>
                          <div className={styles.listColCell}>
                            <div className={styles.listThumb}>
                              {cover ? (
                                <img
                                  src={cover.url}
                                  alt=""
                                  loading="lazy"
                                  onError={() => markFailedUrl(cover.url)}
                                />
                              ) : (
                                <Layers size={16} strokeWidth={1.4} aria-hidden="true" />
                              )}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <a
                                href={`#${col.slug}`}
                                className={styles.listNameLink}
                                onClick={(event) => {
                                  event.preventDefault();
                                  openWorkspace(col);
                                }}
                              >
                                {col.name}
                              </a>
                              {col.description ? (
                                <div className={styles.listDesc}>{col.description}</div>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="tabular">{formatPieceCountLabel(pieceCount)}</td>
                        <td>
                          <span className={styles.statusPill}>
                            <span
                              className={`${styles.statusDot} ${
                                statusMeta.tone === 'success'
                                  ? styles.statusDotSuccess
                                  : statusMeta.tone === 'draft'
                                    ? styles.statusDotDraft
                                    : styles.statusDotArchived
                              }`}
                              aria-hidden="true"
                            />
                            <span>{statusMeta.label}</span>
                          </span>
                        </td>
                        <td className="tabular" style={{ color: 'var(--color-text-secondary)' }}>
                          {formatCollectionUpdated(col.updatedAt)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className={styles.listActions}>
                            <button
                              type="button"
                              className={styles.manageLink}
                              onClick={() => openWorkspace(col)}
                            >
                              <span>Manage</span>
                              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <CollectionActionMenu
                              collection={col}
                              surfaceTrigger
                              onEdit={(item) => openWorkspace(item)}
                              onManageProducts={(item) => openWorkspace(item, 'products')}
                              onCopyLink={handleCopyLink}
                              onArchive={setArchiveTarget}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </section>

      {createOpen ? (
        <CreateCollectionDrawer
          adapter={adapter}
          onClose={() => setCreateOpen(false)}
          onCreated={(created, meta) => {
            setCreateOpen(false);
            setNotice({
              tone: meta?.partialWarning
                ? 'warning'
                : meta?.isPreviewMutation
                  ? 'warning'
                  : 'success',
              text: meta?.partialWarning
                ? meta.partialWarning
                : meta?.isPreviewMutation
                  ? `Preview Action: Created collection "${created.name}".`
                  : `Created collection "${created.name}".`,
            });
            reloadAll();
            if (created?.slug) {
              openWorkspace(created);
            }
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive "${archiveTarget?.name || ''}"?`}
        message="Archiving hides this collection from your storefront while preserving catalogue history. Collections still referenced by active or draft products cannot be archived."
        confirmLabel={adapter.isPreview ? 'Archive collection (Preview)' : 'Archive collection'}
        confirmTone="danger"
        onCancel={() => {
          if (!archiving) setArchiveTarget(null);
        }}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
