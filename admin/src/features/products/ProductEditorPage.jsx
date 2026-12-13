import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowDown, ArrowUp, Plus, Star, Trash2 } from 'lucide-react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';
import {
  formatInrFromPaise,
  formatInrRangeFromPaise,
  isSafeRenderableImageUrl,
  isValidHttpsImageUrl,
  isValidSlug,
  isValidStableId,
  mapValidationDetails,
  toKebabSlug,
} from '../../utils/formatters.js';

import VariantEditorModal from './VariantEditorModal.jsx';

const EMPTY_PRODUCT = {
  publicId: '',
  slug: '',
  name: '',
  description: '',
  categoryId: '',
  subcategoryId: '',
  collectionIds: [],
  tags: [],
  baseMaterial: '',
  finish: '',
  plating: '',
  decorativeStones: [],
  images: [],
  status: 'draft',
  featured: false,
  newArrival: false,
  bestsellerRank: '',
  verifiedSpec: false,
  specificationsVerified: false,
};

export default function ProductEditorPage() {
  const { id } = useParams();
  const isNew = !id;
  const adapter = useCatalogueAdapter();
  const navigate = useNavigate();
  const adminPath = useAdminPath();

  const [tab, setTab] = useState('basic'); // basic | materials | media | variants
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [variants, setVariants] = useState([]);
  const [categories, setCategories] = useState([]);
  const [collections, setCollections] = useState([]);
  const [tagsInput, setTagsInput] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(!isNew);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [publicCheck, setPublicCheck] = useState(null);
  const [persistedProduct, setPersistedProduct] = useState(null);
  const [failedPreviewUrls, setFailedPreviewUrls] = useState(() => new Set());
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [isNewVariant, setIsNewVariant] = useState(false);
  const [editingVariant, setEditingVariant] = useState(null);
  const bypassBlockerRef = useRef(false);
  const tabKeys = ['basic', 'materials', 'media', 'variants'];

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !bypassBlockerRef.current && dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    document.title = adminPageTitle(isNew ? 'Create Product' : `Edit ${form.name || id}`);
  }, [isNew, form.name, id]);

  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const [cats, cols] = await Promise.all([
          adapter.listCategories({}, { signal }),
          adapter.listCollections({}, { signal }),
        ]);
        if (signal.aborted) return;
        setCategories(cats);
        setCollections(cols);

        if (isNew) {
          const defaultRoot = cats.find((c) => !c.parentId && c.status !== 'archived')?.id || '';
          setPersistedProduct(null);
          setForm({ ...EMPTY_PRODUCT, categoryId: defaultRoot });
          setTagsInput('');
          setVariants([]);
          setSlugManuallyEdited(false);
        } else {
          const data = await adapter.getProduct(id, { signal });
          if (signal.aborted) return;
          const loaded = {
            ...EMPTY_PRODUCT,
            ...data.product,
            bestsellerRank: data.product.bestsellerRank ?? '',
            specificationsVerified: Boolean(
              data.product.specificationsVerified ?? data.product.verifiedSpec,
            ),
            verifiedSpec: Boolean(data.product.specificationsVerified ?? data.product.verifiedSpec),
          };
          setPersistedProduct(loaded);
          setForm(loaded);
          setTagsInput((data.product.tags || []).join(', '));
          setVariants(data.variants || []);
          setSlugManuallyEdited(true);
        }
        setPublicCheck(null);
        setDirty(false);
        bypassBlockerRef.current = false;
        setErrors({});
      } catch (err) {
        if (!signal.aborted && err?.name !== 'AbortError') {
          setLoadError(err?.message || 'Unable to load product editor.');
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    load();
    return () => {
      controller.abort();
    };
  }, [adapter, id, isNew, retryNonce]);

  const reloadVariantsOnly = async () => {
    if (isNew) return;
    try {
      const data = await adapter.getProduct(id);
      setVariants(data.variants || []);
    } catch {
      // Keep existing variants list if refresh fails
    }
  };

  const rootCategories = categories.filter((c) => !c.parentId);
  const scopedSubcategories = categories.filter((c) => c.parentId === form.categoryId);

  const updateField = (key, value) => {
    setDirty(true);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const priceBounds = useMemo(() => {
    if (!variants.length) return { min: null, max: null };
    const prices = variants.map((v) => v.pricePaise).filter(Number.isSafeInteger);
    if (!prices.length) return { min: null, max: null };
    return { min: Math.min(...prices), max: Math.max(...prices) };
  }, [variants]);

  const validateForm = () => {
    const next = {};
    if (!form.name.trim()) next.name = 'Product name is required (1–180 chars).';
    if (!form.slug.trim() || !isValidSlug(form.slug.trim())) {
      next.slug = 'URL slug must use lowercase letters, numbers, and hyphens only.';
    }
    if (isNew && form.publicId.trim() && !isValidStableId(form.publicId.trim())) {
      next.publicId = 'Product identifier must use lowercase letters, numbers, and hyphens.';
    }
    if (!form.categoryId) next.categoryId = 'Select a primary category.';
    if (!form.description.trim()) {
      next.description = 'Product description is required (max 8,000 chars).';
    }

    if (form.bestsellerRank !== '' && form.bestsellerRank !== null) {
      const rank = Number(form.bestsellerRank);
      if (!Number.isSafeInteger(rank) || rank < 1) {
        next.bestsellerRank = 'Bestseller rank must be a positive integer.';
      }
    }

    const hasSpecEvidence = Boolean(
      form.baseMaterial?.trim() ||
      form.plating?.trim() ||
      form.decorativeStones.some((s) => s.label?.trim()),
    );
    if (form.specificationsVerified && !hasSpecEvidence) {
      next.specificationsVerified =
        'Provide a base material, plating, or decorative stone before verifying specifications.';
    }

    let primaryCount = 0;
    form.images.forEach((img, idx) => {
      if (!isValidHttpsImageUrl(img.url)) {
        next[`image_url_${idx}`] =
          `Image #${idx + 1}: Credential-free HTTPS URL without query strings or hashes required.`;
      }
      if (!img.alt?.trim()) {
        next[`image_alt_${idx}`] = `Image #${idx + 1}: Descriptive alt text is required.`;
      }
      if (img.role === 'primary') primaryCount += 1;
    });
    if (primaryCount > 1) {
      next.images = 'Select at most one image with the Primary role.';
    }

    form.decorativeStones.forEach((stone, idx) => {
      if (!stone.label?.trim()) {
        next[`stone_label_${idx}`] = `Stone #${idx + 1}: Label is required.`;
      }
    });

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const executeSave = async (targetStatus) => {
    if (saving) return;
    setNotice(null);
    if (!validateForm()) {
      return;
    }

    try {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 40);

      if (parsedTags.some((t) => t.length > 80)) {
        setNotice({ tone: 'error', text: 'Each tag must be at most 80 characters.' });
        return;
      }

      setSaving(true);
      const nextVerified = Boolean(form.specificationsVerified ?? form.verifiedSpec);
      const nextStatus = targetStatus || form.status;

      const persistedRank = Number.isSafeInteger(persistedProduct?.bestsellerRank)
        ? persistedProduct.bestsellerRank
        : null;
      const nextRank =
        form.bestsellerRank === '' || form.bestsellerRank === null
          ? !isNew && persistedRank !== null
            ? null
            : undefined
          : !isNew && Number(form.bestsellerRank) === persistedRank
            ? undefined
            : Number(form.bestsellerRank);

      const payload = {
        ...form,
        publicId: form.publicId.trim() || (isNew && adapter.isPreview ? form.slug.trim() : ''),
        slug: form.slug.trim(),
        name: form.name.trim(),
        description: form.description.trim(),
        tags: parsedTags,
        specificationsVerified: nextVerified,
        verifiedSpec: nextVerified,
        ...(nextRank !== undefined ? { bestsellerRank: nextRank } : {}),
        status: nextStatus,
      };
      if (nextRank === undefined) {
        delete payload.bestsellerRank;
      }

      const res = await adapter.saveProduct(payload, {
        isNew,
        existingProduct: persistedProduct,
      });
      bypassBlockerRef.current = true;
      setDirty(false);
      const savedProduct = {
        ...EMPTY_PRODUCT,
        ...res.product,
        bestsellerRank: res.product?.bestsellerRank ?? '',
        specificationsVerified: Boolean(
          res.product?.specificationsVerified ?? res.product?.verifiedSpec,
        ),
        verifiedSpec: Boolean(res.product?.specificationsVerified ?? res.product?.verifiedSpec),
      };
      setPersistedProduct(savedProduct);
      setForm(savedProduct);
      setErrors({});
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Validated cleanly and updated in local preview memory (${savedProduct.status}).`
          : `Saved "${savedProduct.name}" (${savedProduct.status}).`,
      });
      const savedId = savedProduct.publicId || savedProduct.id;
      if (isNew && savedId) {
        navigate(adminPath(`/products/${savedId}`), { replace: true });
      } else {
        bypassBlockerRef.current = false;
      }
    } catch (err) {
      const serverFieldErrors = mapValidationDetails(err?.details);
      if (Object.keys(serverFieldErrors).length > 0) {
        setErrors(serverFieldErrors);
      }
      setNotice({
        tone: 'error',
        text: err?.message || 'Unable to save product.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (targetStatus) => {
    const nextStatus = targetStatus || form.status;
    if (nextStatus === 'archived' && persistedProduct?.status !== 'archived' && !isNew) {
      setArchiveConfirmOpen(true);
      return;
    }
    executeSave(nextStatus);
  };

  const handleConfirmArchive = async () => {
    setArchiveConfirmOpen(false);
    if (isNew || !persistedProduct) return;
    setSaving(true);
    setNotice(null);
    try {
      const targetId = persistedProduct.publicId || persistedProduct.id;
      const res = await adapter.archiveProduct(targetId);
      const archived = {
        ...EMPTY_PRODUCT,
        ...res.product,
        bestsellerRank: res.product?.bestsellerRank ?? '',
        specificationsVerified: Boolean(
          res.product?.specificationsVerified ?? res.product?.verifiedSpec,
        ),
        verifiedSpec: Boolean(res.product?.specificationsVerified ?? res.product?.verifiedSpec),
      };
      bypassBlockerRef.current = true;
      setDirty(false);
      setPersistedProduct(archived);
      setForm(archived);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Archived "${archived.name}" locally.`
          : `Archived "${archived.name}". It is now hidden from the storefront.`,
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to archive product.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCheckPublicStorefront = async () => {
    if (!form.slug || typeof adapter.verifyPublicProduct !== 'function') return;
    try {
      const live = await adapter.verifyPublicProduct(form.slug.trim());
      const publicPrice =
        live?.product?.priceFromPaise ??
        live?.product?.minPricePaise ??
        live?.product?.pricePaise ??
        live?.product?.variants?.[0]?.pricePaise ??
        live?.variants?.[0]?.pricePaise ??
        null;
      setPublicCheck(
        live?.product
          ? { visible: true, name: live.product.name, pricePaise: publicPrice }
          : { visible: false },
      );
    } catch (err) {
      setPublicCheck({ visible: false, error: err?.message });
    }
  };

  const handleCancelClick = () => {
    if (dirty) {
      setCancelConfirmOpen(true);
    } else {
      navigate(adminPath('/products'));
    }
  };

  const toggleCollection = (colId) => {
    setDirty(true);
    setForm((prev) => {
      const exists = prev.collectionIds.includes(colId);
      const next = exists
        ? prev.collectionIds.filter((c) => c !== colId)
        : prev.collectionIds.length < 24
          ? [...prev.collectionIds, colId]
          : prev.collectionIds;
      return { ...prev, collectionIds: next };
    });
  };

  const addStone = () => {
    if (form.decorativeStones.length >= 16) return;
    updateField('decorativeStones', [
      ...form.decorativeStones,
      { label: '', color: '', shape: '', setting: '' },
    ]);
  };

  const addImageRow = () => {
    if (form.images.length >= 24) return;
    updateField('images', [
      ...form.images,
      { url: '', alt: '', role: form.images.length === 0 ? 'primary' : 'alternate' },
    ]);
  };

  const moveImage = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= form.images.length) return;
    const copy = [...form.images];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    updateField('images', copy);
  };

  const promoteImageToPrimary = (index) => {
    const copy = form.images.map((img, idx) => {
      if (idx === index) return { ...img, role: 'primary' };
      if (img.role === 'primary') return { ...img, role: 'alternate' };
      return img;
    });
    const [promoted] = copy.splice(index, 1);
    copy.unshift(promoted);
    updateField('images', copy);
  };

  if (loading) return <LoadingState variant="detail" label="Loading product details…" />;
  if (loadError) {
    return <ErrorState message={loadError} onRetry={() => setRetryNonce((n) => n + 1)} />;
  }

  const isArchived = persistedProduct?.status === 'archived';
  const isPublished = persistedProduct?.status === 'active';

  const readinessItems = [
    {
      label: 'Name, URL slug, description & category',
      ready: Boolean(
        form.name.trim() && form.slug.trim() && form.description.trim() && form.categoryId,
      ),
    },
    {
      label: 'Primary product image',
      ready: form.images.some((img) => img.role === 'primary' && isValidHttpsImageUrl(img.url)),
    },
    {
      label: 'At least one active priced variant',
      ready: variants.some((v) => v.status === 'active'),
    },
    {
      label: 'Materials & stones attested (optional)',
      ready: Boolean(form.specificationsVerified),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={isNew ? 'Catalogue · New Product' : 'Catalogue · Edit Product'}
        title={isNew ? 'New Jewellery Piece' : form.name || form.publicId}
        description="Manage product details, taxonomy, materials, photography, variants, and storefront publication."
        actions={
          <div className={ui.rowActions}>
            <button type="button" className={ui.btnSecondary} onClick={handleCancelClick}>
              Cancel
            </button>
            {!isArchived ? (
              <>
                {!isNew ? (
                  <button
                    type="button"
                    className={ui.btnSecondary}
                    disabled={saving}
                    onClick={() => setArchiveConfirmOpen(true)}
                  >
                    <Archive size={14} strokeWidth={1.7} aria-hidden="true" />
                    <span>Archive</span>
                  </button>
                ) : null}
                {form.status === 'draft' ? (
                  <button
                    type="button"
                    className={ui.btnSecondary}
                    disabled={saving}
                    onClick={() => handleSave('draft')}
                  >
                    {adapter.isPreview ? 'Save Draft (Preview)' : 'Save Draft'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={ui.btn}
                  disabled={saving}
                  onClick={() => handleSave(form.status === 'draft' ? 'active' : form.status)}
                >
                  {isNew
                    ? adapter.isPreview
                      ? 'Save & Preview Active'
                      : 'Create & Publish'
                    : form.status === 'draft'
                      ? adapter.isPreview
                        ? 'Save & Preview Active'
                        : 'Save & Publish'
                      : 'Save Changes'}
                </button>
              </>
            ) : null}
          </div>
        }
      />

      {isArchived ? (
        <NoticeBanner tone="warning" title="Archived Record (Read-Only)">
          Archived products are hidden from the storefront and cannot be edited.
        </NoticeBanner>
      ) : null}

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      {Object.keys(errors).length > 0 ? (
        <NoticeBanner tone="error" title="Please check highlighted fields">
          {Object.values(errors).join(' · ')}
        </NoticeBanner>
      ) : null}

      <div
        className={ui.tabs}
        role="tablist"
        aria-label="Product editor sections"
        onKeyDown={(e) => {
          const idx = tabKeys.indexOf(tab);
          if (idx < 0) return;
          let nextIdx = null;
          if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabKeys.length;
          else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabKeys.length) % tabKeys.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = tabKeys.length - 1;
          if (nextIdx !== null) {
            e.preventDefault();
            const nextKey = tabKeys[nextIdx];
            setTab(nextKey);
            document.getElementById(`ed-tab-${nextKey}`)?.focus();
          }
        }}
      >
        {[
          ['basic', 'Basic Info'],
          ['materials', 'Materials & Stones'],
          ['media', `Photography (${form.images.length})`],
          ['variants', `Variants & Stock (${variants.length})`],
        ].map(([key, label]) => (
          <button
            key={key}
            id={`ed-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-controls={`ed-panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            className={`${ui.tabBtn} ${tab === key ? ui.tabBtnActive : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={ui.split2}>
        <div role="tabpanel" id={`ed-panel-${tab}`} aria-labelledby={`ed-tab-${tab}`} tabIndex={0}>
          {tab === 'basic' ? (
            <section className={ui.panel}>
              <div className={ui.panelHead}>
                <h2 className={ui.panelTitle}>Basic Information &amp; Taxonomy</h2>
                <Badge tone="neutral">Required fields *</Badge>
              </div>
              <div className={`${ui.panelBody} ${ui.grid2}`}>
                <div className={ui.field}>
                  <label htmlFor="ed-name">
                    Product Name <span className={ui.req}>*</span>
                  </label>
                  <input
                    id="ed-name"
                    className={`${ui.input} ${errors.name ? ui.inputError : ''}`}
                    readOnly={isArchived}
                    value={form.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setDirty(true);
                      setForm((prev) => ({
                        ...prev,
                        name: nextName,
                        slug: isNew && !slugManuallyEdited ? toKebabSlug(nextName) : prev.slug,
                      }));
                    }}
                    maxLength={180}
                  />
                  {errors.name ? <span className={ui.fieldError}>{errors.name}</span> : null}
                </div>

                <div className={ui.field}>
                  <label htmlFor="ed-slug">
                    URL Slug <span className={ui.req}>*</span>
                  </label>
                  <div className={ui.inlineInputRow}>
                    <input
                      id="ed-slug"
                      className={`${ui.input} ${errors.slug ? ui.inputError : ''}`}
                      value={form.slug}
                      readOnly={isPublished || isArchived}
                      onChange={(e) => {
                        setSlugManuallyEdited(true);
                        updateField('slug', e.target.value);
                      }}
                    />
                    <button
                      type="button"
                      className={`${ui.btnSecondary} ${ui.btnSm}`}
                      disabled={isPublished || isArchived}
                      onClick={() => {
                        const derived = toKebabSlug(form.name);
                        setSlugManuallyEdited(true);
                        updateField('slug', derived);
                      }}
                    >
                      Auto-fill
                    </button>
                  </div>
                  {errors.slug ? (
                    <span className={ui.fieldError}>{errors.slug}</span>
                  ) : isPublished ? (
                    <span className={ui.hint}>
                      Published slugs stay locked so existing storefront links keep working.
                    </span>
                  ) : null}
                </div>

                <div className={ui.field}>
                  <label htmlFor="ed-category">
                    Category <span className={ui.req}>*</span>
                  </label>
                  <select
                    id="ed-category"
                    className={ui.select}
                    disabled={isArchived}
                    value={form.categoryId}
                    onChange={(e) => {
                      updateField('categoryId', e.target.value);
                      updateField('subcategoryId', '');
                    }}
                  >
                    <option value="">Select category…</option>
                    {rootCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {errors.categoryId ? (
                    <span className={ui.fieldError}>{errors.categoryId}</span>
                  ) : null}
                </div>

                <div className={ui.field}>
                  <label htmlFor="ed-subcategory">Subcategory</label>
                  <select
                    id="ed-subcategory"
                    className={ui.select}
                    value={form.subcategoryId || ''}
                    disabled={isArchived || !scopedSubcategories.length}
                    onChange={(e) => updateField('subcategoryId', e.target.value)}
                  >
                    <option value="">Optional — None</option>
                    {scopedSubcategories.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ed-description">
                    Product Description <span className={ui.req}>*</span>
                  </label>
                  <textarea
                    id="ed-description"
                    className={`${ui.textarea} ${errors.description ? ui.inputError : ''}`}
                    readOnly={isArchived}
                    value={form.description}
                    onChange={(e) => updateField('description', e.target.value)}
                    maxLength={8000}
                  />
                  {errors.description ? (
                    <span className={ui.fieldError}>{errors.description}</span>
                  ) : (
                    <span className={ui.hint}>
                      Storefront editorial description (up to 8,000 characters).
                    </span>
                  )}
                </div>

                <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ed-tags">Tags (comma-separated, up to 40)</label>
                  <input
                    id="ed-tags"
                    className={ui.input}
                    readOnly={isArchived}
                    value={tagsInput}
                    onChange={(e) => {
                      setDirty(true);
                      setTagsInput(e.target.value);
                    }}
                    placeholder="solitaire, everyday, gold-tone"
                  />
                </div>

                <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                  <span className={ui.hint} style={{ fontWeight: 600 }}>
                    Collections (select up to 24)
                  </span>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      marginTop: '0.2rem',
                    }}
                  >
                    {collections
                      .filter(
                        (col) => col.status !== 'archived' || form.collectionIds.includes(col.id),
                      )
                      .map((col) => (
                        <label
                          key={col.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            minHeight: '2rem',
                            fontWeight: 400,
                          }}
                        >
                          <input
                            type="checkbox"
                            disabled={isArchived}
                            checked={form.collectionIds.includes(col.id)}
                            onChange={() => toggleCollection(col.id)}
                          />
                          <span>
                            {col.name}
                            {col.status === 'draft' ? ' (Draft)' : ''}
                          </span>
                        </label>
                      ))}
                  </div>
                </div>

                <details
                  style={{
                    gridColumn: '1 / -1',
                    borderTop: '1px solid var(--color-border-subtle)',
                    paddingTop: '0.65rem',
                  }}
                >
                  <summary style={{ cursor: 'pointer', fontSize: '0.8125rem', fontWeight: 500 }}>
                    Advanced identifiers
                  </summary>
                  <div className={ui.field} style={{ marginTop: '0.6rem', maxWidth: '24rem' }}>
                    <label htmlFor="ed-publicId">Custom Product Identifier (Optional)</label>
                    <input
                      id="ed-publicId"
                      className={`${ui.input} ${errors.publicId ? ui.inputError : ''}`}
                      value={form.publicId}
                      readOnly={!isNew}
                      onChange={(e) => updateField('publicId', e.target.value)}
                      placeholder="Generated automatically if left blank"
                    />
                    {errors.publicId ? (
                      <span className={ui.fieldError}>{errors.publicId}</span>
                    ) : (
                      <span className={ui.hint}>
                        Stable URL-safe identifier; locked after creation.
                      </span>
                    )}
                  </div>
                </details>
              </div>
            </section>
          ) : null}

          {tab === 'materials' ? (
            <section className={ui.panel}>
              <div className={ui.panelHead}>
                <h2 className={ui.panelTitle}>Materials, Finish &amp; Merchandising</h2>
                <Badge tone="neutral">Optional</Badge>
              </div>
              <div className={`${ui.panelBody} ${ui.grid2}`}>
                <div className={ui.field}>
                  <label htmlFor="ed-baseMaterial">Base Material</label>
                  <input
                    id="ed-baseMaterial"
                    className={ui.input}
                    readOnly={isArchived}
                    value={form.baseMaterial || ''}
                    maxLength={120}
                    placeholder="Leave blank if supplier material is unconfirmed"
                    onChange={(e) => updateField('baseMaterial', e.target.value)}
                  />
                </div>
                <div className={ui.field}>
                  <label htmlFor="ed-finish">Surface Finish</label>
                  <input
                    id="ed-finish"
                    className={ui.input}
                    readOnly={isArchived}
                    value={form.finish || ''}
                    maxLength={120}
                    placeholder="e.g. High polish gold-tone, Satin brushed"
                    onChange={(e) => updateField('finish', e.target.value)}
                  />
                </div>
                <div className={ui.field}>
                  <label htmlFor="ed-plating">Plating</label>
                  <input
                    id="ed-plating"
                    className={ui.input}
                    readOnly={isArchived}
                    value={form.plating || ''}
                    maxLength={120}
                    placeholder="Optional plating descriptor"
                    onChange={(e) => updateField('plating', e.target.value)}
                  />
                </div>
                <div className={ui.field}>
                  <label htmlFor="ed-featured">Merchandising</label>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      minHeight: '2.25rem',
                      fontWeight: 400,
                    }}
                  >
                    <input
                      id="ed-featured"
                      type="checkbox"
                      disabled={isArchived}
                      checked={Boolean(form.featured)}
                      onChange={(e) => updateField('featured', e.target.checked)}
                    />
                    <span>Feature in curated homepage highlights</span>
                  </label>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      fontWeight: 400,
                    }}
                  >
                    <input
                      id="ed-newArrival"
                      type="checkbox"
                      disabled={isArchived}
                      checked={Boolean(form.newArrival)}
                      onChange={(e) => updateField('newArrival', e.target.checked)}
                    />
                    <span>Include in New Arrivals</span>
                  </label>
                </div>

                <div className={ui.field}>
                  <label htmlFor="ed-bestsellerRank">Bestseller Rank (Optional)</label>
                  <div className={ui.inlineInputRow}>
                    <input
                      id="ed-bestsellerRank"
                      type="number"
                      min={1}
                      step={1}
                      className={`${ui.input} ${errors.bestsellerRank ? ui.inputError : ''}`}
                      value={form.bestsellerRank ?? ''}
                      readOnly={isArchived}
                      placeholder="Unranked"
                      onChange={(e) => updateField('bestsellerRank', e.target.value)}
                    />
                    <button
                      type="button"
                      className={`${ui.btnSecondary} ${ui.btnSm}`}
                      disabled={isArchived || form.bestsellerRank === ''}
                      onClick={() => updateField('bestsellerRank', '')}
                    >
                      Clear Rank
                    </button>
                  </div>
                  {errors.bestsellerRank ? (
                    <span className={ui.fieldError}>{errors.bestsellerRank}</span>
                  ) : (
                    <span className={ui.hint}>
                      Positive whole number (1 or higher). Leave blank if unranked.
                    </span>
                  )}
                </div>

                <div className={ui.field}>
                  <label htmlFor="ed-specsVerified">Specification Verification</label>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      minHeight: '2.25rem',
                      fontWeight: 400,
                    }}
                  >
                    <input
                      id="ed-specsVerified"
                      type="checkbox"
                      disabled={isArchived}
                      checked={Boolean(form.specificationsVerified)}
                      onChange={(e) => {
                        updateField('specificationsVerified', e.target.checked);
                        updateField('verifiedSpec', e.target.checked);
                      }}
                    />
                    <span>Supplier material &amp; stone specifications verified</span>
                  </label>
                  {errors.specificationsVerified ? (
                    <span className={ui.fieldError}>{errors.specificationsVerified}</span>
                  ) : null}
                </div>

                <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <label>Decorative Stones (max 16)</label>
                    <button
                      type="button"
                      className={`${ui.btnSecondary} ${ui.btnSm}`}
                      disabled={isArchived || form.decorativeStones.length >= 16}
                      onClick={addStone}
                    >
                      <Plus size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Add Stone</span>
                    </button>
                  </div>
                  {form.decorativeStones.length === 0 ? (
                    <p className={ui.hint}>No decorative stones listed.</p>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.3rem' }}>
                      {form.decorativeStones.map((stone, idx) => (
                        <div key={idx} className={ui.stoneRow}>
                          <input
                            className={`${ui.input} ${errors[`stone_label_${idx}`] ? ui.inputError : ''}`}
                            aria-label={`Stone ${idx + 1} label`}
                            placeholder="Label *"
                            readOnly={isArchived}
                            value={stone.label}
                            onChange={(e) => {
                              const next = [...form.decorativeStones];
                              next[idx] = { ...next[idx], label: e.target.value };
                              updateField('decorativeStones', next);
                            }}
                          />
                          <input
                            className={ui.input}
                            aria-label={`Stone ${idx + 1} color`}
                            placeholder="Color"
                            readOnly={isArchived}
                            value={stone.color || ''}
                            onChange={(e) => {
                              const next = [...form.decorativeStones];
                              next[idx] = { ...next[idx], color: e.target.value };
                              updateField('decorativeStones', next);
                            }}
                          />
                          <input
                            className={ui.input}
                            aria-label={`Stone ${idx + 1} shape`}
                            placeholder="Shape"
                            readOnly={isArchived}
                            value={stone.shape || ''}
                            onChange={(e) => {
                              const next = [...form.decorativeStones];
                              next[idx] = { ...next[idx], shape: e.target.value };
                              updateField('decorativeStones', next);
                            }}
                          />
                          <input
                            className={ui.input}
                            aria-label={`Stone ${idx + 1} setting`}
                            placeholder="Setting"
                            readOnly={isArchived}
                            value={stone.setting || ''}
                            onChange={(e) => {
                              const next = [...form.decorativeStones];
                              next[idx] = { ...next[idx], setting: e.target.value };
                              updateField('decorativeStones', next);
                            }}
                          />
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            disabled={isArchived}
                            aria-label={`Remove stone ${idx + 1}`}
                            onClick={() => {
                              updateField(
                                'decorativeStones',
                                form.decorativeStones.filter((_, i) => i !== idx),
                              );
                            }}
                          >
                            <Trash2 size={13} strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : null}

          {tab === 'media' ? (
            <section className={ui.panel}>
              <div className={ui.panelHead}>
                <h2 className={ui.panelTitle}>Product Photography (max 24)</h2>
                <button
                  type="button"
                  className={`${ui.btnSecondary} ${ui.btnSm}`}
                  disabled={isArchived || form.images.length >= 24}
                  onClick={addImageRow}
                >
                  <Plus size={13} strokeWidth={1.5} aria-hidden="true" />
                  <span>Add Image</span>
                </button>
              </div>
              <div className={ui.panelBody} style={{ display: 'grid', gap: '0.75rem' }}>
                <NoticeBanner tone="info">
                  Use approved HTTPS image URLs with descriptive alternative text. Mark one image as
                  Primary before publishing.
                </NoticeBanner>
                {form.images.length === 0 ? (
                  <p className={ui.subtext}>No photography attached yet.</p>
                ) : (
                  form.images.map((img, idx) => (
                    <div
                      key={idx}
                      style={{
                        border: '1px solid var(--color-border-subtle)',
                        borderRadius: 'var(--radius-md)',
                        padding: '0.75rem',
                        display: 'grid',
                        gap: '0.5rem',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <strong>Image #{idx + 1}</strong>
                          {img.role === 'primary' ? <Badge tone="success">Primary</Badge> : null}
                        </div>
                        <div className={ui.rowActions}>
                          {img.role !== 'primary' && !isArchived ? (
                            <button
                              type="button"
                              className={`${ui.btnSecondary} ${ui.btnSm}`}
                              onClick={() => promoteImageToPrimary(idx)}
                            >
                              <Star size={13} strokeWidth={1.5} aria-hidden="true" />
                              <span>Set Primary</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            disabled={isArchived || idx === 0}
                            aria-label={`Move image ${idx + 1} up`}
                            onClick={() => moveImage(idx, -1)}
                          >
                            <ArrowUp size={13} strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            disabled={isArchived || idx === form.images.length - 1}
                            aria-label={`Move image ${idx + 1} down`}
                            onClick={() => moveImage(idx, 1)}
                          >
                            <ArrowDown size={13} strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            disabled={isArchived}
                            aria-label={`Remove image ${idx + 1}`}
                            onClick={() =>
                              updateField(
                                'images',
                                form.images.filter((_, i) => i !== idx),
                              )
                            }
                          >
                            <Trash2 size={13} strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <div className={ui.itemCell}>
                        <div className={ui.thumb} aria-hidden="true">
                          {isSafeRenderableImageUrl(img.url) && !failedPreviewUrls.has(img.url) ? (
                            <img
                              src={img.url}
                              alt=""
                              className={ui.thumbImg}
                              onError={() =>
                                setFailedPreviewUrls((prev) => {
                                  const next = new Set(prev);
                                  next.add(img.url);
                                  return next;
                                })
                              }
                            />
                          ) : (
                            `#${idx + 1}`
                          )}
                        </div>
                        <div className={ui.subtext}>
                          {isSafeRenderableImageUrl(img.url)
                            ? failedPreviewUrls.has(img.url)
                              ? 'Preview could not load from this URL'
                              : `Preview active · Role: ${img.role || 'other'}`
                            : 'Enter a valid HTTPS image URL to preview'}
                        </div>
                      </div>
                      <div className={ui.grid2}>
                        <div className={ui.field}>
                          <label htmlFor={`img-url-${idx}`}>Image URL (HTTPS) *</label>
                          <input
                            id={`img-url-${idx}`}
                            className={`${ui.input} ${errors[`image_url_${idx}`] ? ui.inputError : ''}`}
                            readOnly={isArchived}
                            value={img.url}
                            placeholder="https://..."
                            onChange={(e) => {
                              const next = [...form.images];
                              next[idx] = { ...next[idx], url: e.target.value };
                              updateField('images', next);
                            }}
                          />
                        </div>
                        <div className={ui.field}>
                          <label htmlFor={`img-role-${idx}`}>Role</label>
                          <select
                            id={`img-role-${idx}`}
                            className={ui.select}
                            disabled={isArchived}
                            value={img.role || 'other'}
                            onChange={(e) => {
                              const nextRole = e.target.value;
                              const next = form.images.map((entry, i) => {
                                if (i === idx) return { ...entry, role: nextRole };
                                if (nextRole === 'primary' && entry.role === 'primary') {
                                  return { ...entry, role: 'alternate' };
                                }
                                return entry;
                              });
                              updateField('images', next);
                            }}
                          >
                            <option value="primary">Primary</option>
                            <option value="alternate">Alternate</option>
                            <option value="detail">Detail</option>
                            <option value="scale">Scale</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                          <label htmlFor={`img-alt-${idx}`}>Alternative Text *</label>
                          <input
                            id={`img-alt-${idx}`}
                            className={`${ui.input} ${errors[`image_alt_${idx}`] ? ui.inputError : ''}`}
                            readOnly={isArchived}
                            value={img.alt}
                            maxLength={250}
                            onChange={(e) => {
                              const next = [...form.images];
                              next[idx] = { ...next[idx], alt: e.target.value };
                              updateField('images', next);
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          ) : null}

          {tab === 'variants' ? (
            <section className={ui.panel}>
              <div className={ui.panelHead}>
                <h2 className={ui.panelTitle}>Variants, Pricing &amp; Inventory</h2>
                {!isNew ? (
                  <div className={ui.rowActions}>
                    {!isArchived ? (
                      <button
                        type="button"
                        className={`${ui.btn} ${ui.btnSm}`}
                        onClick={() => {
                          setIsNewVariant(true);
                          setEditingVariant(null);
                          setVariantModalOpen(true);
                        }}
                      >
                        <Plus size={13} strokeWidth={1.6} aria-hidden="true" />
                        <span>Add Variant</span>
                      </button>
                    ) : null}
                    <Link
                      to={adminPath(`/products/${form.publicId}/variants`)}
                      className={`${ui.btnSecondary} ${ui.btnSm}`}
                    >
                      Open Variants Workspace
                    </Link>
                  </div>
                ) : null}
              </div>
              {variants.length === 0 ? (
                <div className={ui.panelBody}>
                  <p className={ui.subtext}>
                    {isNew
                      ? 'Save this product as a draft first, then add priced variants.'
                      : 'No variants created yet. Add a variant with pricing before publishing.'}
                  </p>
                </div>
              ) : (
                <div
                  className={ui.tableWrap}
                  tabIndex={0}
                  role="region"
                  aria-label="Product variants"
                >
                  <table className={ui.table}>
                    <thead>
                      <tr>
                        <th scope="col">SKU</th>
                        <th scope="col">Options</th>
                        <th scope="col">Price (INR)</th>
                        <th scope="col">Inventory</th>
                        <th scope="col">Status</th>
                        <th scope="col">For Sale</th>
                        {!isArchived ? <th scope="col">Action</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {variants.map((v) => (
                        <tr key={v.publicId}>
                          <td>
                            <strong>{v.sku || 'No SKU'}</strong>
                            <div className={ui.subtext}>{v.publicId}</div>
                          </td>
                          <td>
                            <div className={ui.subtext}>
                              {[
                                v.options?.finish,
                                v.options?.size ? `Size ${v.options.size}` : null,
                                v.options?.lengthMm ? `${v.options.lengthMm}mm` : null,
                                ...(v.options?.other || []).map((o) => `${o.name}: ${o.value}`),
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'Standard'}
                            </div>
                          </td>
                          <td className="tabular">
                            <strong>{formatInrFromPaise(v.pricePaise)}</strong>
                          </td>
                          <td>
                            {v.inventory?.initialized ? (
                              <Badge tone={v.inventory.availableStock > 0 ? 'success' : 'error'}>
                                {v.inventory.availableStock} avail
                                {v.inventory.reservedStock > 0
                                  ? ` (${v.inventory.reservedStock} res)`
                                  : ''}
                              </Badge>
                            ) : (
                              <Badge tone="warning">Stock not set</Badge>
                            )}
                          </td>
                          <td>
                            <Badge
                              tone={
                                v.status === 'active'
                                  ? 'success'
                                  : v.status === 'draft'
                                    ? 'info'
                                    : 'error'
                              }
                            >
                              {v.status === 'active'
                                ? 'Active'
                                : v.status === 'draft'
                                  ? 'Draft'
                                  : 'Archived'}
                            </Badge>
                          </td>
                          <td>
                            <Badge tone={v.saleEnabled ? 'success' : 'neutral'}>
                              {v.saleEnabled ? 'Enabled' : 'Off'}
                            </Badge>
                          </td>
                          {!isArchived ? (
                            <td>
                              <button
                                type="button"
                                className={`${ui.btnSecondary} ${ui.btnSm}`}
                                disabled={v.status === 'archived'}
                                onClick={() => {
                                  setIsNewVariant(false);
                                  setEditingVariant(v);
                                  setVariantModalOpen(true);
                                }}
                              >
                                Edit
                              </button>
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </div>

        <aside aria-label="Publication and pricing summary">
          <section className={ui.panel}>
            <div className={ui.panelHead}>
              <h2 className={ui.panelTitle}>Publication &amp; Pricing Summary</h2>
            </div>
            <div className={ui.panelBody} style={{ display: 'grid', gap: '0.85rem' }}>
              <div className={ui.field}>
                <label htmlFor="ed-status">Publication Status</label>
                <select
                  id="ed-status"
                  className={ui.select}
                  disabled={isArchived}
                  value={form.status}
                  onChange={(e) => updateField('status', e.target.value)}
                >
                  {!isPublished ? <option value="draft">Draft</option> : null}
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              {!isNew && !adapter.isPreview ? (
                <div className={ui.field}>
                  <button
                    type="button"
                    className={`${ui.btnSecondary} ${ui.btnSm}`}
                    onClick={handleCheckPublicStorefront}
                  >
                    Check Storefront Availability
                  </button>
                  {publicCheck ? (
                    <span className={ui.hint}>
                      {publicCheck.visible
                        ? `Visible on storefront (${formatInrFromPaise(publicCheck.pricePaise)})`
                        : publicCheck.error || 'Hidden from storefront until published'}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className={ui.field}>
                <span className={ui.hint} style={{ fontWeight: 600 }}>
                  Price Range
                </span>
                <div>{formatInrRangeFromPaise(priceBounds.min, priceBounds.max)}</div>
              </div>

              <div className={ui.field}>
                <span className={ui.hint} style={{ fontWeight: 600 }}>
                  Publication Checklist
                </span>
                <ul
                  style={{
                    listStyle: 'none',
                    display: 'grid',
                    gap: '0.35rem',
                    fontSize: '0.78rem',
                  }}
                >
                  {readinessItems.map((item) => (
                    <li
                      key={item.label}
                      style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}
                    >
                      <span>{item.label}</span>
                      <Badge tone={item.ready ? 'success' : 'warning'}>
                        {item.ready ? 'Ready' : 'Pending'}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </aside>
      </div>

      {!isNew ? (
        <VariantEditorModal
          key={isNewVariant ? 'inline-new-var' : editingVariant?.publicId || 'inline-closed'}
          open={variantModalOpen}
          productId={form.publicId || id}
          productName={form.name}
          variant={editingVariant}
          variants={variants}
          isNew={isNewVariant}
          adapter={adapter}
          onClose={() => setVariantModalOpen(false)}
          onSaved={(res, payload) => {
            const label = res.variant?.sku || res.variant?.publicId || payload.sku || 'variant';
            setVariantModalOpen(false);
            setNotice({
              tone: res.isPreviewMutation ? 'warning' : 'success',
              text: res.isPreviewMutation
                ? `Preview Action: Saved variant "${label}" locally.`
                : `Saved variant "${label}".`,
            });
            reloadVariantsOnly();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={archiveConfirmOpen}
        title={`Archive "${form.name || 'this product'}"?`}
        message="Archiving hides this product from the storefront and makes it read-only while preserving order history."
        confirmLabel={adapter.isPreview ? 'Archive Product (Preview)' : 'Archive Product'}
        confirmTone="danger"
        onCancel={() => setArchiveConfirmOpen(false)}
        onConfirm={handleConfirmArchive}
      />

      <ConfirmDialog
        open={cancelConfirmOpen || blocker.state === 'blocked'}
        title="Discard unsaved changes?"
        message="You have unsaved edits on this product. Leaving now will discard your changes."
        confirmLabel="Discard Changes"
        confirmTone="danger"
        onCancel={() => {
          setCancelConfirmOpen(false);
          if (blocker.state === 'blocked') blocker.reset();
        }}
        onConfirm={() => {
          bypassBlockerRef.current = true;
          setDirty(false);
          setCancelConfirmOpen(false);
          if (blocker.state === 'blocked') {
            blocker.proceed();
          } else {
            navigate(adminPath('/products'));
          }
        }}
      />
    </>
  );
}
