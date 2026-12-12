import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Link, useParams } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useOrdersAdapter } from '../../hooks/useOrdersAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { RECONCILIATION_REASON_DESCRIPTIONS } from '../../services/adapters/ordersAdapter.js';
import ui from '../../styles/adminUi.module.css';
import { formatInrFromPaise, isSafeRenderableImageUrl } from '../../utils/formatters.js';

import {
  FULFILMENT_STATE_TONE,
  ORDER_STATE_TONE,
  PAYMENT_STATE_TONE,
  RESERVATION_STATE_TONE,
  formatMoneyOrUnknown,
  formatOrderTimestamp,
} from './orderMeta.js';

function formatLineOptions(options) {
  if (!options || typeof options !== 'object') return 'Standard';
  const parts = [];
  if (options.finish) parts.push(options.finish);
  if (options.size) parts.push(`Size ${options.size}`);
  if (options.lengthMm) parts.push(`${options.lengthMm}mm`);
  if (Array.isArray(options.other)) {
    for (const o of options.other) {
      if (o?.name && o?.value) parts.push(`${o.name}: ${o.value}`);
    }
  }
  return parts.length ? parts.join(' · ') : 'Standard';
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const ordersAdapter = useOrdersAdapter();
  const adminPath = useAdminPath();
  const [failedThumbUrls, setFailedThumbUrls] = useState(() => new Set());

  useEffect(() => {
    document.title = adminPageTitle(`Order ${id || ''}`);
  }, [id]);

  const fetchOrder = useCallback(
    (signal) => ordersAdapter.getOrderDetail(id, { signal }),
    [ordersAdapter, id],
  );
  const { data: order, loading, error, reload } = useAsyncResource(fetchOrder, null);

  const isStorageUnavailable = Boolean(error && /unavailable|503|commerce write/i.test(error));

  return (
    <>
      <PageHeader
        eyebrow="Phase 17 Order Snapshot"
        title={order ? `Order ${order.id}` : `Order ${id}`}
        description="Read-only inspection of immutable purchase snapshots, integer INR paise totals, reservation lifecycle, reconciliation metadata, and chronological audit log."
        actions={
          <div className={ui.rowActions}>
            <Link to={adminPath('/orders')} className={ui.btnSecondary}>
              Back to Orders
            </Link>
            <button type="button" className={ui.btnSecondary} onClick={reload}>
              <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <NoticeBanner tone="info" title="Commercial Actions Disabled">
        Payment overrides, manual settlement, shipping dispatch, commercial cancellations, and money
        refunds remain blocked. Customer direct PII (names, emails, phones, street lines) is
        excluded from order monitoring views.
      </NoticeBanner>

      {loading ? <LoadingState variant="detail" label="Loading immutable order snapshot…" /> : null}

      {!loading && error && isStorageUnavailable ? (
        <div className={ui.panel}>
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
        </div>
      ) : null}

      {!loading && error && !isStorageUnavailable ? (
        <ErrorState message={error} onRetry={reload} />
      ) : null}

      {!loading && !error && !order ? (
        <EmptyState
          title="Order not found"
          description="No order matching this UUID exists in transactional storage."
          action={
            <Link to={adminPath('/orders')} className={ui.btnSecondary}>
              Return to Orders
            </Link>
          }
        />
      ) : null}

      {!loading && !error && order ? (
        <>
          {order.reconciliationRequired ? (
            <NoticeBanner tone="warning" title="Manual Operational Attention Flagged">
              <strong>Reconciliation Reason:</strong>{' '}
              <code>{order.reconciliationReason || 'reconciliation_required'}</code> —{' '}
              {RECONCILIATION_REASON_DESCRIPTIONS[order.reconciliationReason] ||
                'Payment and order reservation lifecycle diverged. Automated settlement remains disabled pending approved provider workflow.'}
            </NoticeBanner>
          ) : null}

          {order.refundState === 'requested' ? (
            <NoticeBanner tone="info" title="Refund Request State Recorded Only">
              <code>refundState: requested</code> records an operator/customer request only. No
              funds have been returned or settled through a payment provider.
            </NoticeBanner>
          ) : null}

          <section className={ui.panel} aria-labelledby="order-overview-heading">
            <div className={ui.panelHead}>
              <h2 id="order-overview-heading" className={ui.panelTitle}>
                Order Overview
              </h2>
              <div className={ui.rowActions}>
                {order.sandbox ? <Badge tone="neutral">Sandbox Record</Badge> : null}
                <Badge tone={ORDER_STATE_TONE[order.orderState] || 'neutral'}>
                  order: {order.orderState}
                </Badge>
              </div>
            </div>
            <div className={ui.panelBody}>
              <dl className={ui.kvGrid} aria-label="Order overview details">
                <div className={ui.kvItem}>
                  <dt className={ui.kvLabel}>Public Order ID</dt>
                  <dd className={ui.kvValue}>
                    <code>{order.id}</code>
                  </dd>
                </div>
                <div className={ui.kvItem}>
                  <dt className={ui.kvLabel}>Placed Timestamp</dt>
                  <dd className={ui.kvValue}>{formatOrderTimestamp(order.placedAt)}</dd>
                </div>
                <div className={ui.kvItem}>
                  <dt className={ui.kvLabel}>Order State</dt>
                  <dd className={ui.kvValue}>
                    <Badge tone={ORDER_STATE_TONE[order.orderState] || 'neutral'}>
                      {order.orderState}
                    </Badge>
                  </dd>
                </div>
                <div className={ui.kvItem}>
                  <dt className={ui.kvLabel}>Refund State</dt>
                  <dd className={ui.kvValue}>
                    <Badge tone={order.refundState === 'requested' ? 'info' : 'neutral'}>
                      {order.refundState === 'requested'
                        ? 'requested (no funds returned)'
                        : order.refundState || 'none'}
                    </Badge>
                  </dd>
                </div>
                <div className={ui.kvItem}>
                  <dt className={ui.kvLabel}>Payment State</dt>
                  <dd className={ui.kvValue}>
                    <Badge tone={PAYMENT_STATE_TONE[order.paymentState] || 'neutral'}>
                      {order.paymentState}
                    </Badge>
                  </dd>
                </div>
                <div className={ui.kvItem}>
                  <dt className={ui.kvLabel}>Fulfilment State</dt>
                  <dd className={ui.kvValue}>
                    <Badge tone={FULFILMENT_STATE_TONE[order.fulfilmentState] || 'neutral'}>
                      {order.fulfilmentState}
                    </Badge>
                  </dd>
                </div>
                {order.deliveryRegion ? (
                  <div className={`${ui.kvItem} ${ui.kvItemWide}`}>
                    <dt className={ui.kvLabel}>Delivery Jurisdiction</dt>
                    <dd className={ui.kvValue}>
                      {[
                        order.deliveryRegion.city,
                        order.deliveryRegion.state,
                        order.deliveryRegion.country,
                      ]
                        .filter(Boolean)
                        .join(', ') || 'IN'}{' '}
                      <span className={ui.subtext}>
                        (Street address &amp; contact PII intentionally omitted)
                      </span>
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </section>

          <section className={ui.panel} aria-labelledby="order-lines-heading">
            <div className={ui.panelHead}>
              <h2 id="order-lines-heading" className={ui.panelTitle}>
                Purchased Items (Immutable Line Snapshots · {order.lines?.length ?? 0})
              </h2>
              <span className={ui.subtext}>
                Historical prices preserved independently of current catalogue edits or archival
              </span>
            </div>
            {!order.lines?.length ? (
              <EmptyState title="No order line snapshots attached" />
            ) : (
              <div
                className={ui.tableWrap}
                tabIndex={0}
                role="region"
                aria-label="Purchased item snapshots table"
              >
                <table className={ui.table}>
                  <thead>
                    <tr>
                      <th scope="col">Item Snapshot</th>
                      <th scope="col">SKU &amp; Variant</th>
                      <th scope="col">Selected Options</th>
                      <th scope="col">Qty</th>
                      <th scope="col">Unit Price</th>
                      <th scope="col">Line Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.lines.map((line, idx) => (
                      <tr key={`${line.variantId}-${idx}`}>
                        <td>
                          <div className={ui.itemCell}>
                            <div className={ui.thumb} aria-hidden="true">
                              {isSafeRenderableImageUrl(line.image?.url) &&
                              !failedThumbUrls.has(line.image.url) ? (
                                <img
                                  src={line.image.url}
                                  alt={line.image.alt || line.productName}
                                  className={ui.thumbImg}
                                  onError={() =>
                                    setFailedThumbUrls((prev) => {
                                      const next = new Set(prev);
                                      next.add(line.image.url);
                                      return next;
                                    })
                                  }
                                />
                              ) : (
                                line.productName?.slice(0, 1) || 'I'
                              )}
                            </div>
                            <div>
                              <strong>{line.productName}</strong>
                              <div className={ui.subtext}>
                                slug: <code>{line.slug}</code> · product:{' '}
                                <code>{line.productId}</code>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <strong>{line.sku || 'No SKU'}</strong>
                          <div className={ui.subtext}>
                            <code>{line.variantId}</code>
                          </div>
                        </td>
                        <td>{formatLineOptions(line.options)}</td>
                        <td className="tabular">{line.quantity}</td>
                        <td className="tabular">
                          {formatMoneyOrUnknown(line.unitPricePaise, formatInrFromPaise)}
                        </td>
                        <td className="tabular">
                          <strong>
                            {formatMoneyOrUnknown(line.lineSubtotalPaise, formatInrFromPaise)}
                          </strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className={ui.split2}>
            <section className={ui.panel} aria-labelledby="order-financials-heading">
              <div className={ui.panelHead}>
                <h2 id="order-financials-heading" className={ui.panelTitle}>
                  Financial Summary ({order.totals?.currency || 'INR'})
                </h2>
                <Badge tone={PAYMENT_STATE_TONE[order.paymentState] || 'neutral'}>
                  {order.paymentState}
                </Badge>
              </div>
              <div
                className={ui.tableWrap}
                tabIndex={0}
                role="region"
                aria-label="Financial summary table"
              >
                <table className={ui.table}>
                  <tbody>
                    <tr>
                      <th scope="row">Merchandise Subtotal</th>
                      <td className="tabular">
                        {formatMoneyOrUnknown(
                          order.totals?.merchandiseSubtotalPaise,
                          formatInrFromPaise,
                        )}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Shipping Charges</th>
                      <td className="tabular">
                        {formatMoneyOrUnknown(order.totals?.shippingPaise, formatInrFromPaise)}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Tax</th>
                      <td className="tabular">
                        {formatMoneyOrUnknown(order.totals?.taxPaise, formatInrFromPaise)}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Discount</th>
                      <td className="tabular">
                        {order.totals?.discountPaise !== null &&
                        order.totals?.discountPaise !== undefined &&
                        Number.isSafeInteger(order.totals.discountPaise)
                          ? `-${formatInrFromPaise(order.totals.discountPaise)}`
                          : 'Unavailable / Pending'}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Final Payable Total</th>
                      <td className="tabular">
                        <strong>
                          {formatMoneyOrUnknown(order.totals?.payablePaise, formatInrFromPaise)}
                        </strong>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <div>
              <section className={ui.panel} aria-labelledby="order-payment-heading">
                <div className={ui.panelHead}>
                  <h2 id="order-payment-heading" className={ui.panelTitle}>
                    Payment &amp; Reconciliation
                  </h2>
                </div>
                <div
                  className={ui.tableWrap}
                  tabIndex={0}
                  role="region"
                  aria-label="Payment and reconciliation table"
                >
                  <table className={ui.table}>
                    <tbody>
                      <tr>
                        <th scope="row">Payment State</th>
                        <td>
                          <Badge tone={PAYMENT_STATE_TONE[order.paymentState] || 'neutral'}>
                            {order.paymentState}
                          </Badge>
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Provider</th>
                        <td>{order.paymentProvider || 'None recorded'}</td>
                      </tr>
                      <tr>
                        <th scope="row">Provider Reference</th>
                        <td>
                          {order.paymentReference ? (
                            <code>{order.paymentReference}</code>
                          ) : (
                            'None recorded'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Reconciliation Flag</th>
                        <td>
                          {order.reconciliationRequired ? (
                            <Badge tone="warning">{order.reconciliationReason || 'Required'}</Badge>
                          ) : (
                            <span className={ui.subtext}>Clear</span>
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section className={ui.panel} aria-labelledby="order-reservation-heading">
                <div className={ui.panelHead}>
                  <h2 id="order-reservation-heading" className={ui.panelTitle}>
                    Inventory Reservation
                  </h2>
                  {order.reservation ? (
                    <Badge tone={RESERVATION_STATE_TONE[order.reservation.state] || 'neutral'}>
                      {order.reservation.state}
                    </Badge>
                  ) : null}
                </div>
                <div
                  className={ui.tableWrap}
                  tabIndex={0}
                  role="region"
                  aria-label="Inventory reservation table"
                >
                  <table className={ui.table}>
                    <tbody>
                      <tr>
                        <th scope="row">Reservation ID</th>
                        <td>
                          <code>{order.reservation?.id || '—'}</code>
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Authoritative State</th>
                        <td>
                          <Badge
                            tone={RESERVATION_STATE_TONE[order.reservation?.state] || 'neutral'}
                          >
                            {order.reservation?.state || 'Unknown'}
                          </Badge>
                          <div className={ui.subtext}>
                            Remains held until explicit backend settlement even if expiry passes.
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Expires At</th>
                        <td>{formatOrderTimestamp(order.reservation?.expiresAt)}</td>
                      </tr>
                      <tr>
                        <th scope="row">Last Changed</th>
                        <td>{formatOrderTimestamp(order.reservation?.changedAt)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>

          <div className={ui.split2}>
            <section className={ui.panel} aria-labelledby="order-fulfilment-heading">
              <div className={ui.panelHead}>
                <h2 id="order-fulfilment-heading" className={ui.panelTitle}>
                  Fulfilment &amp; Shipment
                </h2>
                <Badge tone={FULFILMENT_STATE_TONE[order.fulfilmentState] || 'neutral'}>
                  {order.fulfilmentState}
                </Badge>
              </div>
              <div
                className={ui.tableWrap}
                tabIndex={0}
                role="region"
                aria-label="Fulfilment and shipment table"
              >
                <table className={ui.table}>
                  <tbody>
                    <tr>
                      <th scope="row">Carrier Reference</th>
                      <td>{order.shipment?.carrierReference || 'Not dispatched'}</td>
                    </tr>
                    <tr>
                      <th scope="row">Tracking Reference</th>
                      <td>
                        {order.shipment?.trackingReference ? (
                          <code>{order.shipment.trackingReference}</code>
                        ) : (
                          'Not assigned'
                        )}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Prepared / Shipped / Delivered</th>
                      <td className={ui.subtext}>
                        {[
                          order.shipment?.preparedAt
                            ? `Prepared: ${formatOrderTimestamp(order.shipment.preparedAt)}`
                            : null,
                          order.shipment?.shippedAt
                            ? `Shipped: ${formatOrderTimestamp(order.shipment.shippedAt)}`
                            : null,
                          order.shipment?.deliveredAt
                            ? `Delivered: ${formatOrderTimestamp(order.shipment.deliveredAt)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'No shipment milestones recorded'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section className={ui.panel} aria-labelledby="order-audit-heading">
              <div className={ui.panelHead}>
                <h2 id="order-audit-heading" className={ui.panelTitle}>
                  Audit Timeline ({order.audit?.length ?? 0})
                </h2>
              </div>
              {!order.audit?.length ? (
                <div className={ui.panelBody}>
                  <p className={ui.subtext}>No chronological audit entries recorded.</p>
                </div>
              ) : (
                <div
                  className={ui.tableWrap}
                  tabIndex={0}
                  role="region"
                  aria-label="Order audit timeline table"
                >
                  <table className={ui.table}>
                    <thead>
                      <tr>
                        <th scope="col">Timestamp</th>
                        <th scope="col">Event</th>
                        <th scope="col">Actor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.audit.map((entry, idx) => (
                        <tr key={`${entry.event}-${entry.at}-${idx}`}>
                          <td className={ui.subtext} style={{ whiteSpace: 'nowrap' }}>
                            {formatOrderTimestamp(entry.at)}
                          </td>
                          <td>
                            <code>{entry.event}</code>
                          </td>
                          <td className={ui.subtext}>{entry.actor}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </>
  );
}
