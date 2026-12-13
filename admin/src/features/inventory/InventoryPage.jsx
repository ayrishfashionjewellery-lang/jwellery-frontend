import { useCallback, useEffect, useState } from 'react';
import {
  Boxes,
  CircleOff,
  Info,
  LockKeyhole,
  Package,
  RefreshCw,
  Search,
  Warehouse,
} from 'lucide-react';

import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';

import InventoryAdjustmentDrawer from './InventoryAdjustmentDrawer.jsx';
import {
  AdjustmentHistory,
  InventoryPagination,
  LedgerTable,
  StockStatus,
} from './InventoryLedger.jsx';
import {
  isStockQuantity,
  stockNumber,
  stockScopes,
  stockState,
  variantDescription,
} from './inventoryPresentation.js';
import styles from './InventoryStudio.module.css';

const defaultPageSize = 48;
const initialFilters = { q: '', category: '', stock: '' };
const metricIcons = [Package, CircleOff, Boxes, Warehouse];
const emptyItems = [];

function balanceText(row, key) {
  return stockState(row) !== 'missing' && isStockQuantity(row[key])
    ? stockNumber.format(row[key])
    : 'Unavailable';
}

function Summary({ rows, total, busy, error, preview }) {
  const counts = rows.reduce(
    (result, row) => {
      result[stockState(row)]++;
      if (stockState(row) !== 'missing') {
        if (
          result.reserved === null ||
          !isStockQuantity(row.reservedStock) ||
          !isStockQuantity(result.reserved + row.reservedStock)
        ) {
          result.reserved = null;
        } else {
          result.reserved += row.reservedStock;
        }
      }
      return result;
    },
    { in_stock: 0, out_of_stock: 0, missing: 0, reserved: 0 },
  );
  const metrics = [...stockScopes.slice(1), { value: 'reserved', label: 'Reserved units' }];
  const scope = preview
    ? `Summary covers ${stockNumber.format(rows.length)} preview variants.`
    : total === null
      ? `Summary covers ${stockNumber.format(rows.length)} loaded variants on this page.`
      : `Summary covers ${stockNumber.format(rows.length)} of ${stockNumber.format(total)} catalogue variants.`;
  return (
    <>
      <section className={styles.overview} aria-labelledby="inventory-overview">
        <header>
          <h2 id="inventory-overview">Inventory overview</h2>
          <span>{preview ? 'Local preview' : 'Current page'}</span>
        </header>
        <dl
          className={styles.metrics}
          aria-label="Loaded inventory status summary"
          aria-busy={busy}
        >
          {metrics.map(({ value, label }, index) => {
            const Icon = metricIcons[index];
            return (
              <div key={value}>
                <dt>
                  <Icon size={15} aria-hidden="true" />
                  {label}
                </dt>
                <dd>
                  {busy ? (
                    <span className={styles.metricSkeleton} aria-label="Loading" />
                  ) : error || counts[value] === null ? (
                    '—'
                  ) : (
                    stockNumber.format(counts[value])
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
        <p className={styles.scope}>
          {busy
            ? 'Loading this page’s stock balances…'
            : error
              ? 'Stock summary unavailable.'
              : scope}
        </p>
      </section>
      <section className={styles.distribution} aria-labelledby="stock-distribution">
        <h2 id="stock-distribution">Stock availability</h2>
        <div className={styles.track} aria-hidden="true" data-loading={busy}>
          {!busy &&
            !error &&
            stockScopes
              .slice(1)
              .map(({ value, tone }) =>
                counts[value] > 0 ? (
                  <span key={value} data-tone={tone} style={{ flexGrow: counts[value] }} />
                ) : null,
              )}
        </div>
        <ul aria-label="Stock distribution for this page">
          {stockScopes.slice(1).map(({ value, label, tone }) => (
            <li key={value} data-tone={tone}>
              <span className={styles.legendDot} />
              {label}
              <strong>{busy || error ? '—' : stockNumber.format(counts[value])}</strong>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function ExactLookup({ adapter, id, onClose }) {
  const fetch = useCallback((signal) => adapter.getInventoryItem(id, { signal }), [adapter, id]);
  const { data, loading, error, reload } = useAsyncResource(fetch);
  return (
    <section className={styles.lookup} aria-label="Exact variant lookup">
      <div className={styles.lookupHead}>
        <strong>Variant lookup</strong>
        <button className={styles.button} type="button" onClick={onClose}>
          Close lookup
        </button>
      </div>
      {loading ? (
        <LoadingState rows={1} label="Finding variant…" />
      ) : error ? (
        <ErrorState title="Unable to find variant" message={error} onRetry={reload} />
      ) : (
        data && (
          <p className={styles.lookupResult}>
            <strong>{data.variantId}</strong>
            <StockStatus row={data} />
            <span>{balanceText(data, 'availableStock')} available</span>
            <span>{balanceText(data, 'reservedStock')} reserved</span>
            {data.variantStatus && <span>Variant {data.variantStatus}</span>}
            {data.saleEnabled === false && <span>Sale disabled for variant</span>}
          </p>
        )
      )}
    </section>
  );
}

export default function InventoryPage() {
  const adapter = useCatalogueAdapter();
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [lookup, setLookup] = useState(null);
  const [target, setTarget] = useState(null);
  const [notice, setNotice] = useState(null);
  const preview = adapter.isPreview;

  useEffect(() => {
    document.title = adminPageTitle('Inventory');
  }, []);

  const fetchPage = useCallback(
    async (signal) => {
      try {
        return { page, result: await adapter.listInventory({ page, pageSize }, { signal }) };
      } catch (error) {
        if (signal.aborted) throw error;
        return { page, error: error?.message || 'Unable to load inventory.' };
      }
    },
    [adapter, page, pageSize],
  );
  const inventory = useAsyncResource(fetchPage);
  const fetchDirectory = useCallback(
    async (signal) => {
      const [products, categories] = await Promise.all([
        adapter
          .listProducts?.({ page: 1, pageSize: defaultPageSize }, { signal })
          .catch((error) => {
            if (signal.aborted) throw error;
            return null;
          }),
        preview ? adapter.listCategories({}, { signal }) : [],
      ]);
      return { products: products?.items ?? [], categories };
    },
    [adapter, preview],
  );
  const directory = useAsyncResource(fetchDirectory);
  const current = inventory.data?.page === page ? inventory.data : null;
  const loading = inventory.loading || !current;
  const result = current?.result;
  const error = current?.error;
  const meta = result?.hasServerPagination === false ? null : result?.meta;
  const total = isStockQuantity(meta?.totalItems) ? meta.totalItems : null;
  const products = new Map(
    (directory.data?.products ?? []).map((product) => [product.id || product.publicId, product]),
  );
  const loaded = (result?.items ?? emptyItems).map((row) => {
    const product = products.get(row.productId);
    return {
      ...row,
      productName: row.productName || product?.name,
      productStatus: row.productStatus || product?.status,
      image:
        row.image ||
        product?.images?.find(({ role }) => role === 'primary')?.url ||
        product?.images?.[0]?.url,
    };
  });
  const query = filters.q.trim().toLowerCase();
  const filtered = Boolean(query || filters.stock || filters.category);
  const matching = loaded.filter((row) => {
    if (filters.stock && stockState(row) !== filters.stock) return false;
    if (filters.category && row.categoryId !== filters.category) return false;
    if (!query) return true;
    return [
      row.productName,
      row.productId,
      row.sku,
      row.variantId,
      variantDescription(row.options),
      row.lastAdjustment?.reason,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(query);
  });
  const saleDifferences = loaded.some((row) => row.saleEnabled === true);
  const categories = directory.data?.categories?.filter((category) => !category.parentId) ?? [];

  function setFilter(field, value) {
    setFilters((previous) => ({ ...previous, [field]: value }));
    setPage(1);
    if (field === 'q') setLookup(null);
  }

  function clearFilters() {
    setFilters(initialFilters);
    setPage(1);
    setLookup(null);
  }

  function adjustSuccess(available, previewMutation) {
    const message = `Stock updated to ${stockNumber.format(available)} available units.`;
    setNotice(previewMutation ? `Preview only. ${message}` : message);
    setTarget(null);
    setLookup(null);
    inventory.reload();
  }

  return (
    <div className={styles.studio}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>AYRA / Operations</p>
          <h1>Inventory.</h1>
          <p>Manage product availability and variant stock.</p>
        </div>
        <button
          className={styles.button}
          type="button"
          disabled={loading}
          onClick={inventory.reload}
        >
          <RefreshCw
            className={loading ? styles.spinning : undefined}
            size={15}
            aria-hidden="true"
          />
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>
      {notice && (
        <NoticeBanner tone="success" onDismiss={() => setNotice(null)}>
          {notice}
        </NoticeBanner>
      )}
      <Summary
        rows={loading ? emptyItems : loaded}
        total={total}
        busy={loading}
        error={error}
        preview={preview}
      />
      <section className={styles.panel} aria-labelledby="stock-ledger">
        <header className={styles.panelHead}>
          <div>
            <h2 id="stock-ledger">Stock ledger</h2>
            <p>
              {preview
                ? 'Search and filter preview variants.'
                : 'Search and stock filters apply to the loaded page.'}
            </p>
          </div>
          {!loading && !error && total !== null && (
            <span>{stockNumber.format(total)} catalogue variants</span>
          )}
        </header>
        <div className={styles.scopes} role="group" aria-label="Stock status">
          {stockScopes.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={filters.stock === value}
              onClick={() => setFilter('stock', value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search product, SKU or variant"
              placeholder="Search product or SKU…"
              value={filters.q}
              onChange={(event) => setFilter('q', event.target.value)}
            />
          </label>
          {query && !preview && typeof adapter.getInventoryItem === 'function' && (
            <button
              className={styles.button}
              type="button"
              onClick={() =>
                setLookup({ id: filters.q.trim(), attempt: (lookup?.attempt ?? 0) + 1 })
              }
            >
              Find variant ID
            </button>
          )}
          {preview && categories.length > 0 && (
            <label className={styles.category}>
              Category
              <select
                value={filters.category}
                onChange={(event) => setFilter('category', event.target.value)}
              >
                <option value="">All categories</option>
                {categories.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {filtered && (
            <button type="button" className={styles.textButton} onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
        {lookup && (
          <ExactLookup
            key={lookup.attempt}
            id={lookup.id}
            adapter={adapter}
            onClose={() => setLookup(null)}
          />
        )}
        {loading ? (
          <LoadingState label="Loading inventory…" rows={5} />
        ) : error ? (
          <ErrorState title="Unable to load inventory" message={error} onRetry={inventory.reload} />
        ) : matching.length ? (
          <LedgerTable rows={matching} showSaleDifferences={saleDifferences} onAdjust={setTarget} />
        ) : (
          <EmptyState
            title={
              filtered
                ? 'No variants match on this page'
                : total === 0 || preview
                  ? 'No inventory variants yet'
                  : 'No variants on this page'
            }
            description={filtered ? 'Clear the filters or check another page.' : undefined}
            action={
              filtered && (
                <button type="button" className={styles.button} onClick={clearFilters}>
                  Clear filters
                </button>
              )
            }
          />
        )}
        {!error && (
          <InventoryPagination
            page={page}
            meta={
              meta ??
              (loading && inventory.data?.result?.hasServerPagination !== false
                ? inventory.data?.result?.meta
                : null)
            }
            loaded={loaded.length}
            matches={matching.length}
            filtered={filtered}
            busy={loading}
            onPage={setPage}
            pageSize={pageSize}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </section>
      <AdjustmentHistory
        records={result?.history ?? emptyItems}
        rows={loaded}
        preview={preview}
        loading={loading}
        error={error}
      />
      <details className={styles.notice}>
        <summary>
          <LockKeyhole size={15} aria-hidden="true" />
          <strong>Commercial purchasing is disabled.</strong>
          <span>
            <Info size={14} aria-hidden="true" /> Stock definitions
          </span>
        </summary>
        <p>
          Available is the balance outside reservations. Reserved units are held separately and are
          unaffected by stock adjustments. Uninitialized variants have no recorded balance.
          Adjustments require administrator write permissions.
        </p>
      </details>
      {target && (
        <InventoryAdjustmentDrawer
          row={target}
          adapter={adapter}
          onClose={() => setTarget(null)}
          onSuccess={adjustSuccess}
        />
      )}
    </div>
  );
}
