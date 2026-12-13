import { useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Gem } from 'lucide-react';
import { Link } from 'react-router';

import { LoadingState } from '../../components/ui/StateBlocks.jsx';
import { useAdminPath } from '../../routes/adminPaths.js';
import { isSafeRenderableImageUrl } from '../../utils/formatters.js';
import {
  adjustmentTime,
  isLowStock,
  isStockQuantity,
  signedUnits,
  stockNumber,
  stockScopes,
  stockState,
  variantDescription,
} from './inventoryPresentation.js';
import styles from './InventoryStudio.module.css';

function Thumbnail({ url }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={styles.thumb} aria-hidden="true">
      {isSafeRenderableImageUrl(url) && !failed ? (
        <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <Gem size={17} strokeWidth={1.4} />
      )}
    </span>
  );
}

export function StockStatus({ row }) {
  const scope = stockScopes.find(({ value }) => value === stockState(row));
  return (
    <span className={styles.stockStatus} data-tone={scope.tone}>
      {scope.label}
    </span>
  );
}

export function LedgerTable({ rows, showSaleDifferences, onAdjust }) {
  const adminPath = useAdminPath();
  return (
    <div
      className={styles.viewport}
      role="region"
      aria-label="Inventory balance ledger"
      tabIndex={0}
    >
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Product / variant</th>
            <th scope="col" className={styles.quantity}>
              Available
            </th>
            <th scope="col" className={styles.quantity}>
              Reserved
            </th>
            <th scope="col" className={styles.stockColumn}>
              Stock status
            </th>
            <th scope="col" className={styles.actionColumn}>
              Action
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const variant = variantDescription(row.options);
            const missing = stockState(row) === 'missing';
            const product = row.productName || row.productId || 'Product details unavailable';
            return (
              <tr key={row.variantId}>
                <th scope="row">
                  <div className={styles.item}>
                    <Thumbnail key={row.image} url={row.image} />
                    <div className={styles.identity}>
                      {row.productId ? (
                        <Link to={adminPath(`/products/${row.productId}/variants`)} title={product}>
                          {product}
                        </Link>
                      ) : (
                        <strong>{product}</strong>
                      )}
                      {variant && <span title={variant}>{variant}</span>}
                      <span className={styles.sku} title={row.sku || row.variantId}>
                        {row.sku ? `SKU ${row.sku}` : `Variant ${row.variantId}`}
                      </span>
                      {row.productStatus && row.productStatus !== 'active' && (
                        <span>
                          {row.productStatus === 'archived' ? 'Archived product' : 'Draft product'}
                        </span>
                      )}
                      <span className={styles.mobileStock}>
                        <StockStatus row={row} />
                      </span>
                    </div>
                  </div>
                </th>
                <td className={`${styles.quantity} ${styles.available}`}>
                  {missing ? '—' : stockNumber.format(row.availableStock)}
                </td>
                <td className={`${styles.quantity} ${styles.reserved}`}>
                  {missing || !isStockQuantity(row.reservedStock)
                    ? '—'
                    : stockNumber.format(row.reservedStock)}
                </td>
                <td className={styles.stockColumn}>
                  <StockStatus row={row} />
                  {isLowStock(row) && (
                    <div className={styles.lowStockNote}>
                      Low stock ({row.availableStock} ≤ {row.lowStockThreshold ?? 3})
                    </div>
                  )}
                  {row.variantStatus && row.variantStatus !== 'active' && (
                    <div className={styles.secondary}>
                      {row.variantStatus === 'archived' ? 'Archived variant' : 'Draft variant'}
                    </div>
                  )}
                  {showSaleDifferences && row.saleEnabled === false && (
                    <div className={styles.secondary}>Sale disabled for variant</div>
                  )}
                </td>
                <td className={styles.actionColumn}>
                  <button
                    type="button"
                    className={styles.adjustButton}
                    onClick={() => onAdjust(row)}
                    aria-label={`Adjust stock for ${row.sku || row.variantId}`}
                  >
                    <span>Adjust</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                  {row.variantStatus && row.variantStatus !== 'active' && (
                    <span className={styles.mobileStock}>
                      {row.variantStatus === 'archived' ? 'Archived variant' : 'Draft variant'}
                    </span>
                  )}
                  {showSaleDifferences && row.saleEnabled === false && (
                    <span className={styles.mobileStock}>Sale disabled</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function InventoryPagination({
  page,
  meta,
  loaded,
  matches,
  filtered,
  busy,
  onPage,
  pageSize,
  onPageSize,
}) {
  const total = isStockQuantity(meta?.totalItems) ? meta.totalItems : null;
  const size = isStockQuantity(meta?.pageSize) && meta.pageSize > 0 ? meta.pageSize : null;
  const start = size ? (page - 1) * size + 1 : null;
  const pages = isStockQuantity(meta?.totalPages) ? meta.totalPages : 0;
  const first = pages <= 5 ? 1 : Math.max(1, Math.min(page - 1, pages - 2));
  const pageNumbers = Array.from({ length: pages <= 5 ? pages : 3 }, (_, index) => first + index);
  let copy = `${stockNumber.format(loaded)} variants on this page`;
  if (filtered)
    copy = `${stockNumber.format(matches)} matching on this page · ${stockNumber.format(loaded)} loaded`;
  else if (total !== null && loaded && start)
    copy = `Showing ${stockNumber.format(start)}–${stockNumber.format(start + loaded - 1)} of ${stockNumber.format(total)} variants`;
  else if (total === 0) copy = 'Showing 0 variants';

  return (
    <footer className={styles.pagination}>
      <span>{busy ? 'Loading inventory…' : copy}</span>
      {total !== null && total > 0 && (
        <label className={styles.pageSize} htmlFor="inventory-page-size">
          Rows per page
          <select
            id="inventory-page-size"
            value={pageSize}
            disabled={busy}
            onChange={(event) => onPageSize(Number(event.target.value))}
          >
            {[15, 25, 48].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      )}
      {pages > 1 || page > 1 || meta?.hasNextPage ? (
        <nav aria-label="Inventory pagination">
          <button
            type="button"
            className={styles.button}
            disabled={busy || page === 1}
            onClick={() => onPage(page - 1)}
          >
            <ChevronLeft size={15} aria-hidden="true" /> Previous
          </button>
          {pageNumbers.map((number) => (
            <button
              type="button"
              className={styles.pageNumber}
              key={number}
              aria-label={`Page ${number}`}
              aria-current={number === page ? 'page' : undefined}
              disabled={busy}
              onClick={() => onPage(number)}
            >
              {number}
            </button>
          ))}
          <button
            type="button"
            className={styles.button}
            disabled={busy || !meta?.hasNextPage}
            onClick={() => onPage(page + 1)}
          >
            Next <ChevronRight size={15} aria-hidden="true" />
          </button>
        </nav>
      ) : null}
    </footer>
  );
}

export function AdjustmentHistory({ records, rows, preview, loading, error }) {
  const byVariant = new Map(rows.map((row) => [row.variantId, row]));
  return (
    <section className={styles.panel} aria-labelledby="inventory-history">
      <header className={styles.panelHead}>
        <div>
          <h2 id="inventory-history">Recent stock adjustments</h2>
          <p>
            {preview
              ? 'Local preview activity'
              : 'Latest recorded adjustment per variant on this page'}
          </p>
        </div>
      </header>
      {loading ? (
        <LoadingState label="Loading recent adjustments…" rows={2} />
      ) : error ? (
        <p className={styles.historyState}>Recent adjustments are unavailable.</p>
      ) : records.length === 0 ? (
        <div className={styles.historyState}>
          <strong>No recent adjustments.</strong>
          <p>Recorded stock adjustments will appear here.</p>
        </div>
      ) : (
        <div
          className={styles.historyViewport}
          role="region"
          tabIndex={0}
          aria-label="Recent stock adjustment records"
        >
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Recorded</th>
                <th scope="col">Product / variant</th>
                <th scope="col">Change</th>
                <th scope="col">Reason</th>
                <th scope="col" className={styles.quantity}>
                  {preview ? 'Resulting available' : 'Current available'}
                </th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => {
                const row = byVariant.get(record.variantId ?? record.sku);
                return (
                  <tr key={record.id}>
                    <td>{preview ? record.timestamp : adjustmentTime(record.timestamp)}</td>
                    <td>
                      {row?.productName ||
                        record.productName ||
                        record.sku ||
                        'Variant unavailable'}
                      {row?.productName && (
                        <div className={styles.secondary}>{row.sku || row.variantId}</div>
                      )}
                    </td>
                    <td>
                      <span className={styles.delta} data-positive={Number(record.delta) > 0}>
                        {signedUnits(record.delta)}
                      </span>
                    </td>
                    <td>{record.reason || 'Reason unavailable'}</td>
                    <td className={styles.quantity}>
                      {isStockQuantity(record.nextAvailable)
                        ? stockNumber.format(record.nextAvailable)
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
