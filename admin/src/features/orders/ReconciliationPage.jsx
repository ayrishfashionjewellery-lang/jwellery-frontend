import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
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
import { useOrdersAdapter } from '../../hooks/useOrdersAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { RECONCILIATION_REASON_DESCRIPTIONS } from '../../services/adapters/ordersAdapter.js';
import ui from '../../styles/adminUi.module.css';
import { formatInrFromPaise } from '../../utils/formatters.js';

import {
  ORDER_STATE_TONE,
  PAYMENT_STATE_TONE,
  RESERVATION_STATE_TONE,
  formatOrderTimestamp,
} from './orderMeta.js';

export default function ReconciliationPage() {
  const ordersAdapter = useOrdersAdapter();
  const adminPath = useAdminPath();
  const [idInput, setIdInput] = useState('');
  const [appliedId, setAppliedId] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    document.title = adminPageTitle('Order Reconciliation');
  }, []);

  const fetchFlagged = useCallback(
    (signal) =>
      ordersAdapter.listOrders(
        {
          id: appliedId,
          reconciliationRequired: 'true',
          page,
          pageSize: 12,
        },
        { signal },
      ),
    [ordersAdapter, appliedId, page],
  );

  const {
    data: result,
    loading,
    error,
    reload,
  } = useAsyncResource(fetchFlagged, { items: [], meta: null });

  const handleLookup = (e) => {
    e.preventDefault();
    setAppliedId(idInput.trim());
    setPage(1);
  };

  const clearLookup = () => {
    setIdInput('');
    setAppliedId('');
    setPage(1);
  };

  const isStorageUnavailable = Boolean(error && /unavailable|503|commerce write/i.test(error));

  return (
    <>
      <PageHeader
        eyebrow="Phase 17 Exception Monitoring"
        title="Order Reconciliation Queue"
        description="Read-only monitoring of orders flagged with reconciliationRequired=true (payment-amount mismatches or late payment callbacks after reservation settlement)."
        actions={
          <div className={ui.rowActions}>
            <Link to={adminPath('/orders')} className={ui.btnSecondary}>
              All Orders
            </Link>
            <button type="button" className={ui.btnSecondary} onClick={reload}>
              <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <NoticeBanner tone="warning" title="Manual Investigation Only (Mutations Disabled)">
        Automated provider reconciliation and stock overrides remain disabled in production pending
        approved gateway workflows. Open individual orders to inspect full audit events, provider
        references, and exact reconciliation reasons.
      </NoticeBanner>

      <section className={ui.panel} aria-labelledby="recon-queue-heading">
        <div className={ui.panelHead}>
          <form onSubmit={handleLookup} className={ui.filterBar} style={{ flex: 1 }}>
            <h2
              id="recon-queue-heading"
              className={ui.panelTitle}
              style={{ marginRight: '0.5rem' }}
            >
              Flagged Orders
            </h2>
            <input
              type="search"
              className={ui.input}
              aria-label="Filter flagged orders by exact UUID"
              placeholder="Exact Order UUID"
              value={idInput}
              onChange={(e) => setIdInput(e.target.value)}
            />
            <button type="submit" className={`${ui.btnSecondary} ${ui.btnSm}`}>
              Lookup Flagged ID
            </button>
            {appliedId || idInput ? (
              <button
                type="button"
                className={`${ui.btnSecondary} ${ui.btnSm}`}
                onClick={clearLookup}
              >
                Clear
              </button>
            ) : null}
          </form>
          <span className={ui.subtext}>
            <strong className="tabular">{result.meta?.totalItems ?? 0}</strong> flagged
          </span>
        </div>

        {loading ? (
          <LoadingState variant="table" rows={2} label="Checking reconciliation queue…" />
        ) : null}

        {!loading && error && isStorageUnavailable ? (
          <div className={ui.panelBody}>
            <NoticeBanner
              tone="warning"
              title="Transactional Commerce Storage Unavailable (HTTP 503)"
            >
              {error}
            </NoticeBanner>
            <div style={{ marginTop: '0.75rem' }}>
              <button type="button" className={ui.btnSecondary} onClick={reload}>
                Retry
              </button>
            </div>
          </div>
        ) : null}

        {!loading && error && !isStorageUnavailable ? (
          <ErrorState message={error} onRetry={reload} />
        ) : null}

        {!loading && !error && result.items.length === 0 ? (
          <EmptyState
            title={
              appliedId
                ? 'Order UUID not flagged for reconciliation'
                : 'Zero orders require reconciliation'
            }
            description="No active payment mismatch or post-reservation confirmation anomalies matched this query."
            action={
              appliedId ? (
                <button type="button" className={ui.btnSecondary} onClick={clearLookup}>
                  Show All Flagged Orders
                </button>
              ) : null
            }
          />
        ) : null}

        {!loading && !error && result.items.length > 0 ? (
          <>
            <div
              className={ui.tableWrap}
              tabIndex={0}
              role="region"
              aria-label="Flagged reconciliation orders table"
            >
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th scope="col">Order ID</th>
                    <th scope="col">Placed At</th>
                    <th scope="col">Order State</th>
                    <th scope="col">Payment State</th>
                    <th scope="col">Reservation</th>
                    <th scope="col">Payable Total</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <Link to={adminPath(`/orders/${order.id}`)}>
                          <code>{order.id}</code>
                        </Link>
                      </td>
                      <td className={ui.subtext} style={{ whiteSpace: 'nowrap' }}>
                        {formatOrderTimestamp(order.placedAt)}
                      </td>
                      <td>
                        <Badge tone={ORDER_STATE_TONE[order.orderState] || 'neutral'}>
                          {order.orderState}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={PAYMENT_STATE_TONE[order.paymentState] || 'neutral'}>
                          {order.paymentState}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={RESERVATION_STATE_TONE[order.reservationState] || 'neutral'}>
                          {order.reservationState}
                        </Badge>
                      </td>
                      <td className="tabular">
                        {order.totals?.payablePaise !== null &&
                        order.totals?.payablePaise !== undefined
                          ? formatInrFromPaise(order.totals.payablePaise)
                          : 'Unavailable'}
                      </td>
                      <td>
                        <Link
                          to={adminPath(`/orders/${order.id}`)}
                          className={`${ui.btnSecondary} ${ui.btnSm}`}
                        >
                          Inspect Reason &amp; Audit
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={result.meta} onPageChange={setPage} />
          </>
        ) : null}
      </section>

      <section className={ui.panel} aria-labelledby="recon-reference-heading">
        <div className={ui.panelHead}>
          <h2 id="recon-reference-heading" className={ui.panelTitle}>
            Supported Backend Reconciliation Reasons
          </h2>
        </div>
        <div
          className={ui.tableWrap}
          tabIndex={0}
          role="region"
          aria-label="Supported backend reconciliation reasons table"
        >
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Reason Code</th>
                <th scope="col">Operational Description</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(RECONCILIATION_REASON_DESCRIPTIONS).map(([code, desc]) => (
                <tr key={code}>
                  <th scope="row">
                    <code>{code}</code>
                  </th>
                  <td className={ui.subtext}>{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
