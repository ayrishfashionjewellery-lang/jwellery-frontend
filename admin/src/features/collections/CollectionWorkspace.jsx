import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ExternalLink, Eye, Gem, Layers, Plus, X } from 'lucide-react';

import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import {
  formatInrRangeFromPaise,
  isSafeRenderableImageUrl,
  isValidHttpsImageUrl,
  isValidSlug,
  toKebabSlug,
} from '../../utils/formatters.js';

import {
  formatPieceCountLabel,
  getStorefrontCollectionPath,
  resolveCollectionCover,
  resolveCollectionPieceCount,
  STATUS_META,
} from './collectionAtelierUtils.js';
import styles from './CollectionsPage.module.css';
import ProductPickerDrawer from './ProductPickerDrawer.jsx';

function buildFormState(col) {
  return {
    id: col?.id || col?.slug || '',
    name: col?.name || '',
    slug: col?.slug || '',
    description: col?.description || '',
    imageUrl: col?.images?.[0]?.url || '',
    imageAlt: col?.images?.[0]?.alt || '',
    status: col?.status || 'draft',
    sortOrder: String(col?.sortOrder ?? 0),
  };
}

export default function CollectionWorkspace({
  collection,
  counts,
  adapter,
  initialFocusSection = '',
  onBack,
  onSaved,
  onArchived,
}) {
  const [form, setForm] = useState(() => buildFormState(collection));
  const [slugEdited, setSlugEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState(null);
  const [failedUrls, setFailedUrls] = useState(() => new Set());
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publicPreview, setPublicPreview] = useState(null);
  const [publicPreviewLoading, setPublicPreviewLoading] = useState(false);

  const [removingProductId, setRemovingProductId] = useState('');

  const productsHeadingRef = useRef(null);

  useEffect(() => {
    if (initialFocusSection === 'products' && productsHeadingRef.current) {
      productsHeadingRef.current.focus?.();
    }
  }, [initialFocusSection]);

  const collectionSlug = collection.slug;

  const fetchCollectionProducts = useCallback(
    async (signal) => {
      if (!collectionSlug) return { items: [], scope: 'unavailable' };
      if (typeof adapter.listCollectionProducts !== 'function') {
        return { items: [], scope: 'unavailable' };
      }
      return adapter.listCollectionProducts(collectionSlug, { signal });
    },
    [adapter, collectionSlug],
  );

  const {
    data: productsResult,
    loading: productsLoading,
    error: productsError,
    reload: loadProducts,
  } = useAsyncResource(fetchCollectionProducts, { items: [], scope: 'published' });

  const products = useMemo(
    () => (Array.isArray(productsResult?.items) ? productsResult.items : []),
    [productsResult],
  );
  const productsScope = productsResult?.scope || 'published';

  const initialForm = useMemo(() => buildFormState(collection), [collection]);
  const isDirty =
    form.name !== initialForm.name ||
    form.slug !== initialForm.slug ||
    form.description !== initialForm.description ||
    form.imageUrl !== initialForm.imageUrl ||
    form.imageAlt !== initialForm.imageAlt ||
    form.status !== initialForm.status ||
    form.sortOrder !== initialForm.sortOrder;

  useEffect(() => {
    if (!isDirty) return undefined;
    const onBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const isArchived = collection.status === 'archived';
  const statusMeta = STATUS_META[collection.status] || {
    label: collection.status || 'Unknown',
    tone: 'archived',
  };
  const storefrontPath = getStorefrontCollectionPath(collection.slug);

  const livePreviewUrl = form.imageUrl.trim();
  const coverResolution = useMemo(() => {
    if (
      livePreviewUrl &&
      isSafeRenderableImageUrl(livePreviewUrl) &&
      !livePreviewUrl.includes('.ayra.invalid') &&
      !failedUrls.has(livePreviewUrl)
    ) {
      return {
        url: livePreviewUrl,
        alt: form.imageAlt.trim() || form.name.trim() || collection.name,
      };
    }
    return resolveCollectionCover(collection, failedUrls);
  }, [livePreviewUrl, form.imageAlt, form.name, collection, failedUrls]);

  const pieceCount =
    productsScope === 'all' ||
    (productsScope === 'published' &&
      collection.status === 'active' &&
      !productsLoading &&
      !productsError)
      ? products.length
      : resolveCollectionPieceCount(collection, counts);

  const existingProductIds = useMemo(
    () => new Set(products.map((p) => p.publicId || p.id).filter(Boolean)),
    [products],
  );

  const handleBackClick = () => {
    if (isDirty) {
      setLeaveConfirmOpen(true);
      return;
    }
    onBack();
  };

  const persistCollection = async (nextStatus = form.status) => {
    if (saving || isArchived) return;
    setSaveError('');
    setNotice(null);

    const trimmedName = form.name.trim();
    const trimmedSlug = form.slug.trim();
    const trimmedUrl = form.imageUrl.trim();

    if (!trimmedName) {
      setSaveError('Collection name is required.');
      return;
    }
    if (!isValidSlug(trimmedSlug)) {
      setSaveError('URL slug must use lowercase letters, numbers, and hyphens only.');
      return;
    }
    if (trimmedUrl && !isValidHttpsImageUrl(trimmedUrl)) {
      setSaveError('Cover image URL requires HTTPS without query strings or hashes.');
      return;
    }
    const sortInt = Number(form.sortOrder);
    if (!Number.isSafeInteger(sortInt) || sortInt < 0) {
      setSaveError('Display order must be a non-negative whole number.');
      return;
    }

    try {
      setSaving(true);
      const previousImages = Array.isArray(collection.images) ? collection.images : [];
      const firstRole = previousImages[0]?.role || 'primary';
      const images = trimmedUrl
        ? [
            {
              url: trimmedUrl,
              alt: form.imageAlt.trim() || trimmedName,
              role: firstRole,
            },
            ...previousImages.slice(1),
          ]
        : previousImages.slice(1);

      const payload = {
        id: collection.id || collection.slug,
        name: trimmedName,
        slug: trimmedSlug,
        description: form.description.trim(),
        sortOrder: sortInt,
        images,
        status: nextStatus,
      };
      const res = await adapter.saveCollection(payload, {
        isNew: false,
        existingCollection: collection,
      });
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Saved changes to "${payload.name}" locally.`
          : `Saved changes to "${payload.name}".`,
      });
      onSaved?.(res.collection);
    } catch (err) {
      setSaveError(err?.message || 'Unable to save collection changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (event) => {
    event?.preventDefault?.();
    if (form.status === 'archived' && collection.status !== 'archived') {
      setArchiveConfirmOpen(true);
      return;
    }
    persistCollection(form.status);
  };

  const handleConfirmArchive = async () => {
    setArchiveConfirmOpen(false);
    try {
      const res = await adapter.archiveCollection(collection.slug || collection.id);
      onArchived?.(res.collection, res.isPreviewMutation);
    } catch (err) {
      const isGenericConflict = /Archive or move dependent catalogue records first/i.test(
        err?.message || '',
      );
      setSaveError(
        isGenericConflict
          ? `"${collection.name}" cannot be archived while active or draft products remain linked to it. Remove those pieces from the collection first.`
          : err?.message || 'Unable to archive collection.',
      );
    }
  };

  const handleOpenPreview = async () => {
    setPreviewOpen(true);
    setPublicPreview(null);
    if (typeof adapter.verifyPublicCollection === 'function' && collection.slug) {
      setPublicPreviewLoading(true);
      try {
        const res = await adapter.verifyPublicCollection(collection.slug);
        setPublicPreview(res ? { visible: true, ...res } : { visible: false });
      } catch (err) {
        setPublicPreview({ visible: false, error: err?.message });
      } finally {
        setPublicPreviewLoading(false);
      }
    }
  };

  const handleRemoveProduct = async (product) => {
    const productId = product.publicId || product.id;
    if (!productId || removingProductId || isArchived) return;
    setRemovingProductId(productId);
    setNotice(null);
    try {
      const res =
        typeof adapter.updateCollectionProducts === 'function'
          ? await adapter.updateCollectionProducts(collection.slug, {
              add: [],
              remove: [productId],
            })
          : await adapter.updateProductCollectionMembership(productId, collection.slug, {
              action: 'remove',
            });
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Removed "${product.name}" from ${collection.name}.`
          : `Removed "${product.name}" from ${collection.name}.`,
      });
      await loadProducts();
      onSaved?.(collection, { keepWorkspace: true });
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err?.message || `Unable to remove "${product.name}" from this collection.`,
      });
    } finally {
      setRemovingProductId('');
    }
  };

  const markFailedUrl = (url) => {
    if (!url) return;
    setFailedUrls((prev) => new Set(prev).add(url));
  };

  return (
    <>
      <div>
        <button type="button" className={styles.backLink} onClick={handleBackClick}>
          <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to Collections</span>
        </button>

        <header className={styles.workspaceHeader}>
          <div className={styles.workspaceIdentity}>
            <div className={styles.workspaceThumb}>
              {coverResolution ? (
                <img
                  src={coverResolution.url}
                  alt={coverResolution.alt}
                  onError={() => markFailedUrl(coverResolution.url)}
                />
              ) : (
                <Layers size={18} strokeWidth={1.4} aria-hidden="true" />
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className={styles.workspaceTitleRow}>
                <h1 className={styles.pageTitle}>{form.name.trim() || collection.name}</h1>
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
              </div>
              <p className={styles.workspaceMeta}>
                {formatPieceCountLabel(pieceCount)} · Storefront link: {storefrontPath}
              </p>
            </div>
          </div>

          <div className={styles.workspaceActions}>
            <button type="button" className={styles.secondaryBtn} onClick={handleOpenPreview}>
              <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Storefront preview</span>
            </button>
            {collection.status === 'active' ? (
              <a
                href={storefrontPath}
                target="_blank"
                rel="noreferrer"
                className={styles.secondaryBtn}
              >
                <span>View on storefront</span>
                <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
              </a>
            ) : null}
            {!isArchived ? (
              <button
                type="submit"
                form="collection-workspace-form"
                className={styles.primaryBtn}
                disabled={saving || !isDirty}
              >
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            ) : null}
          </div>
        </header>
      </div>

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      {isArchived ? (
        <NoticeBanner tone="info">
          This collection is archived and read-only. Archived collections stay hidden from the
          storefront while preserving existing catalogue history.
        </NoticeBanner>
      ) : null}

      <div className={styles.workspaceGrid}>
        <section className={styles.panelCard} aria-labelledby="col-details-heading">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="col-details-heading" className={styles.panelHeading}>
                Collection details
              </h2>
              <p className={styles.panelSub}>
                Editorial title, story, cover photography, and visibility.
              </p>
            </div>
          </div>

          <form
            id="collection-workspace-form"
            onSubmit={handleSave}
            style={{ display: 'grid', gap: '0.95rem' }}
          >
            {saveError ? <NoticeBanner tone="error">{saveError}</NoticeBanner> : null}

            <div className={styles.field}>
              <label htmlFor="ws-col-name" className={styles.fieldLabel}>
                Collection name *
              </label>
              <input
                id="ws-col-name"
                className={styles.fieldInput}
                maxLength={180}
                readOnly={isArchived}
                value={form.name}
                onChange={(event) => {
                  const name = event.target.value;
                  setForm((prev) => ({
                    ...prev,
                    name,
                    slug:
                      collection.status === 'draft' && !slugEdited ? toKebabSlug(name) : prev.slug,
                  }));
                }}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="ws-col-desc" className={styles.fieldLabel}>
                Description
              </label>
              <textarea
                id="ws-col-desc"
                className={styles.fieldTextarea}
                maxLength={2000}
                readOnly={isArchived}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="ws-col-img" className={styles.fieldLabel}>
                Cover image URL
              </label>
              <div className={styles.coverPreviewBox}>
                {coverResolution ? (
                  <img
                    src={coverResolution.url}
                    alt={coverResolution.alt}
                    onError={() => markFailedUrl(coverResolution.url)}
                  />
                ) : (
                  <div className={styles.cardFallback}>
                    <Layers size={20} strokeWidth={1.4} aria-hidden="true" />
                    <span>No cover image</span>
                  </div>
                )}
              </div>
              <input
                id="ws-col-img"
                className={styles.fieldInput}
                readOnly={isArchived}
                placeholder="https://…"
                value={form.imageUrl}
                onChange={(event) => setForm({ ...form, imageUrl: event.target.value })}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="ws-col-status" className={styles.fieldLabel}>
                Publication status
              </label>
              <select
                id="ws-col-status"
                className={styles.fieldSelect}
                disabled={isArchived}
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value })}
              >
                {collection.status === 'draft' ? <option value="draft">Draft</option> : null}
                <option value="active">Published (visible on storefront)</option>
                <option value="archived">Archived (hidden from storefront)</option>
              </select>
            </div>

            <details className={styles.advancedDetails}>
              <summary>
                <span>Advanced settings</span>
                <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
              </summary>
              <div className={styles.advancedBody}>
                <div className={styles.field}>
                  <label htmlFor="ws-col-slug" className={styles.fieldLabel}>
                    URL slug
                  </label>
                  <input
                    id="ws-col-slug"
                    className={styles.fieldInput}
                    maxLength={160}
                    readOnly={isArchived || collection.status === 'active'}
                    value={form.slug}
                    onChange={(event) => {
                      setSlugEdited(true);
                      setForm({ ...form, slug: event.target.value });
                    }}
                  />
                  <span className={styles.fieldHint}>
                    {collection.status === 'active'
                      ? 'Published collection links remain fixed so customer bookmarks continue to work.'
                      : `Storefront link: ${getStorefrontCollectionPath(form.slug)}`}
                  </span>
                </div>

                <div className={styles.field}>
                  <label htmlFor="ws-col-alt" className={styles.fieldLabel}>
                    Cover image alt text
                  </label>
                  <input
                    id="ws-col-alt"
                    className={styles.fieldInput}
                    maxLength={250}
                    readOnly={isArchived}
                    value={form.imageAlt}
                    onChange={(event) => setForm({ ...form, imageAlt: event.target.value })}
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="ws-col-order" className={styles.fieldLabel}>
                    Display order
                  </label>
                  <input
                    id="ws-col-order"
                    type="number"
                    min={0}
                    className={styles.fieldInput}
                    readOnly={isArchived}
                    value={form.sortOrder}
                    onChange={(event) => setForm({ ...form, sortOrder: event.target.value })}
                  />
                </div>
              </div>
            </details>
          </form>
        </section>

        <section className={styles.panelCard} aria-labelledby="col-products-heading">
          <div className={styles.panelHeader}>
            <div>
              <h2
                ref={productsHeadingRef}
                tabIndex={-1}
                id="col-products-heading"
                className={styles.panelHeading}
              >
                Products in this collection
              </h2>
              <p className={styles.panelSub}>
                {formatPieceCountLabel(pieceCount)} curated in {collection.name}
              </p>
            </div>
            {!isArchived ? (
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => setPickerOpen(true)}
              >
                <Plus size={15} strokeWidth={1.85} aria-hidden="true" />
                <span>Add products</span>
              </button>
            ) : null}
          </div>

          <div className={styles.reassuranceNote}>
            Removing a piece from this collection only unlinks it here — the product remains safely
            in your main catalogue.
          </div>

          {productsScope === 'draft-unavailable' ? (
            <EmptyState
              title="Draft collection pieces need publishing or backend collection view"
              description="Live storefront filters only expose published products in published collections. You can still add pieces here or publish this collection to manage its live lineup."
            />
          ) : productsLoading ? (
            <LoadingState variant="table" rows={4} label="Loading products in this collection…" />
          ) : productsError ? (
            <ErrorState
              title="Unable to load collection pieces"
              message={productsError}
              onRetry={() => loadProducts()}
            />
          ) : products.length === 0 ? (
            <EmptyState
              title="No pieces in this collection yet"
              description="Add jewellery pieces to curate this collection."
              action={
                !isArchived ? (
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={() => setPickerOpen(true)}
                  >
                    <Plus size={15} strokeWidth={1.85} aria-hidden="true" />
                    <span>Add products</span>
                  </button>
                ) : null
              }
            />
          ) : (
            <div className={styles.productRows}>
              {products.map((product) => {
                const productId = product.publicId || product.id;
                const primaryImage =
                  product.images?.find((img) => img.role === 'primary') || product.images?.[0];
                const renderableImg =
                  primaryImage?.url &&
                  isSafeRenderableImageUrl(primaryImage.url) &&
                  !primaryImage.url.includes('.ayra.invalid') &&
                  !failedUrls.has(primaryImage.url);
                const categoryLine = [product.categoryName, product.subcategoryName]
                  .filter(Boolean)
                  .join(' · ');
                const prodStatus = STATUS_META[product.status] || {
                  label: product.status || 'Unknown',
                  tone: 'archived',
                };

                return (
                  <div key={productId} className={styles.productRow}>
                    <div className={styles.productThumb}>
                      {renderableImg ? (
                        <img
                          src={primaryImage.url}
                          alt={primaryImage.alt || product.name}
                          loading="lazy"
                          onError={() => markFailedUrl(primaryImage.url)}
                        />
                      ) : (
                        <Gem size={16} strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </div>

                    <div className={styles.productName}>{product.name}</div>
                    <div className={styles.productCategory}>
                      {categoryLine || 'Catalogue piece'}
                    </div>
                    <div className={styles.productPrice}>
                      {Number.isSafeInteger(product.priceFromPaise)
                        ? formatInrRangeFromPaise(product.priceFromPaise, product.priceMaxPaise)
                        : 'Price in variants'}
                    </div>

                    <span className={styles.statusPill}>
                      <span
                        className={`${styles.statusDot} ${
                          prodStatus.tone === 'success'
                            ? styles.statusDotSuccess
                            : prodStatus.tone === 'draft'
                              ? styles.statusDotDraft
                              : styles.statusDotArchived
                        }`}
                        aria-hidden="true"
                      />
                      <span>{prodStatus.label}</span>
                    </span>

                    {!isArchived ? (
                      <button
                        type="button"
                        className={styles.removeBtn}
                        disabled={removingProductId === productId}
                        aria-label={`Remove ${product.name} from ${collection.name}`}
                        onClick={() => handleRemoveProduct(product)}
                      >
                        <X size={13} strokeWidth={1.8} aria-hidden="true" />
                        <span>{removingProductId === productId ? 'Removing…' : 'Remove'}</span>
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {pickerOpen ? (
        <ProductPickerDrawer
          collection={collection}
          existingProductIds={existingProductIds}
          adapter={adapter}
          onClose={() => setPickerOpen(false)}
          onAdded={(addedCount) => {
            setPickerOpen(false);
            setNotice({
              tone: adapter.isPreview ? 'warning' : 'success',
              text: adapter.isPreview
                ? `Preview Action: Added ${addedCount} ${addedCount === 1 ? 'piece' : 'pieces'} to ${collection.name}.`
                : `Added ${addedCount} ${addedCount === 1 ? 'piece' : 'pieces'} to ${collection.name}.`,
            });
            loadProducts();
            onSaved?.(collection, { keepWorkspace: true });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={leaveConfirmOpen}
        title="Discard unsaved changes?"
        message="You have unsaved edits on this collection. Returning to Collections now will discard them."
        confirmLabel="Discard changes"
        cancelLabel="Stay here"
        confirmTone="danger"
        onCancel={() => setLeaveConfirmOpen(false)}
        onConfirm={() => {
          setLeaveConfirmOpen(false);
          onBack();
        }}
      />

      <ConfirmDialog
        open={archiveConfirmOpen}
        title={`Archive "${collection.name}"?`}
        message="Archiving hides this collection from your storefront while preserving existing catalogue history. Collections with active or draft products cannot be archived until those pieces are unlinked."
        confirmLabel={adapter.isPreview ? 'Archive collection (Preview)' : 'Archive collection'}
        confirmTone="danger"
        onCancel={() => setArchiveConfirmOpen(false)}
        onConfirm={handleConfirmArchive}
      />

      <Modal
        open={previewOpen}
        title={`Storefront preview — ${form.name.trim() || collection.name}`}
        onClose={() => setPreviewOpen(false)}
        footer={
          <>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setPreviewOpen(false)}
            >
              Close preview
            </button>
            {collection.status === 'active' ? (
              <a
                href={storefrontPath}
                target="_blank"
                rel="noreferrer"
                className={styles.primaryBtn}
              >
                <span>Open live storefront</span>
                <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
              </a>
            ) : null}
          </>
        }
      >
        <div className={styles.previewSheet}>
          <div className={styles.previewHero}>
            {coverResolution ? (
              <img src={coverResolution.url} alt={coverResolution.alt} />
            ) : (
              <div className={styles.cardFallback}>
                <Layers size={22} strokeWidth={1.4} aria-hidden="true" />
                <span>No cover image</span>
              </div>
            )}
          </div>
          <div className={styles.previewMetaRow}>
            <span className={styles.previewEyebrow}>Ayrish Jewels Collection</span>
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
          </div>
          <h3 className={styles.previewTitle}>{form.name.trim() || collection.name}</h3>
          <p className={styles.previewDesc}>
            {form.description.trim() || 'Curated edit of Ayrish Jewels pieces.'}
          </p>

          {publicPreviewLoading ? (
            <p className={styles.fieldHint}>Checking storefront availability…</p>
          ) : publicPreview ? (
            <NoticeBanner tone={publicPreview.visible ? 'success' : 'info'}>
              {publicPreview.visible
                ? `Live on storefront (${storefrontPath}) with ${publicPreview.totalProducts} published ${publicPreview.totalProducts === 1 ? 'piece' : 'pieces'}.`
                : publicPreview.error ||
                  'Not yet visible on the public storefront until published with active pieces.'}
            </NoticeBanner>
          ) : null}

          <div className={styles.previewPiecesHead}>
            <strong>
              {publicPreview?.visible
                ? `Published pieces (${publicPreview.products.length})`
                : `Curated pieces (${products.length})`}
            </strong>
            <span className={styles.fieldHint}>{storefrontPath}</span>
          </div>
          {(publicPreview?.visible ? publicPreview.products : products).length === 0 ? (
            <p className={styles.fieldHint}>No pieces currently visible in this collection.</p>
          ) : (
            <div className={styles.previewGrid}>
              {(publicPreview?.visible ? publicPreview.products : products).slice(0, 6).map((p) => {
                const img = p.images?.find((i) => i.role === 'primary') || p.images?.[0];
                const safeImg =
                  img?.url &&
                  isSafeRenderableImageUrl(img.url) &&
                  !img.url.includes('.ayra.invalid');
                return (
                  <div key={p.publicId || p.id} className={styles.previewPieceCard}>
                    <div className={styles.previewPieceThumb}>
                      {safeImg ? (
                        <img src={img.url} alt={img.alt || p.name} />
                      ) : (
                        <Gem size={16} strokeWidth={1.4} aria-hidden="true" />
                      )}
                    </div>
                    <div className={styles.previewPieceName}>{p.name}</div>
                    <div className={styles.fieldHint}>
                      {formatInrRangeFromPaise(p.priceFromPaise, p.priceMaxPaise)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
