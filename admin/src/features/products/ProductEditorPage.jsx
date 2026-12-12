import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [publicCheck, setPublicCheck] = useState(null);
  const [persistedProduct, setPersistedProduct] = useState(null);
  const [failedPreviewUrls, setFailedPreviewUrls] = useState(() => new Set());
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
          const defaultRoot = cats.find((c) => !c.parentId)?.id || '';
          setPersistedProduct(null);
          setForm({ ...EMPTY_PRODUCT, categoryId: defaultRoot });
          setTagsInput('');
          setVariants([]);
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
      next.slug = 'Slug must use lowercase letters, numbers, and hyphens only.';
    }
    if (isNew && form.publicId.trim() && !isValidStableId(form.publicId.trim())) {
      next.publicId = 'Optional publicId must use lowercase alphanumeric characters and hyphens.';
    }
    if (!form.categoryId) next.categoryId = 'Select a primary category.';
    if (!form.description.trim())
      next.description = 'Product description is required (max 8,000 chars).';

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
      next.images = 'Select at most one image with role "primary".';
    }

    form.decorativeStones.forEach((stone, idx) => {
      if (!stone.label?.trim()) {
        next[`stone_label_${idx}`] = `Stone #${idx + 1}: Label is required.`;
      }
    });

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (targetStatus) => {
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
          ? `Preview Action: Validated cleanly and updated in local preview memory (${savedProduct.status}). Not saved to MongoDB.`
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

  if (loading) return <LoadingState variant="detail" label="Loading product editor…" />;
  if (loadError) {
    return <ErrorState message={loadError} onRetry={() => setRetryNonce((n) => n + 1)} />;
  }

  const isArchived = persistedProduct?.status === 'archived';
  const isPublished = persistedProduct?.status === 'active';

  const readinessItems = [
    {
      label: 'Required identity & description',
      ready: Boolean(form.name && form.slug && form.description && form.categoryId),
    },
    {
      label: 'Approved primary image attached',
      ready: form.images.some((img) => img.role === 'primary' && isValidHttpsImageUrl(img.url)),
    },
    {
      label: 'At least 1 active variant',
      ready: variants.some((v) => v.status === 'active'),
    },
    {
      label: 'Specifications verified (optional)',
      ready: Boolean(form.specificationsVerified),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={isNew ? 'Create Product Draft' : 'Edit Product'}
        title={isNew ? 'New Jewellery Piece' : form.name || form.publicId}
        description="Enforces Phase 16 product validation, active-slug preservation, and explicit publication rules."
        actions={
          <div className={ui.rowActions}>
            <button type="button" className={ui.btnSecondary} onClick={handleCancelClick}>
              Cancel
            </button>
            {!isArchived ? (
              <>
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
          Per Phase 16 lifecycle rules, archived products cannot be edited directly.
        </NoticeBanner>
      ) : null}

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      {Object.keys(errors).length > 0 ? (
        <NoticeBanner tone="error" title="Validation failed — Error Summary">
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
          ['basic', 'A. Basic Info'],
          ['materials', 'B. Materials & Stones'],
          ['media', `C. Photography (${form.images.length})`],
          ['variants', `D–F. Variants & Stock (${variants.length})`],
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
                    value={form.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    maxLength={180}
                  />
                  {errors.name ? <span className={ui.fieldError}>{errors.name}</span> : null}
                </div>

                <div className={ui.field}>
                  <label htmlFor="ed-publicId">Immutable publicId (Optional)</label>
                  <input
                    id="ed-publicId"
                    className={`${ui.input} ${errors.publicId ? ui.inputError : ''}`}
                    value={form.publicId}
                    readOnly={!isNew}
                    onChange={(e) => updateField('publicId', e.target.value)}
                    placeholder="Auto-generated UUID if left blank"
                  />
                  {errors.publicId ? (
                    <span className={ui.fieldError}>{errors.publicId}</span>
                  ) : (
                    <span className={ui.hint}>Stable public key; immutable once persisted.</span>
                  )}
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
                      onChange={(e) => updateField('slug', e.target.value)}
                    />
                    <button
                      type="button"
                      className={`${ui.btnSecondary} ${ui.btnSm}`}
                      disabled={isPublished || isArchived}
                      onClick={() => {
                        const derived = toKebabSlug(form.name);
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
                      Published slugs are locked to preserve storefront URLs.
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
                  <label htmlFor="ed-subcategory">Subcategory (Scoped Child)</label>
                  <select
                    id="ed-subcategory"
                    className={ui.select}
                    value={form.subcategoryId}
                    disabled={!scopedSubcategories.length}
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

                <div className={ui.field}>
                  <label htmlFor="ed-tags">Tags (up to 40 lowercase)</label>
                  <input
                    id="ed-tags"
                    className={ui.input}
                    value={tagsInput}
                    onChange={(e) => {
                      setDirty(true);
                      setTagsInput(e.target.value);
                    }}
                    placeholder="solitaire, everyday, gold-tone"
                  />
                </div>

                <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ed-description">
                    Product Description <span className={ui.req}>*</span>
                  </label>
                  <textarea
                    id="ed-description"
                    className={`${ui.textarea} ${errors.description ? ui.inputError : ''}`}
                    value={form.description}
                    onChange={(e) => updateField('description', e.target.value)}
                    maxLength={8000}
                  />
                  {errors.description ? (
                    <span className={ui.fieldError}>{errors.description}</span>
                  ) : (
                    <span className={ui.hint}>Plain text up to 8,000 characters.</span>
                  )}
                </div>

                <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                  <span className={ui.hint} style={{ fontWeight: 600 }}>
                    Collections (<code>collectionIds[]</code> max 24)
                  </span>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      marginTop: '0.2rem',
                    }}
                  >
                    {collections.map((col) => (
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
                          checked={form.collectionIds.includes(col.id)}
                          onChange={() => toggleCollection(col.id)}
                        />
                        <span>{col.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {tab === 'materials' ? (
            <section className={ui.panel}>
              <div className={ui.panelHead}>
                <h2 className={ui.panelTitle}>Artificial Jewellery Composition</h2>
                <Badge tone="warning">Optional · Do Not Fabricate</Badge>
              </div>
              <div className={`${ui.panelBody} ${ui.grid2}`}>
                <div className={ui.field}>
                  <label htmlFor="ed-baseMaterial">Base Material</label>
                  <input
                    id="ed-baseMaterial"
                    className={ui.input}
                    value={form.baseMaterial || ''}
                    maxLength={120}
                    placeholder="Leave blank if supplier material unconfirmed"
                    onChange={(e) => updateField('baseMaterial', e.target.value)}
                  />
                </div>
                <div className={ui.field}>
                  <label htmlFor="ed-finish">Surface Finish</label>
                  <input
                    id="ed-finish"
                    className={ui.input}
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
                    value={form.plating || ''}
                    maxLength={120}
                    placeholder="Optional supplier plating descriptor"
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
                      checked={Boolean(form.newArrival)}
                      onChange={(e) => updateField('newArrival', e.target.checked)}
                    />
                    <span>Include in New Arrivals feed</span>
                  </label>
                </div>

                <div className={ui.field}>
                  <label htmlFor="ed-bestsellerRank">Bestseller Rank (Optional integer)</label>
                  <div className={ui.inlineInputRow}>
                    <input
                      id="ed-bestsellerRank"
                      type="number"
                      min={1}
                      step={1}
                      className={`${ui.input} ${errors.bestsellerRank ? ui.inputError : ''}`}
                      value={form.bestsellerRank ?? ''}
                      readOnly={isArchived}
                      placeholder="Unranked (leave blank)"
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
                      Positive safe integer (1+). Clear to store as unranked (null).
                    </span>
                  )}
                </div>

                <div className={ui.field}>
                  <label htmlFor="ed-specsVerified">Specifications Attestation</label>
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
                      checked={Boolean(form.specificationsVerified)}
                      onChange={(e) => {
                        updateField('specificationsVerified', e.target.checked);
                        updateField('verifiedSpec', e.target.checked);
                      }}
                    />
                    <span>Supplier composition &amp; stone specs verified</span>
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
                      disabled={form.decorativeStones.length >= 16}
                      onClick={addStone}
                    >
                      <Plus size={13} strokeWidth={1.5} aria-hidden="true" />
                      <span>Add Stone Descriptor</span>
                    </button>
                  </div>
                  {form.decorativeStones.length === 0 ? (
                    <p className={ui.hint}>No decorative stone entries attached.</p>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.3rem' }}>
                      {form.decorativeStones.map((stone, idx) => (
                        <div key={idx} className={ui.stoneRow}>
                          <input
                            className={`${ui.input} ${errors[`stone_label_${idx}`] ? ui.inputError : ''}`}
                            aria-label={`Stone ${idx + 1} label`}
                            placeholder="Label *"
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
                <h2 className={ui.panelTitle}>Ordered Product Photography (max 24)</h2>
                <button
                  type="button"
                  className={`${ui.btnSecondary} ${ui.btnSm}`}
                  disabled={form.images.length >= 24}
                  onClick={addImageRow}
                >
                  <Plus size={13} strokeWidth={1.5} aria-hidden="true" />
                  <span>Add Image Reference</span>
                </button>
              </div>
              <div className={ui.panelBody} style={{ display: 'grid', gap: '0.75rem' }}>
                <NoticeBanner tone="info">
                  Image URLs require HTTPS without embedded credentials, and descriptive{' '}
                  <code>alt</code> text is mandatory. Desktop pan-zoom stays disabled below{' '}
                  <code>2000px</code>.
                </NoticeBanner>
                {form.images.length === 0 ? (
                  <p className={ui.subtext}>No photography records attached yet.</p>
                ) : (
                  form.images.map((img, idx) => (
                    <div
                      key={idx}
                      style={{
                        border: '1px solid var(--color-border-subtle)',
                        padding: '0.75rem',
                        display: 'grid',
                        gap: '0.5rem',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <strong>
                          Order #{idx + 1} {idx === 0 ? '(Primary Display)' : ''}
                        </strong>
                        <div className={ui.rowActions}>
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            disabled={idx === 0}
                            aria-label={`Move image ${idx + 1} up`}
                            onClick={() => moveImage(idx, -1)}
                          >
                            <ArrowUp size={13} strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            disabled={idx === form.images.length - 1}
                            aria-label={`Move image ${idx + 1} down`}
                            onClick={() => moveImage(idx, 1)}
                          >
                            <ArrowDown size={13} strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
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
                              ? 'Preview failed to load from external origin'
                              : `Preview active · role: ${img.role || 'other'}`
                            : 'Enter a valid HTTPS image URL to preview'}
                        </div>
                      </div>
                      <div className={ui.grid2}>
                        <div className={ui.field}>
                          <label htmlFor={`img-url-${idx}`}>HTTPS Image URL *</label>
                          <input
                            id={`img-url-${idx}`}
                            className={`${ui.input} ${errors[`image_url_${idx}`] ? ui.inputError : ''}`}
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
                            value={img.role || 'other'}
                            onChange={(e) => {
                              const next = [...form.images];
                              next[idx] = { ...next[idx], role: e.target.value };
                              updateField('images', next);
                            }}
                          >
                            <option value="primary">primary</option>
                            <option value="alternate">alternate</option>
                            <option value="detail">detail</option>
                            <option value="scale">scale</option>
                            <option value="other">other</option>
                          </select>
                        </div>
                        <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                          <label htmlFor={`img-alt-${idx}`}>Alternative Text *</label>
                          <input
                            id={`img-alt-${idx}`}
                            className={`${ui.input} ${errors[`image_alt_${idx}`] ? ui.inputError : ''}`}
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
                <h2 className={ui.panelTitle}>Variants, Pricing &amp; Inventory Relationship</h2>
                {!isNew ? (
                  <Link
                    to={adminPath(`/products/${form.publicId}/variants`)}
                    className={`${ui.btnSecondary} ${ui.btnSm}`}
                  >
                    Manage Variants Matrix
                  </Link>
                ) : null}
              </div>
              {variants.length === 0 ? (
                <div className={ui.panelBody}>
                  <p className={ui.subtext}>
                    {isNew
                      ? 'Save a draft product first, then attach explicitly configured variants in the Variant Matrix.'
                      : 'No configured variants yet. Open Variants Matrix to add explicit SKU / option combinations.'}
                  </p>
                </div>
              ) : (
                <div
                  className={ui.tableWrap}
                  tabIndex={0}
                  role="region"
                  aria-label="Configured product variants"
                >
                  <table className={ui.table}>
                    <thead>
                      <tr>
                        <th scope="col">publicId / SKU</th>
                        <th scope="col">Options</th>
                        <th scope="col">Price (INR · paise)</th>
                        <th scope="col">Inventory</th>
                        <th scope="col">Sale Enabled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {variants.map((v) => (
                        <tr key={v.publicId}>
                          <td>
                            <code>{v.publicId}</code>
                            <div className={ui.subtext}>{v.sku || 'No SKU assigned'}</div>
                          </td>
                          <td>
                            <div className={ui.subtext}>
                              {[
                                v.options?.finish,
                                v.options?.size,
                                v.options?.lengthMm ? `${v.options.lengthMm}mm` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'Standard'}
                            </div>
                          </td>
                          <td className="tabular">
                            {formatInrFromPaise(v.pricePaise)}
                            <div className={ui.subtext}>{v.pricePaise} paise</div>
                          </td>
                          <td>
                            {v.inventory ? (
                              <Badge tone={v.inventory.availableStock > 0 ? 'success' : 'error'}>
                                {v.inventory.availableStock} avail ({v.inventory.reservedStock} res)
                              </Badge>
                            ) : (
                              <Badge tone="warning">Missing Inventory Row</Badge>
                            )}
                          </td>
                          <td>
                            <Badge tone={v.saleEnabled ? 'success' : 'neutral'}>
                              {v.saleEnabled ? 'saleEnabled' : 'disabled'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </div>

        <aside aria-label="Publication and schema readiness">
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
                  {!isPublished ? <option value="draft">draft</option> : null}
                  <option value="active">active</option>
                  <option value="archived">archived</option>
                </select>
              </div>

              {!isNew && !adapter.isPreview ? (
                <div className={ui.field}>
                  <button
                    type="button"
                    className={`${ui.btnSecondary} ${ui.btnSm}`}
                    onClick={handleCheckPublicStorefront}
                  >
                    Verify Storefront Public API
                  </button>
                  {publicCheck ? (
                    <span className={ui.hint}>
                      {publicCheck.visible
                        ? `Live on /api/v1/products/${form.slug} (${formatInrFromPaise(publicCheck.pricePaise)})`
                        : 'Hidden from public /api/v1/products (404)'}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className={ui.field}>
                <span className={ui.hint} style={{ fontWeight: 600 }}>
                  Authoritative Variant Price Range
                </span>
                <div>{formatInrRangeFromPaise(priceBounds.min, priceBounds.max)}</div>
              </div>

              <div className={ui.field}>
                <span className={ui.hint} style={{ fontWeight: 600 }}>
                  Local Readiness Checklist (Requires Backend Auth &amp; Phase 16 Rules to Publish)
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

      <ConfirmDialog
        open={cancelConfirmOpen || blocker.state === 'blocked'}
        title="Discard unsaved changes?"
        message="You have unsaved edits on this product form. Leaving now will discard uncommitted preview changes."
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
