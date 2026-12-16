import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, Flag, Package } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { EmptyState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useOrdersAdapter } from '../../hooks/useOrdersAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { RECONCILIATION_REASON_DESCRIPTIONS } from '../../services/adapters/ordersAdapter.js';
import { formatInrFromPaise, isSafeRenderableImageUrl } from '../../utils/formatters.js';

import {
  FULFILMENT_STATE_TONE,
  ORDER_STATE_TONE,
  PAYMENT_STATE_TONE,
  RESERVATION_STATE_TONE,
  formatMoneyOrUnknown,
  formatOrderTimestamp,
  orderLabel,
} from './orderMeta.js';
import { OperationsNotice, OrderError, OrderStatus, RefreshOrders } from './OrderStudioUi.jsx';
import styles from './OrdersStudio.module.css';

const money = (paise) => formatMoneyOrUnknown(paise, formatInrFromPaise);

function formatLineOptions(options) {
  if (!options || typeof options !== 'object') return 'Standard';
  const parts = [];
  if (options.finish) parts.push(options.finish);
  if (options.size) parts.push(`Size ${options.size}`);
  if (options.lengthMm) parts.push(`${options.lengthMm}mm`);
  if (Array.isArray(options.other)) {
    for (const option of options.other) {
      if (option?.name && option?.value) parts.push(`${option.name}: ${option.value}`);
    }
  }
  return parts.join(' · ') || 'Standard';
}

function Disclosure({ title, children, initialOpen = false }) {
  return (
    <details className={styles.detailPanel} open={initialOpen}>
      <summary>
        <h2>{title}</h2>
        <ChevronDown size={17} aria-hidden="true" />
      </summary>
      <div className={styles.detailContent}>{children}</div>
    </details>
  );
}

function Facts({ rows }) {
  return (
    <dl className={styles.facts}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? 'Unavailable'}</dd>
        </div>
      ))}
    </dl>
  );
}

function OrderItem({ line }) {
  const [failed, setFailed] = useState(false);
  return (
    <li className={styles.lineItem}>
      <div className={styles.lineImage}>
        {!failed && isSafeRenderableImageUrl(line.image?.url) ? (
          <img src={line.image.url} alt="" onError={() => setFailed(true)} />
        ) : (
          <Package size={21} aria-hidden="true" />
        )}
      </div>
      <div>
        <strong>{line.productName || 'Item unavailable'}</strong>
        <p>
          {formatLineOptions(line.options)}
          {line.sku ? ` · SKU ${line.sku}` : ''}
        </p>
      </div>
      <div className={styles.linePrice}>
        <strong>{money(line.lineSubtotalPaise)}</strong>
        <span>
          {line.quantity ?? '—'} × {money(line.unitPricePaise)}
        </span>
      </div>
    </li>
  );
}

function Inspection({ order }) {
  const adminPath = useAdminPath();
  const totals = order.totals;
  const reservation = order.reservation;
  const shipment = order.shipment;
  const region = order.deliveryRegion;
  const scope =
    order.sandbox === true
      ? 'Sandbox only'
      : order.sandbox === false
        ? 'Commercial record'
        : 'Unavailable';

  return (
    <>
      <section className={styles.detailOverview} aria-labelledby="inspection-overview">
        <div className={styles.overviewHead}>
          <h2 id="inspection-overview">Order overview</h2>
          <span>{scope}</span>
        </div>
        <div className={styles.detailPrimary}>
          <div>
            <span>Recorded</span>
            <strong>{formatOrderTimestamp(order.placedAt)}</strong>
          </div>
          <div>
            <span>Order total</span>
            <strong className={styles.detailTotal}>{money(totals?.payablePaise)}</strong>
          </div>
        </div>
        <dl className={styles.detailStatuses} aria-label="Order, payment and fulfilment status">
          <div>
            <dt>Order</dt>
            <dd>
              <OrderStatus value={order.orderState} tones={ORDER_STATE_TONE} />
            </dd>
          </div>
          <div>
            <dt>Payment</dt>
            <dd>
              <OrderStatus value={order.paymentState} tones={PAYMENT_STATE_TONE} />
            </dd>
          </div>
          <div>
            <dt>Fulfilment</dt>
            <dd>
              <OrderStatus value={order.fulfilmentState} tones={FULFILMENT_STATE_TONE} />
            </dd>
          </div>
        </dl>
      </section>

      {order.reconciliationRequired && (
        <aside className={styles.attentionNotice} aria-label="Reconciliation flag">
          <div>
            <Flag size={16} aria-hidden="true" />
            <strong>Reconciliation required</strong>
          </div>
          <p>
            {RECONCILIATION_REASON_DESCRIPTIONS[order.reconciliationReason] ||
              'This order requires a reconciliation review.'}
          </p>
          <Link to={adminPath('/reconciliation')}>
            Reconciliation queue <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </aside>
      )}

      {order.refundState === 'requested' && (
        <aside className={styles.attentionNotice}>
          <strong>Refund requested</strong>
          <p>No funds have been returned.</p>
        </aside>
      )}

      <Disclosure
        title={`Order items${Array.isArray(order.lines) ? ` (${order.lines.length})` : ''}`}
        initialOpen
      >
        {order.lines?.length ? (
          <ul className={styles.items}>
            {order.lines.map((line, index) => (
              <OrderItem key={`${line.variantId}-${index}`} line={line} />
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>
            {Array.isArray(order.lines)
              ? 'No items are recorded for this order.'
              : 'Order items are unavailable.'}
          </p>
        )}
      </Disclosure>

      <div className={styles.detailGrid}>
        <Disclosure title="Payment information">
          <Facts
            rows={[
              [
                'Payment state',
                <OrderStatus value={order.paymentState} tones={PAYMENT_STATE_TONE} />,
              ],
              ['Provider', order.paymentProvider],
              ['Merchandise subtotal', money(totals?.merchandiseSubtotalPaise)],
              ['Shipping charges', money(totals?.shippingPaise)],
              ['Tax', money(totals?.taxPaise)],
              [
                'Discount',
                Number.isSafeInteger(totals?.discountPaise) && totals.discountPaise !== 0
                  ? `−${money(Math.abs(totals.discountPaise))}`
                  : money(totals?.discountPaise),
              ],
              ['Final payable total', money(totals?.payablePaise)],
              ['Refund state', orderLabel(order.refundState)],
            ]}
          />
        </Disclosure>

        <Disclosure title="Inventory reservations">
          <Facts
            rows={[
              [
                'Reservation state',
                <OrderStatus value={reservation?.state} tones={RESERVATION_STATE_TONE} />,
              ],
              ['Expires', formatOrderTimestamp(reservation?.expiresAt)],
              ['Last changed', formatOrderTimestamp(reservation?.changedAt)],
            ]}
          />
          {reservation?.state === 'held' && (
            <p className={styles.muted}>
              Stock remains held until the reservation is settled, even after its expiry time.
            </p>
          )}
        </Disclosure>

        <Disclosure title="Fulfilment and shipment">
          <Facts
            rows={[
              [
                'Fulfilment state',
                <OrderStatus value={order.fulfilmentState} tones={FULFILMENT_STATE_TONE} />,
              ],
              [
                'Delivery region',
                (region &&
                  [region.city, region.state, region.country].filter(Boolean).join(', ')) ||
                  null,
              ],
              ['Carrier reference', shipment?.carrierReference],
              ['Tracking reference', shipment?.trackingReference],
              ...[
                ['Prepared', shipment?.preparedAt],
                ['Packed', shipment?.packedAt],
                ['Shipped', shipment?.shippedAt],
                ['Delivered', shipment?.deliveredAt],
              ]
                .filter(([, value]) => value)
                .map(([label, value]) => [label, formatOrderTimestamp(value)]),
              ['Payment method', order.paymentMethod],
              ['Order number', order.orderNumber],
              ['Amount paid (paise)', Number.isSafeInteger(order.amountPaidPaise) ? String(order.amountPaidPaise) : null],
            ]}
          />
        </Disclosure>

        <Disclosure title="Reconciliation details">
          <Facts
            rows={[
              [
                'Review status',
                order.reconciliationRequired === true
                  ? 'Required'
                  : order.reconciliationRequired === false
                    ? 'Clear'
                    : 'Unavailable',
              ],
              ['Reason', order.reconciliationReason],
            ]}
          />
          <Link className={styles.inspect} to={adminPath('/reconciliation')}>
            Open reconciliation queue <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </Disclosure>
      </div>

      <Disclosure title="Technical identifiers">
        <Facts
          rows={[
            ['Full order ID', <code>{order.id}</code>],
            ['Reservation ID', reservation?.id ? <code>{reservation.id}</code> : null],
            [
              'Payment reference',
              order.paymentReference ? <code>{order.paymentReference}</code> : null,
            ],
          ]}
        />
        {order.lines?.length > 0 && (
          <ul className={styles.identifierList}>
            {order.lines.map((line, i) => (
              <li key={`${line.variantId}-${i}`}>
                <strong>{line.productName}</strong>
                <span>
                  Product <code>{line.productId || 'Unavailable'}</code>
                </span>
                <span>
                  Variant <code>{line.variantId || 'Unavailable'}</code>
                </span>
                <span>
                  Slug <code>{line.slug || 'Unavailable'}</code>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Disclosure>

      {order.audit?.length > 0 && (
        <Disclosure title={`Recorded activity (${order.audit.length})`}>
          <ul className={styles.identifierList}>
            {order.audit.map((entry, index) => (
              <li key={`${entry.event}-${entry.at}-${index}`}>
                <strong>{entry.event}</strong>
                <span>
                  {formatOrderTimestamp(entry.at)} · {entry.actor}
                </span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </>
  );
}

function FulfilmentControls({ order, onAction, busy }) {
  const state = order.fulfilmentState;
  const confirmed = order.orderState === 'confirmed';
  if (!confirmed || order.reconciliationRequired) return null;
  const actions = [];
  if (state === 'unfulfilled') actions.push({ action: 'prepare', label: 'Mark processing' });
  if (state === 'processing') actions.push({ action: 'pack', label: 'Mark packed' });
  if (state === 'packed' || (order.sandbox && state === 'processing')) {
    actions.push({ action: 'ship', label: 'Mark shipped', needsTracking: true });
  }
  if (state === 'shipped') actions.push({ action: 'deliver', label: 'Mark delivered' });
  if (!actions.length) return null;
  return (
    <div className={styles.detailPanel} data-testid="fulfilment-controls">
      <h2>Fulfilment actions</h2>
      <div className={styles.detailContent}>
        {actions.map((item) => (
          <button
            key={item.action}
            type="button"
            className={styles.inspect}
            disabled={busy}
            onClick={() => {
              if (item.needsTracking) {
                const carrierReference = window.prompt('Carrier reference');
                const trackingReference = window.prompt('Tracking reference');
                if (!carrierReference || !trackingReference) return;
                onAction({ action: 'ship', carrierReference, trackingReference });
                return;
              }
              onAction({ action: item.action });
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function OrderInspectionRoute({ id }) {
  const adapter = useOrdersAdapter();
  const adminPath = useAdminPath();
  const fetch = useCallback((signal) => adapter.getOrderDetail(id, { signal }), [adapter, id]);
  const { data: order, loading, error, reload } = useAsyncResource(fetch);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const notFound = !loading && ((!order && !error) || /not found/i.test(error));

  const runFulfilment = useCallback(
    async (body) => {
      setBusy(true);
      setActionError(null);
      try {
        await adapter.updateFulfilment(id, body);
        reload();
      } catch (err) {
        setActionError(err?.message || 'Fulfilment update failed');
      } finally {
        setBusy(false);
      }
    },
    [adapter, id, reload],
  );

  useEffect(() => {
    document.title = adminPageTitle('Order inspection');
  }, []);
  return (
    <div className={styles.studio}>
      <Link className={styles.inspect} to={adminPath('/orders')}>
        <ArrowLeft size={15} aria-hidden="true" /> Back to orders
      </Link>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Ayrish Jewels</p>
          <h1>Order inspection</h1>
          <p className={styles.subtitle}>
            Order {order?.orderNumber || (id ? `${id.slice(0, 8)}…${id.slice(-4)}` : 'unavailable')}
          </p>
        </div>
        <RefreshOrders busy={loading || busy} onClick={reload} />
      </header>
      <OperationsNotice />
      {loading ? (
        <section className={styles.records}>
          <LoadingState label="Loading order details…" variant="detail" />
        </section>
      ) : notFound ? (
        <section className={styles.records}>
          <EmptyState title="Order not found" description="No authorized order matches this ID." />
        </section>
      ) : error ? (
        <section className={styles.records}>
          <OrderError message={error} onRetry={reload} />
        </section>
      ) : (
        <>
          <FulfilmentControls order={order} onAction={runFulfilment} busy={busy} />
          {actionError && <OrderError message={actionError} onRetry={reload} />}
          <Inspection order={order} />
        </>
      )}
      <p className={styles.privacy}>Customer contact and street lines remain protected on list views</p>
    </div>
  );
}

export default function OrderDetailPage() {
  const { id } = useParams();
  return <OrderInspectionRoute key={id} id={id} />;
}
