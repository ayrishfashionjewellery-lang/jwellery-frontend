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
import {
  FULFILMENT_STATES,
  ORDER_STATES,
  PAYMENT_STATES,
  RESERVATION_STATES,
} from '../../services/adapters/ordersAdapter.js';
import ui from '../../styles/adminUi.module.css';
import { formatInrFromPaise } from '../../utils/formatters.js';

import {
  FULFILMENT_STATE_TONE,
  ORDER_STATE_TONE,
  PAYMENT_STATE_TONE,
  RESERVATION_STATE_TONE,
  formatOrderTimestamp,
} from './orderMeta.js';

export default function OrdersPage() {
  const ordersAdapter = useOrdersAdapter();
  const adminPath = useAdminPath();

  const [idInput, setIdInput] = useState('');
  const [appliedId, setAppliedId] = useState('');
  const [orderState, setOrderState] = useState('');
  const [paymentState, setPaymentState] = useState('');
  const [fulfilmentState, setFulfilmentState] = useState('');
  const [reservationState, setReservationState] = useState('');
  const [reconciliationRequired, setReconciliationRequired] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    document.title = adminPageTitle('Orders Monitoring');
  }, []);

  const fetchSummary = useCallback(
    async (signal) => {
      try {
        return await ordersAdapter.getOrderSummaryCounts({ signal });
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        return {
          available: false,
          unavailableReason: err?.message || 'Unable to load order summary metrics.',
          totalOrders: null,
          awaitingPaymentCount: null,
          awaitingFulfilmentCount: null,
          reconciliationCount: null,
        };
      }
    },
    [ordersAdapter],
  );

  const { data: summary, reload: reloadSummary } = useAsyncResource(fetchSummary, null);

  const fetchOrders = useCallback(
    (signal) =>
      ordersAdapter.listOrders(
        {
          id: appliedId,
          orderState,
          paymentState,
          fulfilmentState,
          reservationState,
          reconciliationRequired,
          page,
          pageSize: 12,
        },
        { signal },
      ),
    [
      ordersAdapter,
      appliedId,
      orderState,
      paymentState,
      fulfilmentState,
      reservationState,
      reconciliationRequired,
      page,
    ],
  );

  const {
    data: result,
    loading,
    error,
    reload: reloadOrders,
  } = useAsyncResource(fetchOrders, { items: [], meta: null });

  const handleRefresh = () => {
    reloadSummary();
    reloadOrders();
  };

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    setAppliedId(idInput.trim());
    setPage(1);
  };

  const clearAllFilters = () => {
    setIdInput('');
    setAppliedId('');
    setOrderState('');
    setPaymentState('');
    setFulfilmentState('');
    setReservationState('');
    setReconciliationRequired('');
    setPage(1);
  };

  const hasFilters = Boolean(
    appliedId ||
    orderState ||
    paymentState ||
    fulfilmentState ||
    reservationState ||
    reconciliationRequired,
  );

  const isStorageUnavailable = Boolean(
    error && (/unavailable|503|commerce write/i.test(error) || summary?.available === false),
  );

  return (
    <>
      <PageHeader
        eyebrow="Phase 17 Read-Only Monitoring"
        title="Orders Monitoring Queue"
        description="Read-only operational monitoring of transactional orders, payment status, inventory reservations, and reconciliation flags. Customer PII is omitted from list views."
        actions={
          <div className={ui.rowActions}>
            <Link to={adminPath('/reconciliation')} className={ui.btnSecondary}>
              Reconciliation Queue
            </Link>
            <button type="button" className={ui.btnSecondary} onClick={handleRefresh}>
              <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <NoticeBanner tone="info" title="Commercial Operations Blocked">
        Live commercial order placement, payment capture, shipping, cancellations, and refunds
        remain blocked pending business policy approval. Controls remain strictly read-only.
      </NoticeBanner>

      <section className={ui.strip} aria-label="Operational order summary">
        <div className={ui.stripItem}>
          <div className={ui.stripLabel}>Total Recorded Orders</div>
          <div className={ui.stripValue}>
            {summary?.available ? summary.totalOrders : 'Unavailable'}
          </div>
          <div className={ui.stripNote}>
            {summary?.available
              ? 'Authoritative server total across prepared storage'
              : 'Awaiting prepared replica-set commerce storage'}
          </div>
        </div>

        <div className={ui.stripItem}>
          <div className={ui.stripLabel}>Awaiting Payment</div>
          <div className={ui.stripValue}>
            {summary?.available ? summary.awaitingPaymentCount : 'Unavailable'}
          </div>
          <div className={ui.stripNote}>orderState: awaiting_payment</div>
        </div>

        <div className={ui.stripItem}>
          <div className={ui.stripLabel}>Awaiting Fulfilment</div>
          <div className={ui.stripValue}>
            {summary?.available ? summary.awaitingFulfilmentCount : 'Unavailable'}
          </div>
          <div className={ui.stripNote}>confirmed · fulfilmentState: unfulfilled</div>
        </div>

        <div className={ui.stripItem}>
          <div className={ui.stripLabel}>Reconciliation Required</div>
          <div className={ui.stripValue}>
            {summary?.available ? summary.reconciliationCount : 'Unavailable'}
          </div>
          <div className={ui.stripNote}>
            <Link to={adminPath('/reconciliation')} className={ui.inlineActionLink}>
              Inspect flagged orders
            </Link>
          </div>
        </div>
      </section>

      <section className={ui.panel}>
        <div className={ui.panelHead}>
          <form onSubmit={handleLookupSubmit} className={ui.filterBar} style={{ flex: 1 }}>
            <input
              type="search"
              className={ui.input}
              aria-label="Exact Order UUID lookup"
              placeholder="Exact Order UUID"
              value={idInput}
              onChange={(e) => setIdInput(e.target.value)}
            />
            <button type="submit" className={`${ui.btnSecondary} ${ui.btnSm}`}>
              Find Order
            </button>

            <select
              className={ui.select}
              aria-label="Filter by order state"
              value={orderState}
              onChange={(e) => {
                setOrderState(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Order States</option>
              {ORDER_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              className={ui.select}
              aria-label="Filter by payment state"
              value={paymentState}
              onChange={(e) => {
                setPaymentState(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Payment States</option>
              {PAYMENT_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              className={ui.select}
              aria-label="Filter by fulfilment state"
              value={fulfilmentState}
              onChange={(e) => {
                setFulfilmentState(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Fulfilment</option>
              {FULFILMENT_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              className={ui.select}
              aria-label="Filter by reservation state"
              value={reservationState}
              onChange={(e) => {
                setReservationState(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Reservations</option>
              {RESERVATION_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              className={ui.select}
              aria-label="Filter by reconciliation status"
              value={reconciliationRequired}
              onChange={(e) => {
                setReconciliationRequired(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Reconciliation</option>
              <option value="true">Reconciliation Required</option>
              <option value="false">Clear (No Flag)</option>
            </select>

            {hasFilters || idInput ? (
              <button
                type="button"
                className={`${ui.btnSecondary} ${ui.btnSm}`}
                onClick={clearAllFilters}
              >
                Clear Filters
              </button>
            ) : null}
          </form>

          <span className={ui.subtext}>
            {error ? (
              'Read unavailable'
            ) : (
              <>
                <strong className="tabular">{result.meta?.totalItems ?? 0}</strong> orders
              </>
            )}
          </span>
        </div>

        {loading ? <LoadingState variant="table" label="Loading orders ledger…" /> : null}

        {!loading && error && isStorageUnavailable ? (
          <div className={ui.panelBody}>
            <NoticeBanner
              tone="warning"
              title="Transactional Commerce Storage Unavailable (HTTP 503)"
            >
              {error.replace(/\.?$/, '.')} This indicates commerce storage or indexes are
              unprepared—not an empty order queue.
            </NoticeBanner>
            <div style={{ marginTop: '0.75rem' }}>
              <button type="button" className={ui.btnSecondary} onClick={handleRefresh}>
                Retry Storage Probe
              </button>
            </div>
          </div>
        ) : null}

        {!loading && error && !isStorageUnavailable ? (
          <ErrorState message={error} onRetry={handleRefresh} />
        ) : null}

        {!loading && !error && result.items.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No orders match current filters' : 'No recorded orders yet'}
            description={
              hasFilters
                ? 'Adjust exact order UUID lookup or lifecycle state filters.'
                : 'Authorized order read succeeded cleanly against prepared storage with zero orders.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  className={`${ui.btnSecondary} ${ui.btnSm}`}
                  onClick={clearAllFilters}
                >
                  Clear Filters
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
              aria-label="Orders monitoring queue table"
            >
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th scope="col">Order ID</th>
                    <th scope="col">Placed At</th>
                    <th scope="col">Order State</th>
                    <th scope="col">Payment</th>
                    <th scope="col">Reservation</th>
                    <th scope="col">Fulfilment</th>
                    <th scope="col">Reconciliation</th>
                    <th scope="col">Payable (INR)</th>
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
                        {order.sandbox ? (
                          <div className={ui.subtext}>
                            <Badge tone="neutral">Sandbox Record</Badge>
                          </div>
                        ) : null}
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
                      <td>
                        <Badge tone={FULFILMENT_STATE_TONE[order.fulfilmentState] || 'neutral'}>
                          {order.fulfilmentState}
                        </Badge>
                        {order.refundState === 'requested' ? (
                          <div className={ui.subtext}>
                            <Badge tone="info">refund requested</Badge>
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {order.reconciliationRequired ? (
                          <Badge tone="warning">Required</Badge>
                        ) : (
                          <span className={ui.subtext}>Clear</span>
                        )}
                      </td>
                      <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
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
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={result.meta} onPageChange={(next) => setPage(next)} />
          </>
        ) : null}
      </section>
    </>
  );
}
