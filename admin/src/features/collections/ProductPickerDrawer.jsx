import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Gem, Search, X } from 'lucide-react';

import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState } from '../../components/ui/StateBlocks.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { formatInrRangeFromPaise, isSafeRenderableImageUrl } from '../../utils/formatters.js';

import { STATUS_META } from './collectionAtelierUtils.js';
import styles from './CollectionsPage.module.css';

export default function ProductPickerDrawer({
  collection,
  existingProductIds,
  adapter,
  onClose,
  onAdded,
}) {
  const titleId = useId();
  const drawerRef = useRef(null);
  const previousFocusRef = useRef(null);

  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const allowMultiSelect = Boolean(
    adapter?.isPreview || typeof adapter?.updateCollectionProducts === 'function',
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(q.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [q]);

  const fetchProducts = useCallback(
    (signal) =>
      adapter.listProducts(
        { q: debouncedQ, status: statusFilter, page: 1, pageSize: 24 },
        { signal },
      ),
    [adapter, debouncedQ, statusFilter],
  );

  const {
    data: result,
    loading,
    error,
    reload: loadProducts,
  } = useAsyncResource(fetchProducts, { items: [] });

  const items = useMemo(() => (Array.isArray(result?.items) ? result.items : []), [result]);

  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      drawerRef.current?.querySelector('input, button')?.focus();
    }, 0);

    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [submitting, onClose]);

  if (!collection) return null;

  const toggleProduct = (productId) => {
    if (existingProductIds.has(productId)) return;
    setSubmitError('');
    setSelectedIds((prev) => {
      if (!allowMultiSelect) {
        return prev.includes(productId) ? [] : [productId];
      }
      return prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId];
    });
  };

  const handleConfirm = async () => {
    if (!selectedIds.length || submitting) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      if (typeof adapter.updateCollectionProducts === 'function') {
        await adapter.updateCollectionProducts(collection.slug, { add: selectedIds, remove: [] });
      } else {
        for (const productId of selectedIds) {
          await adapter.updateProductCollectionMembership(productId, collection.slug, {
            action: 'add',
          });
        }
      }
      onAdded?.(selectedIds.length);
    } catch (err) {
      setSubmitError(err?.message || 'Unable to add selected product to this collection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={styles.drawerBackdrop}
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <aside
        ref={drawerRef}
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className={styles.drawerHeader}>
          <div>
            <h2 id={titleId} className={styles.drawerTitle}>
              Add products to {collection.name}
            </h2>
            <p className={styles.drawerSub}>
              {allowMultiSelect
                ? 'Select pieces from your catalogue to include in this edit.'
                : 'Choose a piece to include in this edit.'}
            </p>
          </div>
          <button
            type="button"
            className={styles.drawerCloseBtn}
            onClick={() => !submitting && onClose()}
            aria-label="Close add products drawer"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.pickerSearchArea}>
          <div className={styles.searchWrap}>
            <Search size={15} strokeWidth={1.75} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              aria-label="Search products to add"
              placeholder="Search pieces by name…"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            {[
              { value: '', label: 'All pieces' },
              { value: 'active', label: 'Published' },
              { value: 'draft', label: 'Drafts' },
            ].map((opt) => (
              <button
                key={opt.value || 'all'}
                type="button"
                className={statusFilter === opt.value ? styles.primaryBtn : styles.secondaryBtn}
                style={{ minBlockSize: '1.875rem', padding: '0 0.7rem', fontSize: '0.75rem' }}
                onClick={() => setStatusFilter(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {submitError ? (
          <div style={{ padding: '0.75rem 1.375rem 0' }}>
            <NoticeBanner tone="error">{submitError}</NoticeBanner>
          </div>
        ) : null}

        <div className={styles.pickerList}>
          {loading ? <p className={styles.fieldHint}>Loading catalogue pieces…</p> : null}
          {!loading && error ? (
            <ErrorState
              title="Unable to load products"
              message={error}
              onRetry={() => loadProducts()}
            />
          ) : null}
          {!loading && !error && items.length === 0 ? (
            <EmptyState
              title="No matching pieces found"
              description="Try another search term or status filter."
            />
          ) : null}
          {!loading && !error
            ? items.map((product) => {
                const productId = product.publicId || product.id;
                const alreadyMember = existingProductIds.has(productId);
                const checked = alreadyMember || selectedIds.includes(productId);
                const primaryImage =
                  product.images?.find((img) => img.role === 'primary') || product.images?.[0];
                const renderableImg =
                  primaryImage?.url &&
                  isSafeRenderableImageUrl(primaryImage.url) &&
                  !primaryImage.url.includes('.ayra.invalid');
                const categoryLine = [product.categoryName, product.subcategoryName]
                  .filter(Boolean)
                  .join(' · ');
                const statusMeta = STATUS_META[product.status] || {
                  label: product.status || 'Unknown',
                  tone: 'archived',
                };

                return (
                  <label
                    key={productId}
                    className={`${styles.pickerRow} ${alreadyMember ? styles.pickerRowDisabled : ''}`}
                  >
                    <input
                      type={alreadyMember || allowMultiSelect ? 'checkbox' : 'radio'}
                      name={alreadyMember ? undefined : 'collection-product-pick'}
                      checked={checked}
                      disabled={alreadyMember || submitting}
                      onChange={() => toggleProduct(productId)}
                      aria-label={product.name}
                    />
                    <span className={styles.productThumb}>
                      {renderableImg ? (
                        <img
                          src={primaryImage.url}
                          alt={primaryImage.alt || product.name}
                          loading="lazy"
                        />
                      ) : (
                        <Gem size={16} strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className={styles.productName} style={{ display: 'block' }}>
                        {product.name}
                      </span>
                      <span className={styles.fieldHint}>
                        {[
                          categoryLine,
                          formatInrRangeFromPaise(product.priceFromPaise, product.priceMaxPaise),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    {alreadyMember ? (
                      <span className={styles.statusPill}>
                        <Check size={11} strokeWidth={2.2} aria-hidden="true" />
                        <span>In collection</span>
                      </span>
                    ) : (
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
                    )}
                  </label>
                );
              })
            : null}
        </div>

        <div className={styles.reassuranceNote} style={{ borderRadius: 0, borderInline: 0 }}>
          Adding pieces preserves their existing membership in other collections.
        </div>

        <div className={styles.drawerFooter}>
          <span className={styles.resultCount}>
            {selectedIds.length} {selectedIds.length === 1 ? 'piece' : 'pieces'} selected
          </span>
          <div className={styles.drawerFooterActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={!selectedIds.length || submitting}
              onClick={handleConfirm}
            >
              {submitting ? 'Adding…' : 'Add to collection'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
