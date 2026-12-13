import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';

const STOCK_BADGE = {
  in_stock: { tone: 'success', label: 'in_stock' },
  out_of_stock: { tone: 'error', label: 'out_of_stock' },
  missing: { tone: 'warning', label: 'Missing Inventory (Unavailable)' },
};

function generateIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `p18b-${globalThis.crypto.randomUUID()}`;
  }
  return `p18b-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function InventoryPage() {
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [availability, setAvailability] = useState('');
  const [notice, setNotice] = useState(null);

  const [lookupResult, setLookupResult] = useState(null);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [deltaInput, setDeltaInput] = useState('0');
  const [nextStockInput, setNextStockInput] = useState('0');
  const [reason, setReason] = useState('Restock batch');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [adjustError, setAdjustError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = adminPageTitle('Inventory');
  }, []);

  const fetchInventoryBundle = useCallback(
    async (signal) => {
      const [categories, inv] = await Promise.all([
        // Only load categories in local preview mode where the category filter dropdown renders;
        // avoids unnecessary 1+R taxonomy fan-out on API mount and every filter keystroke.
        adapter.isPreview ? adapter.listCategories({}, { signal }) : Promise.resolve([]),
        adapter.listInventory({ q, categoryId, availability }, { signal }),
      ]);
      return { categories, ...inv };
    },
    [adapter, q, categoryId, availability],
  );

  const {
    data: bundle,
    loading,
    error,
    reload: loadInventory,
  } = useAsyncResource(fetchInventoryBundle, { categories: [], items: [], history: [] });

  const categories = bundle.categories;
  const data = bundle;

  const openAdjust = (row) => {
    const baseline = Number.isSafeInteger(row.availableStock) ? row.availableStock : 0;
    setAdjustTarget(row);
    setDeltaInput('0');
    setNextStockInput(String(baseline));
    setReason('Restock batch');
    setIdempotencyKey(generateIdempotencyKey());
    setAdjustError('');
  };

  const handleDeltaChange = (val) => {
    setDeltaInput(val);
    setIdempotencyKey(generateIdempotencyKey());
    const parsedDelta = Number(val);
    const baseline = Number.isSafeInteger(adjustTarget?.availableStock)
      ? adjustTarget.availableStock
      : 0;
    if (val.trim() !== '' && Number.isSafeInteger(parsedDelta)) {
      setNextStockInput(String(baseline + parsedDelta));
    }
  };

  const handleNextStockChange = (val) => {
    setNextStockInput(val);
    setIdempotencyKey(generateIdempotencyKey());
    const parsedNext = Number(val);
    const baseline = Number.isSafeInteger(adjustTarget?.availableStock)
      ? adjustTarget.availableStock
      : 0;
    if (val.trim() !== '' && Number.isSafeInteger(parsedNext)) {
      setDeltaInput(String(parsedNext - baseline));
    }
  };

  const handleReasonChange = (val) => {
    setReason(val);
    setIdempotencyKey(generateIdempotencyKey());
  };

  const handleAdjustSubmit = async (e) => {
    e?.preventDefault?.();
    if (submitting || !adjustTarget) return;
    setAdjustError('');

    const baseline = Number.isSafeInteger(adjustTarget.availableStock)
      ? adjustTarget.availableStock
      : 0;
    const parsedNext = Number(nextStockInput);
    const parsedDelta = Number(deltaInput);

    if (!Number.isSafeInteger(parsedDelta) || parsedDelta === 0) {
      setAdjustError('Adjustment delta must be a nonzero safe integer.');
      return;
    }
    if (!Number.isSafeInteger(parsedNext) || parsedNext < 0) {
      setAdjustError('Resulting availableStock cannot be negative.');
      return;
    }
    if (!String(reason ?? '').trim() || String(reason).trim().length > 300) {
      setAdjustError('An adjustment reason (1–300 chars) is required.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await adapter.adjustInventory({
        variantId: adjustTarget.variantId,
        delta: parsedDelta,
        nextAvailableStock: parsedNext,
        currentAvailableStock: baseline,
        reason,
        idempotencyKey,
      });
      const updatedAvailable = res.inventory?.availableStock ?? parsedNext;
      setAdjustTarget(null);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Stock updated locally to ${updatedAvailable} units. Live reservations & stock mutations await Phase 16/17.`
          : `Stock updated to ${updatedAvailable} available units for ${adjustTarget.variantId}.`,
      });
      loadInventory();
    } catch (err) {
      // Intentionally retain idempotencyKey so transient retries replay cleanly without double-counting
      setAdjustError(err?.message || 'Unable to adjust stock.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectLookup = async () => {
    const target = q.trim();
    if (!target || typeof adapter.getInventoryItem !== 'function') return;
    try {
      const row = await adapter.getInventoryItem(target);
      setLookupResult({ found: true, row });
    } catch (err) {
      setLookupResult({ found: false, error: err?.message || 'Variant not found.' });
    }
  };

  const rootCategories = categories.filter((c) => !c.parentId);
  const inStockCount = data.items.filter((row) => row.stockStatus === 'in_stock').length;
  const outOfStockCount = data.items.filter((row) => row.stockStatus === 'out_of_stock').length;
  const missingRowCount = data.items.filter((row) => row.stockStatus === 'missing').length;
  const totalReservedUnits = data.items.reduce(
    (sum, row) => sum + (Number.isSafeInteger(row.reservedStock) ? row.reservedStock : 0),
    0,
  );
  const isFiltered = Boolean(q.trim() || categoryId || availability);
  const totalInApi = Number.isSafeInteger(data.meta?.totalItems)
    ? data.meta.totalItems
    : data.items.length;
  const isPaginated = Boolean(data.meta?.hasNextPage) || (data.meta?.totalPages ?? 1) > 1;
  const scopeSummaryText = loading
    ? 'Summary metrics reflect only inventory rows loaded into the current view.'
    : error
      ? 'Summary metrics are unavailable while inventory rows fail to load.'
      : isPaginated
        ? `Page view scope: page ${data.meta?.page ?? 1} of ${data.meta?.totalPages ?? '?'} (${data.items.length} shown of ${totalInApi} catalogue variants), not catalogue-wide totals.`
        : isFiltered
          ? `Filtered view scope: ${data.items.length} matching variants currently shown, not all variants.`
          : `Current view scope: all ${data.items.length} loaded variants.`;
  const metricVal = (val) => (loading || error ? '—' : val);

  return (
    <>
      <PageHeader
        eyebrow="Phase 16 Inventory Ledger"
        title="Inventory &amp; Stock Ledger"
        description="Tracks available and reserved stock per variant. Missing inventory rows are treated as unavailable for sale, never unlimited stock."
      />

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <p className={ui.subtext} style={{ margin: '0 0 0.5rem' }}>
        {scopeSummaryText}
      </p>

      <section className={ui.strip} aria-label="Loaded inventory status summary">
        <div className={ui.stripItem}>
          <div className={ui.stripLabel}>In Stock</div>
          <div className={ui.stripValue}>{metricVal(inStockCount)}</div>
          <div className={ui.stripNote}>Positive available in shown rows</div>
        </div>
        <div className={ui.stripItem}>
          <div className={ui.stripLabel}>Out of Stock</div>
          <div className={ui.stripValue}>{metricVal(outOfStockCount)}</div>
          <div className={ui.stripNote}>Initialized at 0 in shown rows</div>
        </div>
        <div className={ui.stripItem}>
          <div className={ui.stripLabel}>Missing Row</div>
          <div className={ui.stripValue}>{metricVal(missingRowCount)}</div>
          <div className={ui.stripNote}>Uninitialized in shown rows</div>
        </div>
        <div className={ui.stripItem}>
          <div className={ui.stripLabel}>Reserved Units</div>
          <div className={ui.stripValue}>{metricVal(totalReservedUnits)}</div>
          <div className={ui.stripNote}>Active reservations in shown rows</div>
        </div>
      </section>

      <section className={ui.panel}>
        <div className={ui.panelHead}>
          <div className={ui.filterBar}>
            <input
              type="search"
              className={ui.input}
              aria-label="Lookup SKU, product, or variant ID"
              placeholder="Search SKU, product name, variant ID…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setLookupResult(null);
              }}
            />
            {q.trim() && !adapter.isPreview ? (
              <button
                type="button"
                className={`${ui.btnSecondary} ${ui.btnSm}`}
                onClick={handleDirectLookup}
              >
                Lookup Variant
              </button>
            ) : null}
            {adapter.isPreview ? (
              <select
                className={ui.select}
                aria-label="Filter inventory by category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">All Categories</option>
                {rootCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              className={ui.select}
              aria-label="Filter inventory by availability"
              value={availability}
              onChange={(e) => setAvailability(e.target.value)}
            >
              <option value="">All Stock States</option>
              <option value="in_stock">in_stock</option>
              <option value="out_of_stock">out_of_stock</option>
              <option value="missing">Missing Inventory Row</option>
            </select>
          </div>
          <span className={ui.subtext}>
            {isPaginated
              ? `${data.items.length} shown · ${totalInApi} total`
              : `${data.items.length} variants`}
          </span>
        </div>

        {lookupResult ? (
          <div className={ui.panelBody} style={{ paddingBottom: 0 }}>
            {lookupResult.found ? (
              <NoticeBanner tone="info" onDismiss={() => setLookupResult(null)}>
                Variant <code>{lookupResult.row.variantId}</code>: {lookupResult.row.availableStock}{' '}
                available, {lookupResult.row.reservedStock} reserved ({lookupResult.row.stockStatus}
                {lookupResult.row.initialized ? '' : ', uninitialized'} ·{' '}
                {lookupResult.row.saleEnabled ? 'sale enabled' : 'sale disabled'}
                {lookupResult.row.variantStatus
                  ? ` · status: ${lookupResult.row.variantStatus}`
                  : ''}
                ).
              </NoticeBanner>
            ) : (
              <NoticeBanner tone="warning" onDismiss={() => setLookupResult(null)}>
                Direct lookup: {lookupResult.error}
              </NoticeBanner>
            )}
          </div>
        ) : null}

        {loading ? <LoadingState variant="table" label="Loading inventory balances…" /> : null}
        {!loading && error ? <ErrorState message={error} onRetry={loadInventory} /> : null}
        {!loading && !error && data.items.length === 0 ? (
          <EmptyState title="No inventory records match filters" />
        ) : null}

        {!loading && !error && data.items.length > 0 ? (
          <div
            className={ui.tableWrap}
            tabIndex={0}
            role="region"
            aria-label="Inventory balance ledger"
          >
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">SKU &amp; Variant</th>
                  <th scope="col">Product</th>
                  <th scope="col">Available</th>
                  <th scope="col">Reserved</th>
                  <th scope="col">Availability</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => {
                  const statusMeta = STOCK_BADGE[row.stockStatus] || STOCK_BADGE.missing;
                  return (
                    <tr key={row.variantId}>
                      <td>
                        <strong>{row.sku || row.variantId}</strong>
                        {row.sku ? (
                          <div className={ui.subtext}>
                            <code>{row.variantId}</code>
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {row.productName ? (
                          <>
                            <strong>{row.productName}</strong>
                            <div className={ui.subtext}>
                              {row.categoryName}
                              {row.productStatus === 'archived' ? ' · ' : ''}
                              {row.productStatus === 'archived' ? (
                                <Badge tone="error">Archived Product</Badge>
                              ) : row.productStatus === 'draft' ? (
                                <>
                                  {' · '}
                                  <Badge tone="info">Draft Product</Badge>
                                </>
                              ) : null}
                            </div>
                          </>
                        ) : (
                          <Link to={adminPath(`/products/${row.productId}/variants`)}>
                            <code>{row.productId}</code>
                          </Link>
                        )}
                      </td>
                      <td className="tabular">{row.availableStock ?? '—'}</td>
                      <td className="tabular">{row.reservedStock ?? '—'}</td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                          {row.variantStatus !== null && row.variantStatus !== undefined ? (
                            <Badge tone={row.variantStatus === 'active' ? 'neutral' : 'warning'}>
                              {`Variant: ${row.variantStatus}`}
                            </Badge>
                          ) : null}
                          <Badge tone={row.saleEnabled ? 'success' : 'warning'}>
                            {row.saleEnabled ? 'Sale enabled' : 'Sale disabled'}
                          </Badge>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`${ui.btnSecondary} ${ui.btnSm}`}
                          onClick={() => openAdjust(row)}
                        >
                          Adjust Stock
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className={ui.panel} aria-labelledby="inv-history-heading">
        <div className={ui.panelHead}>
          <h2 id="inv-history-heading" className={ui.panelTitle}>
            {adapter.isPreview
              ? 'Inventory Audit History (Preview)'
              : 'Latest Recorded Variant Adjustments'}
          </h2>
          <Badge tone="neutral">
            {adapter.isPreview ? 'Conceptual Log Only' : 'Inventory.lastAdjustment'}
          </Badge>
        </div>
        <div
          className={ui.tableWrap}
          tabIndex={0}
          role="region"
          aria-label="Latest recorded variant adjustments table"
        >
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Timestamp</th>
                <th scope="col">Variant / SKU</th>
                <th scope="col">Delta</th>
                <th scope="col">Reason</th>
                <th scope="col">Available</th>
              </tr>
            </thead>
            <tbody>
              {data.history.length ? (
                data.history.map((h) => (
                  <tr key={h.id}>
                    <td className={ui.subtext}>{h.timestamp}</td>
                    <td>
                      <code>{h.sku}</code>
                    </td>
                    <td className="tabular">{h.delta}</td>
                    <td>{h.reason}</td>
                    <td className="tabular">
                      {h.previousAvailable !== '—' ? `${h.previousAvailable} → ` : ''}
                      {h.nextAvailable}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className={ui.subtext}>
                    No recent stock adjustments recorded on loaded variants.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={Boolean(adjustTarget)}
        title={`Adjust Stock: ${adjustTarget?.sku || adjustTarget?.variantId || ''}`}
        onClose={() => setAdjustTarget(null)}
        footer={
          <>
            <button type="button" className={ui.btnSecondary} onClick={() => setAdjustTarget(null)}>
              Cancel
            </button>
            <button type="submit" form="stock-adjust-form" className={ui.btn} disabled={submitting}>
              {submitting
                ? 'Submitting…'
                : adapter.isPreview
                  ? 'Apply Local Preview'
                  : adjustError
                    ? 'Retry Same Request'
                    : 'Submit Adjustment'}
            </button>
          </>
        }
      >
        {adjustTarget ? (
          <form
            id="stock-adjust-form"
            onSubmit={handleAdjustSubmit}
            style={{ display: 'grid', gap: '0.75rem' }}
          >
            <NoticeBanner tone={adapter.isPreview ? 'warning' : 'info'}>
              {adapter.isPreview
                ? 'Local demonstration interaction only. Reservations & order stock deductions arrive in Phase 16/17.'
                : 'Atomic adjustment via POST /admin/inventory/:variantId/adjustments with Idempotency-Key replay protection.'}
            </NoticeBanner>
            <div className={ui.subtext}>
              Available: <strong className="tabular">{adjustTarget.availableStock ?? 0}</strong> ·
              Reserved: <strong className="tabular">{adjustTarget.reservedStock ?? 0}</strong> ·
              Status: <code>{adjustTarget.stockStatus}</code>
            </div>
            {adjustError ? <NoticeBanner tone="error">{adjustError}</NoticeBanner> : null}

            <div className={ui.grid2}>
              <div className={ui.field}>
                <label htmlFor="inv-delta">Adjustment Delta (+/- units)</label>
                <input
                  id="inv-delta"
                  type="number"
                  className={ui.input}
                  value={deltaInput}
                  onChange={(e) => handleDeltaChange(e.target.value)}
                />
                <span className={ui.hint}>
                  Current available: {adjustTarget.availableStock ?? 0}
                </span>
              </div>

              <div className={ui.field}>
                <label htmlFor="inv-next">New availableStock (non-negative integer)</label>
                <input
                  id="inv-next"
                  type="number"
                  min={0}
                  className={ui.input}
                  value={nextStockInput}
                  onChange={(e) => handleNextStockChange(e.target.value)}
                />
              </div>
            </div>

            <div className={ui.field}>
              <label htmlFor="inv-reason">Adjustment Reason *</label>
              <input
                id="inv-reason"
                className={ui.input}
                maxLength={300}
                value={reason}
                placeholder="Restock batch / Physical audit correction"
                onChange={(e) => handleReasonChange(e.target.value)}
              />
            </div>

            <div className={ui.subtext}>
              Idempotency-Key: <code>{idempotencyKey}</code>
            </div>
          </form>
        ) : null}
      </Modal>
    </>
  );
}
