import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Tag } from 'lucide-react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useBusinessAdapter } from '../../hooks/useBusinessAdapter.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';
import {
  formatExactInrFromPaise,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../../utils/formatters.js';

import styles from './DiscountsStudio.module.css';

const EMPTY_FORM = {
  name: '',
  code: '',
  description: '',
  discountType: 'percentage',
  valueInput: '15',
  maxDiscountRupees: '',
  minOrderRupees: '0',
  applicabilityScope: 'all',
  productIds: [],
  categorySlugs: [],
  collectionSlugs: [],
  customerEligibility: 'all',
  selectedCustomerIds: [],
  usageLimit: '',
  perCustomerLimit: '',
  startsAt: '2026-12-15T00:00',
  endsAt: '2026-12-31T23:59',
  enabled: true,
};

function buildSummarySentence(form) {
  const code =
    String(form.code || '')
      .trim()
      .toUpperCase() || 'COUPON';
  const valueNum = Number(form.valueInput);
  let valueText = 'a configured discount';
  if (form.discountType === 'percentage' && Number.isFinite(valueNum) && valueNum > 0) {
    valueText = `${valueNum}% off`;
    const capPaise = rupeesToPaise(form.maxDiscountRupees);
    if (capPaise !== null && capPaise > 0) {
      valueText += ` (capped at ${formatExactInrFromPaise(capPaise)})`;
    }
  } else if (form.discountType === 'fixed') {
    const fixedPaise = rupeesToPaise(form.valueInput);
    if (fixedPaise !== null && fixedPaise > 0) {
      valueText = `${formatExactInrFromPaise(fixedPaise)} off`;
    }
  }

  const scopeMap = {
    all: 'the entire catalogue',
    products: `${form.productIds.length} selected ${form.productIds.length === 1 ? 'product' : 'products'}`,
    categories: `${form.categorySlugs.length} selected ${form.categorySlugs.length === 1 ? 'category' : 'categories'}`,
    collections: `${form.collectionSlugs.length} selected ${form.collectionSlugs.length === 1 ? 'collection' : 'collections'}`,
  };
  const eligibilityMap = {
    all: 'all eligible customers',
    selected_customers: `${form.selectedCustomerIds.length} selected ${form.selectedCustomerIds.length === 1 ? 'customer' : 'customers'}`,
    first_order: 'first-order customers (subject to backend support)',
  };

  const minPaise = rupeesToPaise(form.minOrderRupees);
  const minClause =
    minPaise !== null && minPaise > 0
      ? ` on orders above ${formatExactInrFromPaise(minPaise)}`
      : '';
  const totalLimit = form.usageLimit ? `${form.usageLimit} total uses` : 'unlimited total uses';
  const perCustomer = form.perCustomerLimit ? `, ${form.perCustomerLimit} per customer` : '';

  return `Code ${code} offers ${valueText} on ${scopeMap[form.applicabilityScope]} for ${eligibilityMap[form.customerEligibility]}${minClause} (${totalLimit}${perCustomer}).`;
}

export default function DiscountEditorPage() {
  const { discountId } = useParams();
  const isNew = !discountId || discountId === 'new';
  const business = useBusinessAdapter();
  const catalogue = useCatalogueAdapter();
  const adminPath = useAdminPath();
  const navigate = useNavigate();

  const directorySupported = business.capabilities?.discountsDirectory !== false;
  const [canManage, setCanManage] = useState(false);
  const [revision, setRevision] = useState(null);
  const [originalSchedule, setOriginalSchedule] = useState(null);
  const [pickerPaging, setPickerPaging] = useState({});
  const [pickerBusy, setPickerBusy] = useState(false);
  const writeSupported = business.isIntegrated
    ? canManage
    : business.capabilities?.discountsWrite !== false;

  const targetKey = isNew ? 'new' : String(discountId);
  const [loadedKey, setLoadedKey] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(directorySupported);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [existingStatus, setExistingStatus] = useState('draft');
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const [catalogOptions, setCatalogOptions] = useState({
    products: [],
    categories: [],
    collections: [],
    customers: [],
  });
  const bypassBlockerRef = useRef(false);

  useEffect(() => {
    document.title = adminPageTitle(isNew ? 'Create Discount' : 'Edit Discount');
  }, [isNew]);

  const loadData = useCallback(
    async (signal) => {
      if (!directorySupported) return;
      try {
        setLoadError('');
        const [prodsRes, catsRes, colsRes, custsRes, existingRes, permission] = await Promise.all([
          catalogue
            .listProducts?.({ page: 1, pageSize: 48 }, { signal })
            .catch(() => ({ items: [] })),
          catalogue.listCategories?.({}, { signal }).catch(() => []),
          catalogue.listCollections?.({}, { signal }).catch(() => []),
          business.capabilities?.customersDirectory !== false
            ? business
                .listCustomers?.({ page: 1, pageSize: 25, sort: 'name', dir: 'asc' }, { signal })
                .catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] }),
          isNew ? Promise.resolve(null) : business.getDiscount(discountId, { signal }),
          business.isIntegrated ? business.listDiscounts({ pageSize: 1 }, { signal }) : null,
        ]);

        if (signal?.aborted) return;

        setCanManage(permission?.capabilities?.management === true);
        setPickerPaging({ products: prodsRes?.meta, customers: custsRes?.meta });
        setCatalogOptions({
          products: (prodsRes?.items || []).filter((p) => p.status !== 'archived'),
          categories: (Array.isArray(catsRes) ? catsRes : []).filter(
            (c) => c.status !== 'archived',
          ),
          collections: (Array.isArray(colsRes) ? colsRes : []).filter(
            (c) => c.status !== 'archived',
          ),
          customers: custsRes?.items || [],
        });

        if (existingRes?.discount) {
          const d = existingRes.discount;
          setExistingStatus(d.status || 'disabled');
          setRevision(d.revision ?? null);
          setOriginalSchedule({ startsAt: d.startsAt, endsAt: d.endsAt });
          setForm({
            name: d.name || '',
            code: d.code || '',
            description: d.description || '',
            discountType: d.discountType || 'percentage',
            valueInput:
              d.discountType === 'fixed'
                ? paiseToRupeesInput(d.discountValue)
                : String(d.discountValue ?? ''),
            maxDiscountRupees:
              d.maxDiscountPaise !== null && d.maxDiscountPaise !== undefined
                ? paiseToRupeesInput(d.maxDiscountPaise)
                : '',
            minOrderRupees:
              d.minOrderPaise !== null && d.minOrderPaise !== undefined
                ? paiseToRupeesInput(d.minOrderPaise)
                : '0',
            applicabilityScope: d.applicabilityScope || 'all',
            productIds: d.productIds || [],
            categorySlugs: d.categorySlugs || [],
            collectionSlugs: d.collectionSlugs || [],
            customerEligibility: d.customerEligibility || 'all',
            selectedCustomerIds: d.selectedCustomerIds || [],
            usageLimit:
              d.usageLimit !== null && d.usageLimit !== undefined ? String(d.usageLimit) : '',
            perCustomerLimit:
              d.perCustomerLimit !== null && d.perCustomerLimit !== undefined
                ? String(d.perCustomerLimit)
                : '',
            startsAt: d.startsAt ? String(d.startsAt).slice(0, 16) : EMPTY_FORM.startsAt,
            endsAt: d.endsAt
              ? String(d.endsAt).slice(0, 16)
              : business.isIntegrated
                ? ''
                : EMPTY_FORM.endsAt,
            enabled: d.enabled !== false,
          });
        } else {
          setOriginalSchedule(null);
          setForm(
            business.isIntegrated
              ? {
                  ...EMPTY_FORM,
                  startsAt: new Date().toISOString().slice(0, 16),
                  endsAt: '',
                  enabled: false,
                }
              : EMPTY_FORM,
          );
        }
        setDirty(false);
        setLoadedKey(targetKey);
      } catch (err) {
        if (!signal?.aborted) {
          setLoadError(err?.message || 'Unable to load promotion.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [business, catalogue, directorySupported, discountId, isNew, targetKey],
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => loadData(controller.signal));
    return () => controller.abort();
  }, [loadData]);

  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !bypassBlockerRef.current && currentLocation.pathname !== nextLocation.pathname,
  );

  const isArchived = !isNew && existingStatus === 'archived';
  const summaryText = useMemo(() => buildSummarySentence(form), [form]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setNotice(null);
  };

  const toggleSelection = (field, itemValue) => {
    setForm((prev) => {
      const set = new Set(prev[field] || []);
      if (set.has(itemValue)) set.delete(itemValue);
      else set.add(itemValue);
      return { ...prev, [field]: [...set] };
    });
    setDirty(true);
  };

  const loadPickerPage = async (kind, page) => {
    setPickerBusy(true);
    try {
      const result =
        kind === 'products'
          ? await catalogue.listProducts({ page, pageSize: 48 })
          : await business.listCustomers({ page, pageSize: 25, sort: 'name', dir: 'asc' });
      const items =
        kind === 'products'
          ? result.items.filter((item) => item.status !== 'archived')
          : result.items;
      setCatalogOptions((current) => ({ ...current, [kind]: items }));
      setPickerPaging((current) => ({ ...current, [kind]: result.meta }));
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to load eligibility options.' });
    } finally {
      setPickerBusy(false);
    }
  };

  const pickerControls = (kind) => {
    const meta = pickerPaging[kind];
    if (!business.isIntegrated || !meta || meta.totalPages < 2) return null;
    return (
      <div className={styles.field}>
        <div>
          Page {meta.page} of {meta.totalPages}
        </div>
        <div>
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={pickerBusy || meta.page <= 1}
            onClick={() => loadPickerPage(kind, meta.page - 1)}
          >
            Previous {kind}
          </button>{' '}
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={pickerBusy || !meta.hasNextPage}
            onClick={() => loadPickerPage(kind, meta.page + 1)}
          >
            Next {kind}
          </button>
        </div>
      </div>
    );
  };

  const validate = () => {
    const next = {};
    if (!form.name.trim()) next.name = 'Promotion name is required.';
    const cleanCode = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(cleanCode)) {
      next.code = 'Coupon code must be 3–40 uppercase letters, numbers, or hyphens.';
    }
    if (form.discountType === 'percentage') {
      const pct = Number(form.valueInput);
      if (
        !Number.isFinite(pct) ||
        pct < 1 ||
        pct > 100 ||
        !/^\d+(?:\.\d{1,2})?$/.test(form.valueInput)
      ) {
        next.valueInput = 'Percentage must be between 1 and 100.';
      }
      if (form.maxDiscountRupees.trim()) {
        const cap = rupeesToPaise(form.maxDiscountRupees);
        if (cap === null || cap <= 0) {
          next.maxDiscountRupees = 'Maximum cap must be a valid positive INR amount.';
        }
      }
    } else {
      const fixed = rupeesToPaise(form.valueInput);
      if (fixed === null || fixed < 100) {
        next.valueInput = 'Fixed discount must be a valid positive INR amount.';
      }
    }

    const minOrder = rupeesToPaise(form.minOrderRupees || '0');
    if (minOrder === null || minOrder < 0) {
      next.minOrderRupees = 'Minimum purchase amount must be 0 or greater.';
    }

    if (form.applicabilityScope === 'products' && !form.productIds.length) {
      next.applicability = 'Select at least one product.';
    } else if (form.applicabilityScope === 'categories' && !form.categorySlugs.length) {
      next.applicability = 'Select at least one category.';
    } else if (form.applicabilityScope === 'collections' && !form.collectionSlugs.length) {
      next.applicability = 'Select at least one collection.';
    }

    if (form.customerEligibility === 'selected_customers' && !form.selectedCustomerIds.length) {
      next.eligibility = 'Select at least one eligible customer.';
    }

    if (form.usageLimit.trim() && (!/^\d+$/.test(form.usageLimit) || Number(form.usageLimit) < 1)) {
      next.usageLimit = 'Total redemption limit must be a positive whole number.';
    }
    if (
      form.perCustomerLimit.trim() &&
      (!/^\d+$/.test(form.perCustomerLimit) || Number(form.perCustomerLimit) < 1)
    ) {
      next.perCustomerLimit = 'Per-customer limit must be a positive whole number.';
    }

    const startMs = Date.parse(form.startsAt);
    const endMs = Date.parse(form.endsAt);
    if (!Number.isFinite(startMs)) next.startsAt = 'Valid start date and time is required.';
    if ((!business.isIntegrated || form.endsAt) && !Number.isFinite(endMs))
      next.endsAt = 'Valid end date and time is required.';
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) {
      next.endsAt = 'End date must be after start date.';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!writeSupported || isArchived || saving) return;
    if (!validate()) {
      setNotice({ tone: 'error', text: 'Check the highlighted promotion fields before saving.' });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        description: form.description.trim(),
        discountType: form.discountType,
        discountValue:
          form.discountType === 'percentage'
            ? Number(form.valueInput)
            : rupeesToPaise(form.valueInput),
        maxDiscountPaise:
          form.discountType === 'percentage' && form.maxDiscountRupees.trim()
            ? rupeesToPaise(form.maxDiscountRupees)
            : null,
        minOrderPaise: rupeesToPaise(form.minOrderRupees || '0') ?? 0,
        applicabilityScope: form.applicabilityScope,
        productIds: form.applicabilityScope === 'products' ? form.productIds : [],
        categorySlugs: form.applicabilityScope === 'categories' ? form.categorySlugs : [],
        collectionSlugs: form.applicabilityScope === 'collections' ? form.collectionSlugs : [],
        customerEligibility: form.customerEligibility,
        selectedCustomerIds:
          form.customerEligibility === 'selected_customers' ? form.selectedCustomerIds : [],
        usageLimit: form.usageLimit.trim() ? Number(form.usageLimit) : null,
        perCustomerLimit: form.perCustomerLimit.trim() ? Number(form.perCustomerLimit) : null,
        startsAt:
          business.isIntegrated && originalSchedule?.startsAt?.slice(0, 16) === form.startsAt
            ? originalSchedule.startsAt
            : form.startsAt,
        endsAt:
          business.isIntegrated && originalSchedule?.endsAt?.slice(0, 16) === form.endsAt
            ? originalSchedule.endsAt
            : form.endsAt,
        enabled: form.enabled,
      };
      const res = await business.saveDiscount(payload, { isNew, existingId: discountId, revision });
      setDirty(false);
      if (isNew && res?.discount?.id) {
        bypassBlockerRef.current = true;
        navigate(adminPath(`/discounts/${encodeURIComponent(res.discount.id)}`), {
          replace: true,
        });
      } else {
        setExistingStatus(res?.discount?.status || existingStatus);
        setRevision(res?.discount?.revision ?? revision);
        if (res?.discount)
          setOriginalSchedule({ startsAt: res.discount.startsAt, endsAt: res.discount.endsAt });
        setNotice({
          tone: res?.isPreviewMutation ? 'warning' : 'success',
          text: res?.isPreviewMutation
            ? `Preview: Saved ${payload.code} locally (not persisted to MongoDB).`
            : `Saved promotion ${payload.code}.`,
        });
      }
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to save discount rule.' });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    setArchiveConfirmOpen(false);
    if (!writeSupported || isNew || saving) return;
    setSaving(true);
    try {
      const res = await business.archiveDiscount(discountId, revision);
      setExistingStatus('archived');
      setDirty(false);
      setNotice({
        tone: res?.isPreviewMutation ? 'warning' : 'success',
        text: res?.isPreviewMutation
          ? `Preview: Archived ${form.code} locally.`
          : `Archived promotion ${form.code}.`,
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to archive promotion.' });
    } finally {
      setSaving(false);
    }
  };

  if (!directorySupported) {
    return (
      <div className={styles.studioRoot}>
        <Link to={adminPath('/discounts')} className={styles.backLink}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Discounts</span>
        </Link>
        <NoticeBanner tone="warning" title="Discounts unavailable">
          Promotion management endpoints are not connected yet.
        </NoticeBanner>
        <section className={styles.panel}>
          <EmptyState
            icon={Tag}
            title="Promotion editor unavailable"
            description="Discount creation and editing require approved backend endpoints."
          />
        </section>
      </div>
    );
  }

  if (loading || (directorySupported && loadedKey !== targetKey && !loadError)) {
    return (
      <div className={styles.studioRoot}>
        <LoadingState label="Loading promotion editor…" rows={6} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={styles.studioRoot}>
        <Link to={adminPath('/discounts')} className={styles.backLink}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Discounts</span>
        </Link>
        <ErrorState
          title="Could not load promotion"
          message={loadError}
          onRetry={() => {
            setLoading(true);
            setLoadError('');
            loadData();
          }}
        />
      </div>
    );
  }

  return (
    <div className={styles.studioRoot}>
      <Link to={adminPath('/discounts')} className={styles.backLink}>
        <ArrowLeft size={15} aria-hidden="true" />
        <span>Back to Discounts</span>
      </Link>

      <header className={styles.pageHead}>
        <div className={styles.titleGroup}>
          <span className={styles.eyebrow}>Business · Discounts</span>
          <h1 className={styles.pageTitle}>
            {isNew ? 'Create Discount' : form.name || form.code || 'Edit Discount'}
          </h1>
          <p className={styles.pageDesc}>
            Define promotion rules, catalogue scope, eligibility, and validity window.
          </p>
        </div>
        <div className={styles.headActions}>
          {!isNew && !isArchived && writeSupported ? (
            <button
              type="button"
              className={ui.btnSecondary}
              disabled={saving}
              onClick={() => setArchiveConfirmOpen(true)}
            >
              Archive
            </button>
          ) : null}
          {!isArchived && writeSupported ? (
            <button type="submit" form="discount-editor-form" className={ui.btn} disabled={saving}>
              {saving ? 'Saving…' : isNew ? 'Create discount' : 'Save changes'}
            </button>
          ) : null}
        </div>
      </header>

      <NoticeBanner tone="info" title="Proposed Promotion Rules — Server Pricing Required">
        Client-side discount summaries are illustrative only. Authoritative discount calculation and
        redemption enforcement require backend checkout approval.
      </NoticeBanner>

      {isArchived ? (
        <NoticeBanner tone="warning" title="Archived Promotion (Read-Only)">
          This promotion has been archived and cannot be edited.
        </NoticeBanner>
      ) : null}

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <div className={styles.editorGrid}>
        <form id="discount-editor-form" className={styles.formStack} onSubmit={handleSave}>
          <section className={styles.panel} aria-labelledby="disc-basic">
            <div className={styles.panelHead}>
              <h2 id="disc-basic">Basic information</h2>
            </div>
            <div className={styles.panelBody}>
              <div className={styles.fieldGrid2}>
                <div className={styles.field}>
                  <label htmlFor="disc-name">Promotion name *</label>
                  <input
                    id="disc-name"
                    className={`${ui.input} ${errors.name ? ui.inputError : ''}`}
                    value={form.name}
                    readOnly={isArchived}
                    maxLength={120}
                    placeholder="e.g. Festive Bridal Preview"
                    onChange={(e) => updateField('name', e.target.value)}
                  />
                  {errors.name ? <span className={styles.fieldError}>{errors.name}</span> : null}
                </div>
                <div className={styles.field}>
                  <label htmlFor="disc-code">Coupon code *</label>
                  <input
                    id="disc-code"
                    className={`${ui.input} ${errors.code ? ui.inputError : ''}`}
                    value={form.code}
                    readOnly={isArchived}
                    maxLength={40}
                    placeholder="e.g. AYRISH15"
                    onChange={(e) => updateField('code', e.target.value.toUpperCase())}
                  />
                  {errors.code ? <span className={styles.fieldError}>{errors.code}</span> : null}
                </div>
              </div>
              <div className={styles.field}>
                <label htmlFor="disc-desc">Description</label>
                <textarea
                  id="disc-desc"
                  className={ui.textarea}
                  value={form.description}
                  readOnly={isArchived}
                  maxLength={500}
                  placeholder="Internal campaign note or shopper-facing summary"
                  onChange={(e) => updateField('description', e.target.value)}
                />
              </div>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="disc-value">
            <div className={styles.panelHead}>
              <h2 id="disc-value">Discount value</h2>
            </div>
            <div className={styles.panelBody}>
              <div className={styles.radioGrid} role="radiogroup" aria-label="Discount type">
                <label
                  className={`${styles.radioCard} ${form.discountType === 'percentage' ? styles.radioCardActive : ''}`}
                >
                  <input
                    type="radio"
                    name="discountType"
                    value="percentage"
                    disabled={isArchived}
                    checked={form.discountType === 'percentage'}
                    onChange={() => updateField('discountType', 'percentage')}
                  />
                  <div>
                    <strong>Percentage discount</strong>
                    <div className={styles.subMeta}>Percent off eligible items (1–100%)</div>
                  </div>
                </label>
                <label
                  className={`${styles.radioCard} ${form.discountType === 'fixed' ? styles.radioCardActive : ''}`}
                >
                  <input
                    type="radio"
                    name="discountType"
                    value="fixed"
                    disabled={isArchived}
                    checked={form.discountType === 'fixed'}
                    onChange={() => updateField('discountType', 'fixed')}
                  />
                  <div>
                    <strong>Fixed amount (INR)</strong>
                    <div className={styles.subMeta}>Flat ₹ deduction on eligible total</div>
                  </div>
                </label>
              </div>

              <div className={styles.fieldGrid2}>
                <div className={styles.field}>
                  <label htmlFor="disc-amount">
                    {form.discountType === 'percentage'
                      ? 'Percentage value (%) *'
                      : 'Discount amount (INR ₹) *'}
                  </label>
                  <input
                    id="disc-amount"
                    type="number"
                    min="1"
                    max={form.discountType === 'percentage' ? '100' : undefined}
                    step="0.01"
                    className={`${ui.input} ${errors.valueInput ? ui.inputError : ''}`}
                    value={form.valueInput}
                    readOnly={isArchived}
                    onChange={(e) => updateField('valueInput', e.target.value)}
                  />
                  {errors.valueInput ? (
                    <span className={styles.fieldError}>{errors.valueInput}</span>
                  ) : null}
                </div>

                {form.discountType === 'percentage' ? (
                  <div className={styles.field}>
                    <label htmlFor="disc-cap">Maximum discount cap (INR ₹)</label>
                    <input
                      id="disc-cap"
                      type="number"
                      min="0.01"
                      step="0.01"
                      className={`${ui.input} ${errors.maxDiscountRupees ? ui.inputError : ''}`}
                      value={form.maxDiscountRupees}
                      readOnly={isArchived}
                      placeholder="Optional cap"
                      onChange={(e) => updateField('maxDiscountRupees', e.target.value)}
                    />
                    {errors.maxDiscountRupees ? (
                      <span className={styles.fieldError}>{errors.maxDiscountRupees}</span>
                    ) : null}
                  </div>
                ) : null}

                <div className={styles.field}>
                  <label htmlFor="disc-min">Minimum purchase amount (INR ₹)</label>
                  <input
                    id="disc-min"
                    type="number"
                    min="0"
                    step="0.01"
                    className={`${ui.input} ${errors.minOrderRupees ? ui.inputError : ''}`}
                    value={form.minOrderRupees}
                    readOnly={isArchived}
                    onChange={(e) => updateField('minOrderRupees', e.target.value)}
                  />
                  {errors.minOrderRupees ? (
                    <span className={styles.fieldError}>{errors.minOrderRupees}</span>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="disc-scope">
            <div className={styles.panelHead}>
              <h2 id="disc-scope">Applicability</h2>
            </div>
            <div className={styles.panelBody}>
              <div className={styles.field}>
                <label htmlFor="disc-scope-select">Applies to</label>
                <select
                  id="disc-scope-select"
                  className={ui.select}
                  value={form.applicabilityScope}
                  disabled={isArchived}
                  onChange={(e) => updateField('applicabilityScope', e.target.value)}
                >
                  <option value="all">Entire catalogue</option>
                  <option value="products">Selected products</option>
                  <option value="categories">Selected categories</option>
                  <option value="collections">Selected collections</option>
                </select>
              </div>

              {form.applicabilityScope === 'products' ? (
                <div className={styles.pickerBox} role="group" aria-label="Select products">
                  {pickerControls('products')}
                  {catalogOptions.products.map((p) => {
                    const pid = p.publicId || p.id;
                    return (
                      <label className={styles.pickerOption} key={pid}>
                        <input
                          type="checkbox"
                          disabled={isArchived}
                          checked={form.productIds.includes(pid)}
                          onChange={() => toggleSelection('productIds', pid)}
                        />
                        <span>{p.name}</span>
                      </label>
                    );
                  })}
                </div>
              ) : null}

              {form.applicabilityScope === 'categories' ? (
                <div className={styles.pickerBox} role="group" aria-label="Select categories">
                  {catalogOptions.categories.map((c) => (
                    <label className={styles.pickerOption} key={c.slug}>
                      <input
                        type="checkbox"
                        disabled={isArchived}
                        checked={form.categorySlugs.includes(c.slug)}
                        onChange={() => toggleSelection('categorySlugs', c.slug)}
                      />
                      <span>{c.name}</span>
                    </label>
                  ))}
                </div>
              ) : null}

              {form.applicabilityScope === 'collections' ? (
                <div className={styles.pickerBox} role="group" aria-label="Select collections">
                  {catalogOptions.collections.map((c) => (
                    <label className={styles.pickerOption} key={c.slug}>
                      <input
                        type="checkbox"
                        disabled={isArchived}
                        checked={form.collectionSlugs.includes(c.slug)}
                        onChange={() => toggleSelection('collectionSlugs', c.slug)}
                      />
                      <span>{c.name}</span>
                    </label>
                  ))}
                </div>
              ) : null}

              {errors.applicability ? (
                <span className={styles.fieldError}>{errors.applicability}</span>
              ) : null}
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="disc-eligibility">
            <div className={styles.panelHead}>
              <h2 id="disc-eligibility">Customer eligibility</h2>
            </div>
            <div className={styles.panelBody}>
              <div className={styles.field}>
                <label htmlFor="disc-elig-select">Eligible shoppers</label>
                <select
                  id="disc-elig-select"
                  className={ui.select}
                  value={form.customerEligibility}
                  disabled={isArchived}
                  onChange={(e) => updateField('customerEligibility', e.target.value)}
                >
                  <option value="all">All eligible customers</option>
                  <option value="selected_customers">Selected customers</option>
                  <option value="first_order" disabled={business.isIntegrated}>
                    First-order customers (subject to backend support)
                  </option>
                </select>
              </div>

              {form.customerEligibility === 'selected_customers' ? (
                <div className={styles.pickerBox} role="group" aria-label="Select customers">
                  {pickerControls('customers')}
                  {catalogOptions.customers.map((c) => (
                    <label className={styles.pickerOption} key={c.id}>
                      <input
                        type="checkbox"
                        disabled={isArchived}
                        checked={form.selectedCustomerIds.includes(c.id)}
                        onChange={() => toggleSelection('selectedCustomerIds', c.id)}
                      />
                      <span>
                        {c.fullName} ({c.email})
                      </span>
                    </label>
                  ))}
                </div>
              ) : null}

              {errors.eligibility ? (
                <span className={styles.fieldError}>{errors.eligibility}</span>
              ) : null}
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="disc-limits">
            <div className={styles.panelHead}>
              <h2 id="disc-limits">Usage limits</h2>
            </div>
            <div className={styles.panelBody}>
              <div className={styles.fieldGrid2}>
                <div className={styles.field}>
                  <label htmlFor="disc-total-limit">Total redemption limit</label>
                  <input
                    id="disc-total-limit"
                    type="number"
                    min="1"
                    className={`${ui.input} ${errors.usageLimit ? ui.inputError : ''}`}
                    value={form.usageLimit}
                    readOnly={isArchived}
                    placeholder="Unlimited"
                    onChange={(e) => updateField('usageLimit', e.target.value)}
                  />
                  {errors.usageLimit ? (
                    <span className={styles.fieldError}>{errors.usageLimit}</span>
                  ) : null}
                </div>
                <div className={styles.field}>
                  <label htmlFor="disc-per-cust">Per-customer redemption limit</label>
                  <input
                    id="disc-per-cust"
                    type="number"
                    min="1"
                    className={`${ui.input} ${errors.perCustomerLimit ? ui.inputError : ''}`}
                    value={form.perCustomerLimit}
                    readOnly={isArchived}
                    placeholder="Unlimited"
                    onChange={(e) => updateField('perCustomerLimit', e.target.value)}
                  />
                  {errors.perCustomerLimit ? (
                    <span className={styles.fieldError}>{errors.perCustomerLimit}</span>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="disc-schedule">
            <div className={styles.panelHead}>
              <h2 id="disc-schedule">Schedule</h2>
            </div>
            <div className={styles.panelBody}>
              <div className={styles.fieldGrid2}>
                <div className={styles.field}>
                  <label htmlFor="disc-start">
                    Start date and time {business.isIntegrated ? '(UTC)' : '*'}{' '}
                  </label>
                  <input
                    id="disc-start"
                    type="datetime-local"
                    className={`${ui.input} ${errors.startsAt ? ui.inputError : ''}`}
                    value={form.startsAt}
                    readOnly={isArchived}
                    onChange={(e) => updateField('startsAt', e.target.value)}
                  />
                  {errors.startsAt ? (
                    <span className={styles.fieldError}>{errors.startsAt}</span>
                  ) : null}
                </div>
                <div className={styles.field}>
                  <label htmlFor="disc-end">
                    End date and time {business.isIntegrated ? '(UTC, optional)' : '*'}{' '}
                  </label>
                  <input
                    id="disc-end"
                    type="datetime-local"
                    className={`${ui.input} ${errors.endsAt ? ui.inputError : ''}`}
                    value={form.endsAt}
                    readOnly={isArchived}
                    onChange={(e) => updateField('endsAt', e.target.value)}
                  />
                  {errors.endsAt ? (
                    <span className={styles.fieldError}>{errors.endsAt}</span>
                  ) : null}
                </div>
              </div>
              <div className={styles.field}>
                <label htmlFor="disc-status-toggle">Promotion status</label>
                {business.isIntegrated ? (
                  <p className={styles.subMeta}>
                    Change status from the discounts list after saving.
                  </p>
                ) : null}
                <select
                  id="disc-status-toggle"
                  className={ui.select}
                  value={form.enabled ? 'enabled' : 'disabled'}
                  disabled={isArchived || business.isIntegrated}
                  onChange={(e) => updateField('enabled', e.target.value === 'enabled')}
                >
                  <option value="enabled">Enabled (active during schedule)</option>
                  <option value="disabled">Disabled (paused)</option>
                </select>
              </div>
            </div>
          </section>
        </form>

        <aside className={styles.summaryAside} aria-label="Promotion summary">
          <section className={styles.panel}>
            <div className={styles.panelHead}>
              <h2>Promotion summary</h2>
              <Badge tone={form.enabled && !isArchived ? 'success' : 'neutral'}>
                {isArchived ? 'Archived' : form.enabled ? 'Enabled' : 'Disabled'}
              </Badge>
            </div>
            <div className={styles.panelBody}>
              <p className={styles.summaryProse}>{summaryText}</p>
              <dl className={styles.summaryList}>
                <div>
                  <dt>Code</dt>
                  <dd>{form.code.trim().toUpperCase() || '—'}</dd>
                </div>
                <div>
                  <dt>Discount type</dt>
                  <dd>{form.discountType === 'percentage' ? 'Percentage' : 'Fixed INR'}</dd>
                </div>
                <div>
                  <dt>Applicability</dt>
                  <dd>{form.applicabilityScope}</dd>
                </div>
                <div>
                  <dt>Customer eligibility</dt>
                  <dd>{form.customerEligibility.replace('_', ' ')}</dd>
                </div>
              </dl>
            </div>
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={archiveConfirmOpen}
        title={`Archive promotion "${form.code}"?`}
        message="Archived promotions become read-only and cannot be re-enabled."
        confirmLabel="Archive promotion"
        confirmTone="danger"
        onCancel={() => setArchiveConfirmOpen(false)}
        onConfirm={handleConfirmArchive}
      />

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Discard unsaved promotion changes?"
        message="You have unsaved edits to this discount rule. Leaving now will discard them."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        confirmTone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </div>
  );
}
