import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, Flag, Package } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { ADMIN_CANCEL_REASONS } from '@jewellery/shared/commerce';
import { EmptyState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useOrdersAdapter } from '../../hooks/useOrdersAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { RECONCILIATION_REASON_DESCRIPTIONS } from '../../services/adapters/ordersAdapter.js';
import { formatInrFromPaise, isSafeRenderableImageUrl } from '../../utils/formatters.js';

import AdminOrderTracking from './AdminOrderTracking.jsx';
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

function formatAddress(address) {
  if (!address || typeof address !== 'object') return null;
  return [
    address.line1,
    address.line2,
    address.area,
    [address.city, address.state, address.pinCode].filter(Boolean).join(', '),
    address.country,
    address.landmark ? `Landmark: ${address.landmark}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

function canAdminCancelOrder(order) {
  if (!order || order.reconciliationRequired) return false;
  if (!['unfulfilled', 'processing'].includes(order.fulfilmentState)) return false;
  if (order.paymentMethod === 'pay_later' && order.sandbox === false) {
    return order.orderState === 'confirmed' && ['pending', 'paid'].includes(order.paymentState);
  }
  return (
    ['awaiting_payment', 'expired'].includes(order.orderState) &&
    ['pending', 'failed'].includes(order.paymentState)
  );
}

function Inspection({ order }) {
  const adminPath = useAdminPath();
  const totals = order.totals;
  const reservation = order.reservation;
  const shipment = order.shipment;
  const address = order.deliveryAddress;
  const contact = order.contact;
  const scope =
    order.sandbox === true
      ? 'Sandbox only'
      : order.sandbox === false
        ? 'Commercial record'
        : 'Unavailable';
  const merchandiseLabel =
    order.shippingConfirmation === 'pending_team' || order.taxConfirmation === 'pending_team'
      ? 'Merchandise subtotal'
      : 'Order total';
  const merchandiseValue =
    order.shippingConfirmation === 'pending_team' || order.taxConfirmation === 'pending_team'
      ? totals?.merchandiseSubtotalPaise
      : totals?.payablePaise;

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
            <span>{merchandiseLabel}</span>
            <strong className={styles.detailTotal}>{money(merchandiseValue)}</strong>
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
        <Disclosure title="Customer and delivery" initialOpen>
          <Facts
            rows={[
              ['Customer', contact?.fullName],
              ['Email', contact?.email],
              ['Mobile', contact?.mobile],
              [
                'Delivery address',
                formatAddress(address) ? (
                  <span style={{ whiteSpace: 'pre-line' }}>{formatAddress(address)}</span>
                ) : null,
              ],
              [
                'Map coordinates',
                Number.isFinite(address?.latitude) && Number.isFinite(address?.longitude)
                  ? `${address.latitude}, ${address.longitude}`
                  : null,
              ],
            ]}
          />
        </Disclosure>

        <Disclosure title="Payment information">
          <Facts
            rows={[
              [
                'Payment state',
                <OrderStatus value={order.paymentState} tones={PAYMENT_STATE_TONE} />,
              ],
              ['Payment method', order.paymentMethod === 'pay_later' ? 'Pay Later' : order.paymentMethod],
              ['Amount collected', money(order.amountPaidPaise ?? 0)],
              ['Provider', order.paymentProvider],
              ['Merchandise subtotal', money(totals?.merchandiseSubtotalPaise)],
              [
                'Shipping charges',
                order.shippingConfirmation === 'pending_team'
                  ? 'Confirmed by team'
                  : money(totals?.shippingPaise),
              ],
              [
                'Tax',
                order.taxConfirmation === 'pending_team'
                  ? 'Confirmed by team'
                  : money(totals?.taxPaise),
              ],
              [
                'Discount',
                Number.isSafeInteger(totals?.discountPaise) && totals.discountPaise !== 0
                  ? `−${money(Math.abs(totals.discountPaise))}`
                  : money(totals?.discountPaise),
              ],
              [
                order.shippingConfirmation === 'pending_team' ||
                order.taxConfirmation === 'pending_team'
                  ? 'Merchandise due (final charges pending)'
                  : 'Final payable total',
                money(totals?.payablePaise),
              ],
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
              ['Order number', order.orderNumber],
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

      {order.adminNotes?.length > 0 && (
        <Disclosure title={`Internal notes (${order.adminNotes.length})`}>
          <ul className={styles.identifierList}>
            {order.adminNotes.map((note, index) => (
              <li key={`${note.at}-${index}`}>
                <strong>{note.body}</strong>
                <span>
                  {formatOrderTimestamp(note.at)} · {note.actor}
                </span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}

      {order.cancellationReason && (
        <Disclosure title="Cancellation" initialOpen>
          <Facts
            rows={[
              ['Reason', order.cancellationReason],
              ['Cancelled by', order.cancelledBy],
              ['Cancelled at', formatOrderTimestamp(order.cancelledAt)],
            ]}
          />
        </Disclosure>
      )}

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

const STATUS_OPTIONS = [
  { value: 'confirmed', label: 'Order Confirmed' },
  { value: 'processing', label: 'Processing' },
  { value: 'packed', label: 'Packed' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

function currentStatusValue(order) {
  if (order.orderState === 'cancelled') return 'cancelled';
  if (order.fulfilmentState === 'unfulfilled') return 'confirmed';
  return order.fulfilmentState || 'confirmed';
}

function statusRank(value) {
  return { confirmed: 0, processing: 1, packed: 2, shipped: 3, delivered: 4, cancelled: 5 }[value] ?? 0;
}

function FulfilmentControls({ order, onAction, onCancelRequest, busy }) {
  const current = currentStatusValue(order);
  const [selected, setSelected] = useState(current);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [carrier, setCarrier] = useState(order.shipment?.carrierReference || '');
  const [tracking, setTracking] = useState(order.shipment?.trackingReference || '');
  const [trackingUrl, setTrackingUrl] = useState(order.shipment?.trackingUrl || '');
  const [estimate, setEstimate] = useState('');
  const [formError, setFormError] = useState('');
  const locked = order.orderState !== 'confirmed' || order.reconciliationRequired || order.canFulfil === false;
  const unchanged = selected === current;
  const backward = statusRank(selected) < statusRank(current) && selected !== 'cancelled';
  const needsShipment = selected === 'shipped';

  useEffect(() => {
    setSelected(current);
    setConfirmOpen(false);
  }, [current]);

  const closeConfirm = () => {
    setConfirmOpen(false);
    setFormError('');
  };

  const submitUpdate = (event) => {
    event.preventDefault();
    if (busy || unchanged) return;
    if (selected === 'cancelled') {
      if (!canAdminCancelOrder(order)) {
        setFormError('This order cannot be cancelled from its current stage.');
        return;
      }
      closeConfirm();
      onCancelRequest();
      return;
    }
    if (backward && reason.trim().length < 8) {
      setFormError('Enter a correction reason of at least 8 characters.');
      return;
    }
    if (needsShipment && (!carrier.trim() || !tracking.trim())) {
      setFormError('Courier and tracking number are required to mark an order shipped.');
      return;
    }
    const body = {
      action: 'set',
      target: selected === 'confirmed' ? 'unfulfilled' : selected,
    };
    if (backward) body.correctionReason = reason.trim();
    if (needsShipment) {
      body.carrierReference = carrier.trim();
      body.trackingReference = tracking.trim();
    }
    if (trackingUrl.trim()) body.trackingUrl = trackingUrl.trim();
    if (estimate) {
      const parsed = new Date(`${estimate}T00:00:00.000Z`);
      if (!Number.isNaN(parsed.getTime())) body.estimatedDeliveryAt = parsed.toISOString();
    }
    setFormError('');
    onAction(body);
    closeConfirm();
  };

  return (
    <div className={styles.detailPanel} data-testid="fulfilment-controls">
      <h2>Update status</h2>
      <div className={styles.detailContent}>
        <label className={styles.field} htmlFor="order-status-select">
          Order status
          <select
            id="order-status-select"
            className={styles.fieldControl}
            value={selected}
            disabled={busy || order.orderState === 'cancelled'}
            onChange={(event) => {
              setSelected(event.target.value);
              setFormError('');
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={styles.primaryAction}
          disabled={busy || unchanged || locked && selected !== 'cancelled'}
          onClick={() => {
            if (selected === 'cancelled') {
              if (!canAdminCancelOrder(order)) {
                setFormError('This order cannot be cancelled from its current stage.');
                return;
              }
              onCancelRequest();
              return;
            }
            setConfirmOpen(true);
          }}
        >
          Update status
        </button>
        {formError ? <p className={styles.formError}>{formError}</p> : null}
        <p className={styles.muted}>
          Choose the status directly. Intermediate stages are not given timestamps unless they were
          actually recorded.
        </p>
      </div>
      {confirmOpen ? (
        <form
          className={styles.statusDialog}
          role="dialog"
          aria-labelledby="status-update-title"
          data-testid="status-update-dialog"
          onSubmit={submitUpdate}
        >
          <h3 id="status-update-title">Confirm status update</h3>
          <p>
            Order {order.orderNumber || order.id}: {STATUS_OPTIONS.find((option) => option.value === current)?.label}{' '}
            → {STATUS_OPTIONS.find((option) => option.value === selected)?.label}
          </p>
          <p className={styles.muted}>
            Payment status stays unchanged. Skipped stages will not receive timestamps.
            {backward ? ' Later milestone times will be cleared.' : ''}
          </p>
          {backward ? (
            <label className={styles.field}>
              Correction reason
              <textarea
                className={styles.fieldControl}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
                minLength={8}
                maxLength={500}
                rows={3}
                disabled={busy}
              />
            </label>
          ) : null}
          {needsShipment ? (
            <>
              <label className={styles.field}>
                Courier
                <input
                  className={styles.fieldControl}
                  value={carrier}
                  onChange={(event) => setCarrier(event.target.value)}
                  required
                  maxLength={100}
                  disabled={busy}
                />
              </label>
              <label className={styles.field}>
                Tracking number
                <input
                  className={styles.fieldControl}
                  value={tracking}
                  onChange={(event) => setTracking(event.target.value)}
                  required
                  maxLength={120}
                  disabled={busy}
                />
              </label>
              <label className={styles.field}>
                Tracking link
                <input
                  className={styles.fieldControl}
                  value={trackingUrl}
                  onChange={(event) => setTrackingUrl(event.target.value)}
                  inputMode="url"
                  placeholder="https://"
                  maxLength={300}
                  disabled={busy}
                />
              </label>
              <label className={styles.field}>
                Estimated delivery date
                <input
                  className={styles.fieldControl}
                  type="date"
                  value={estimate}
                  onChange={(event) => setEstimate(event.target.value)}
                  disabled={busy}
                />
              </label>
            </>
          ) : null}
          {formError ? <p className={styles.formError}>{formError}</p> : null}
          <div className={styles.dialogActions}>
            <button type="submit" className={styles.primaryAction} disabled={busy}>
              Confirm update
            </button>
            <button type="button" className={styles.button} disabled={busy} onClick={closeConfirm}>
              Keep current status
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function CancelControls({ order, onCancel, busy, openSignal = 0 }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (openSignal > 0) setOpen(true);
  }, [openSignal]);
  const [reasonCode, setReasonCode] = useState(ADMIN_CANCEL_REASONS[0].value);
  const [customerVisibleReason, setCustomerVisibleReason] = useState('');
  const [internalNote, setInternalNote] = useState('');
  if (!canAdminCancelOrder(order) && order.canCancel !== true) return null;
  return (
    <div className={styles.detailPanel} data-testid="cancel-controls">
      <h2>Cancel order</h2>
      <div className={styles.detailContent}>
        {!open ? (
          <button
            type="button"
            className={styles.inspect}
            disabled={busy}
            onClick={() => setOpen(true)}
          >
            Cancel Order
          </button>
        ) : (
          <form
            data-testid="admin-cancel-modal"
            onSubmit={(event) => {
              event.preventDefault();
              const visible = customerVisibleReason.trim();
              if (!visible) return;
              if (reasonCode === 'other' && visible.length < 8) return;
              onCancel({
                reasonCode,
                customerVisibleReason: visible,
                internalNote: internalNote.trim() || undefined,
              });
            }}
          >
            <p className={styles.muted}>
              Order {order.orderNumber || order.id} · {order.contact?.fullName || 'Customer'} ·{' '}
              {orderLabel(order.orderState)} / {orderLabel(order.fulfilmentState)}
            </p>
            <label style={{ display: 'block', marginTop: '0.75rem' }}>
              Cancellation reason
              <select
                value={reasonCode}
                onChange={(event) => setReasonCode(event.target.value)}
                disabled={busy}
                style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
              >
                {ADMIN_CANCEL_REASONS.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'block', marginTop: '0.75rem' }}>
              Customer-visible explanation (required)
              <textarea
                value={customerVisibleReason}
                onChange={(event) => setCustomerVisibleReason(event.target.value)}
                rows={3}
                required
                maxLength={500}
                disabled={busy}
                style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
              />
            </label>
            <label style={{ display: 'block', marginTop: '0.75rem' }}>
              Internal note (private)
              <textarea
                value={internalNote}
                onChange={(event) => setInternalNote(event.target.value)}
                rows={2}
                maxLength={2000}
                disabled={busy}
                style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
              />
            </label>
            <p className={styles.muted} style={{ marginTop: '0.75rem' }}>
              Confirm-on-order lines skip inventory debit; tracked inventory is restored once where
              allocated.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
              <button
                type="submit"
                className={styles.inspect}
                disabled={
                  busy ||
                  !customerVisibleReason.trim() ||
                  (reasonCode === 'other' && customerVisibleReason.trim().length < 8)
                }
              >
                Confirm Cancellation
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  setCustomerVisibleReason('');
                  setInternalNote('');
                }}
              >
                Keep Order
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function NoteControls({ onAdd, busy }) {
  const [body, setBody] = useState('');
  return (
    <div className={styles.detailPanel} data-testid="note-controls">
      <h2>Internal note</h2>
      <div className={styles.detailContent}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = body.trim();
            if (!trimmed) return;
            onAdd(trimmed).then(() => setBody(''));
          }}
        >
          <label>
            Add note
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={2}
              maxLength={1000}
              disabled={busy}
              style={{ display: 'block', width: '100%', marginTop: '0.5rem' }}
            />
          </label>
          <button
            type="submit"
            className={styles.inspect}
            disabled={busy || !body.trim()}
            style={{ marginTop: '0.75rem' }}
          >
            Save note
          </button>
        </form>
      </div>
    </div>
  );
}

function rupeesToPaise(value) {
  const trimmed = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [rupees, fraction = ''] = trimmed.split('.');
  return Number(rupees) * 100 + Number((fraction + '00').slice(0, 2));
}

function ChargeAndPaymentControls({ order, onConfirmCharges, onRecordPayment, busy }) {
  const charges = order.chargeConfirmation;
  const eligible =
    order.paymentMethod === 'pay_later' &&
    order.sandbox === false &&
    order.orderState === 'confirmed' &&
    order.paymentState !== 'paid';
  const [openCharges, setOpenCharges] = useState(false);
  const [openPayment, setOpenPayment] = useState(false);
  const [shipping, setShipping] = useState('0');
  const [tax, setTax] = useState('0');
  const [chargeNote, setChargeNote] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank_transfer');
  const [reference, setReference] = useState('');
  const [receivedAt, setReceivedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentNote, setPaymentNote] = useState('');
  const [ack, setAck] = useState(false);

  if (!eligible && !(order.paymentLedger?.length > 0)) return null;

  const merchandise = order.totals?.merchandiseSubtotalPaise ?? 0;
  const shippingPaise = rupeesToPaise(shipping);
  const taxPaise = rupeesToPaise(tax);
  const previewPayable =
    shippingPaise != null && taxPaise != null ? merchandise + shippingPaise + taxPaise : null;
  const amountPaise = rupeesToPaise(amount);
  const outstanding = charges?.outstandingPaise;
  const determined = charges?.chargesDetermined === true;

  return (
    <>
      {eligible && !determined && (
        <div className={styles.detailPanel} data-testid="charge-controls">
          <h2>Confirm final charges</h2>
          <div className={styles.detailContent}>
            <p className={styles.muted}>
              Merchandise {money(merchandise)}. Confirm shipping and tax before recording any
              external payment.
            </p>
            {!openCharges ? (
              <button
                type="button"
                className={styles.inspect}
                disabled={busy}
                onClick={() => setOpenCharges(true)}
              >
                Confirm Charges
              </button>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (shippingPaise == null || taxPaise == null || previewPayable == null) return;
                  onConfirmCharges({
                    shippingPaise,
                    taxPaise,
                    note: chargeNote.trim() || undefined,
                    confirm: true,
                  });
                }}
              >
                <label>
                  Shipping (₹)
                  <input
                    value={shipping}
                    onChange={(event) => setShipping(event.target.value)}
                    disabled={busy}
                    style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
                  />
                </label>
                <label style={{ display: 'block', marginTop: '0.75rem' }}>
                  Tax (₹)
                  <input
                    value={tax}
                    onChange={(event) => setTax(event.target.value)}
                    disabled={busy}
                    style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
                  />
                </label>
                <p className={styles.muted} style={{ marginTop: '0.75rem' }}>
                  Confirmed payable:{' '}
                  {previewPayable == null ? 'Invalid amount' : money(previewPayable)}
                </p>
                <label style={{ display: 'block', marginTop: '0.75rem' }}>
                  Note
                  <textarea
                    value={chargeNote}
                    onChange={(event) => setChargeNote(event.target.value)}
                    rows={2}
                    disabled={busy}
                    style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
                  />
                </label>
                <button
                  type="submit"
                  className={styles.inspect}
                  disabled={busy || previewPayable == null}
                  style={{ marginTop: '0.75rem' }}
                >
                  Save confirmed charges
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {eligible && determined && (
        <div className={styles.detailPanel} data-testid="payment-controls">
          <h2>Record Payment</h2>
          <div className={styles.detailContent}>
            <p className={styles.muted}>
              Manual record of funds received outside this website. This is not a payment-gateway
              verification.
            </p>
            <Facts
              rows={[
                ['Order number', order.orderNumber],
                ['Confirmed payable', money(charges.payablePaise)],
                ['Previously collected', money(charges.amountPaidPaise)],
                ['Outstanding balance', money(outstanding)],
              ]}
            />
            {!openPayment ? (
              <button
                type="button"
                className={styles.inspect}
                disabled={busy || outstanding === 0}
                onClick={() => setOpenPayment(true)}
                style={{ marginTop: '0.75rem' }}
              >
                Record Payment
              </button>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!ack || amountPaise == null || amountPaise < 1) return;
                  const received = receivedAt
                    ? new Date(`${receivedAt}T12:00:00.000Z`).toISOString()
                    : undefined;
                  onRecordPayment({
                    amountPaise,
                    method,
                    reference: reference.trim() || undefined,
                    receivedAt: received,
                    note: paymentNote.trim() || undefined,
                    requestKey: `manual-${order.id.slice(0, 8)}-${Date.now()}`,
                    confirm: true,
                  });
                }}
              >
                <label style={{ display: 'block', marginTop: '0.75rem' }}>
                  Amount received (₹)
                  <input
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    disabled={busy}
                    required
                    style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
                  />
                </label>
                <label style={{ display: 'block', marginTop: '0.75rem' }}>
                  Payment method
                  <select
                    value={method}
                    onChange={(event) => setMethod(event.target.value)}
                    disabled={busy}
                    style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
                  >
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank transfer</option>
                    <option value="external_upi">External UPI</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label style={{ display: 'block', marginTop: '0.75rem' }}>
                  Payment reference
                  <input
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    disabled={busy}
                    style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
                  />
                </label>
                <label style={{ display: 'block', marginTop: '0.75rem' }}>
                  Payment received date
                  <input
                    type="date"
                    value={receivedAt}
                    onChange={(event) => setReceivedAt(event.target.value)}
                    disabled={busy}
                    style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
                  />
                </label>
                <label style={{ display: 'block', marginTop: '0.75rem' }}>
                  Internal notes
                  <textarea
                    value={paymentNote}
                    onChange={(event) => setPaymentNote(event.target.value)}
                    rows={2}
                    disabled={busy}
                    style={{ display: 'block', width: '100%', marginTop: '0.35rem' }}
                  />
                </label>
                <label
                  style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', alignItems: 'flex-start' }}
                >
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={(event) => setAck(event.target.checked)}
                    disabled={busy}
                  />
                  <span>
                    I confirm these funds were received externally. This is a manual ledger entry,
                    not a verified online payment.
                  </span>
                </label>
                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
                  <button
                    type="submit"
                    className={styles.inspect}
                    disabled={busy || !ack || amountPaise == null || amountPaise < 1}
                  >
                    Confirm payment record
                  </button>
                  <button
                    type="button"
                    className={styles.button}
                    disabled={busy}
                    onClick={() => {
                      setOpenPayment(false);
                      setAck(false);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {order.paymentLedger?.length > 0 && (
        <div className={styles.detailPanel} data-testid="payment-ledger">
          <h2>Payment ledger</h2>
          <div className={styles.detailContent}>
            <ul className={styles.identifierList}>
              {order.paymentLedger.map((entry) => (
                <li key={entry.id}>
                  <strong>
                    {money(entry.amountPaise)} · {entry.method.replaceAll('_', ' ')}
                  </strong>
                  <span>
                    {formatOrderTimestamp(entry.receivedAt)} · recorded{' '}
                    {formatOrderTimestamp(entry.recordedAt)} · {entry.recordedBy}
                  </span>
                  {entry.reference && (
                    <span>
                      Ref <code>{entry.reference}</code>
                    </span>
                  )}
                  <span>Source: manual external declaration</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

function OrderInspectionRoute({ id }) {
  const adapter = useOrdersAdapter();
  const adminPath = useAdminPath();
  const fetch = useCallback((signal) => adapter.getOrderDetail(id, { signal }), [adapter, id]);
  const { data: order, loading, error, reload } = useAsyncResource(fetch);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [cancelSignal, setCancelSignal] = useState(0);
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

  const runCancel = useCallback(
    async (payload) => {
      setBusy(true);
      setActionError(null);
      try {
        await adapter.cancelOrder(id, payload);
        reload();
      } catch (err) {
        setActionError(err?.message || 'Cancellation failed');
      } finally {
        setBusy(false);
      }
    },
    [adapter, id, reload],
  );

  const runNote = useCallback(
    async (body) => {
      setBusy(true);
      setActionError(null);
      try {
        await adapter.addNote(id, body);
        reload();
      } catch (err) {
        setActionError(err?.message || 'Could not save note');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [adapter, id, reload],
  );

  const runConfirmCharges = useCallback(
    async (payload) => {
      setBusy(true);
      setActionError(null);
      try {
        await adapter.confirmCharges(id, payload);
        reload();
      } catch (err) {
        setActionError(err?.message || 'Could not confirm charges');
      } finally {
        setBusy(false);
      }
    },
    [adapter, id, reload],
  );

  const runRecordPayment = useCallback(
    async (payload) => {
      setBusy(true);
      setActionError(null);
      try {
        await adapter.recordManualPayment(id, payload);
        reload();
      } catch (err) {
        setActionError(err?.message || 'Could not record payment');
      } finally {
        setBusy(false);
      }
    },
    [adapter, id, reload],
  );

  useEffect(() => {
    document.title = adminPageTitle(order?.orderNumber || 'Order');
  }, [order?.orderNumber]);
  return (
    <div className={styles.studio}>
      <Link className={styles.inspect} to={adminPath('/orders')}>
        <ArrowLeft size={15} aria-hidden="true" /> Back to orders
      </Link>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Back office</p>
          <h1>{order?.orderNumber || 'Order'}</h1>
          <p className={styles.subtitle}>
            {order?.placedAt
              ? `Placed ${formatOrderTimestamp(order.placedAt)}`
              : 'Order details'}
          </p>
          {order ? (
            <div className={styles.headerStatuses}>
              <OrderStatus value={order.orderState === 'cancelled' ? 'cancelled' : order.fulfilmentState} tones={FULFILMENT_STATE_TONE} />
              <OrderStatus value={order.paymentState} tones={PAYMENT_STATE_TONE} />
            </div>
          ) : null}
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
          <AdminOrderTracking order={order} />
          <div className={styles.detailWorkbench}>
            <div className={styles.detailWorkbenchMain}>
              <Inspection order={order} />
            </div>
            <aside className={styles.detailWorkbenchAside}>
              <FulfilmentControls
                order={order}
                onAction={runFulfilment}
                onCancelRequest={() => setCancelSignal((value) => value + 1)}
                busy={busy}
              />
              <ChargeAndPaymentControls
                order={order}
                onConfirmCharges={runConfirmCharges}
                onRecordPayment={runRecordPayment}
                busy={busy}
              />
              <CancelControls
                order={order}
                onCancel={runCancel}
                busy={busy}
                openSignal={cancelSignal}
              />
              <NoteControls onAdd={runNote} busy={busy} />
              {actionError && <OrderError message={actionError} onRetry={reload} />}
            </aside>
          </div>
        </>
      )}
      <p className={styles.privacy}>
        List views hide street address and contact details. Detail views show them for fulfilment.
      </p>
    </div>
  );
}

export default function OrderDetailPage() {
  const { id } = useParams();
  return <OrderInspectionRoute key={id} id={id} />;
}
