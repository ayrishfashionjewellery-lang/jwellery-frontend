import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CircleDot } from 'lucide-react';

import Dialog from '../../components/overlays/Dialog.jsx';
import OrderTrackingTimeline from '../../components/orders/OrderTrackingTimeline.jsx';
import Button from '../../components/ui/Button.jsx';
import {
  CUSTOMER_CANCEL_PRESETS,
  describeVariantOptions,
  formatOrderDateTime,
  resolveOrderTracking,
} from '@jewellery/shared/commerce';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { formatPrice } from '../../utils/formatPrice.js';

import commerce from './accountCommerce.module.css';

const STATE_LABELS = {
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  awaiting_payment: 'Awaiting payment',
  expired: 'Expired',
  pending: 'Payment Pending',
  paid: 'Paid',
  failed: 'Failed',
  reconciliation_required: 'Being checked',
  unfulfilled: 'Not yet dispatched',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  pay_later: 'Pay Later',
};

const TRACK_MIRROR_EVENTS = new Set([
  'fulfilment-processing',
  'fulfilment-packed',
  'fulfilment-shipped',
  'fulfilment-delivered',
  'confirmed',
]);

const label = (value) =>
  STATE_LABELS[value] ?? (value ? value.replace(/[_-]+/g, ' ') : 'Not available');

const money = (paise) => (paise === null || paise === undefined ? 'Not calculated' : formatPrice(paise));

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
const formatDate = (iso) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : 'Date not available';
};

function formatAddress(address) {
  if (!address) return [];
  return [
    address.line1 || [address.house, address.street].filter(Boolean).join(', '),
    address.line2,
    address.area,
    address.landmark,
    [address.city, address.state, address.pinCode].filter(Boolean).join(', '),
    address.country === 'IN' ? 'India' : address.country,
  ].filter(Boolean);
}

function metaRow(line) {
  const parts = describeVariantOptions(line.options);
  if (parts.length) {
    return parts.map((part) => `${part.label}: ${part.value}`).join(' · ');
  }
  const fallback = [];
  if (line.finish) fallback.push(`Finish: ${line.finish}`);
  if (line.size) fallback.push(`Size: ${line.size}`);
  return fallback.length ? fallback.join(' · ') : null;
}

function chargeLabel(determined, pendingFlag, amountPaise) {
  if (determined) return money(amountPaise);
  if (pendingFlag === 'pending_team') return 'To be confirmed';
  if (amountPaise === 0 || amountPaise === null || amountPaise === undefined) {
    return 'To be confirmed';
  }
  return money(amountPaise);
}

function StatusBadge({ order }) {
  const tracking = resolveOrderTracking(order);
  const text =
    order.orderState === 'cancelled'
      ? 'Cancelled'
      : tracking.currentStageId === 'confirmed'
        ? 'Confirmed'
        : label(tracking.currentStageId);
  return (
    <span
      className={commerce.statusBadge}
      data-state={order.orderState === 'cancelled' ? 'cancelled' : tracking.currentStageId}
      data-testid="order-status-badge"
    >
      {text}
    </span>
  );
}

export default function OrderDetailView({
  order,
  canCancel,
  onCancel,
  cancelling,
  cancelError,
}) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [preset, setPreset] = useState(CUSTOMER_CANCEL_PRESETS[0].value);
  const [details, setDetails] = useState('');
  const charges = order.chargeConfirmation;
  const addressLines = useMemo(() => formatAddress(order.deliveryAddress), [order.deliveryAddress]);

  const activity = useMemo(() => {
    const entries = Array.isArray(order.activity) ? order.activity : [];
    return entries.filter(
      (entry) =>
        !TRACK_MIRROR_EVENTS.has(entry.event) ||
        Boolean(entry.message) ||
        entry.event === 'cancelled' ||
        entry.event === 'placed',
    );
  }, [order.activity]);

  const reasonText = () => {
    const selected = CUSTOMER_CANCEL_PRESETS.find((entry) => entry.value === preset);
    const base = selected?.label || 'Customer cancellation';
    const extra = details.trim();
    if (preset === 'other') return extra || base;
    return extra ? `${base}. ${extra}` : base;
  };

  const confirmCancel = async () => {
    const reason = reasonText().trim();
    if (reason.length < 3) return;
    await onCancel(reason);
    setCancelOpen(false);
  };

  const outstanding =
    charges?.chargesDetermined === true ? charges.outstandingPaise : null;
  const finalPayable =
    charges?.chargesDetermined === true ? charges.payablePaise : null;
  const determined = charges?.chargesDetermined === true;

  return (
    <article data-testid="order-detail" className={commerce.orderDetail}>
      <header className={commerce.detailHeader}>
        <Link to="/account/orders" className={commerce.backLink}>
          Back to My Orders
        </Link>
        <div className={commerce.detailTitleRow}>
          <div className={commerce.detailTitleCopy}>
            <h1 className={commerce.detailHeading}>Order details</h1>
            <p className={commerce.orderRef} data-testid="order-number">
              {order.orderNumber || order.id}
            </p>
            <p className={commerce.placedMeta}>
              Placed {formatDate(order.placedAt)}
              {order.sandbox ? ' · Test order' : ''}
            </p>
          </div>
          <StatusBadge order={order} />
        </div>
      </header>

      <section className={commerce.productSection} aria-labelledby="ordered-products-heading">
        <h2 id="ordered-products-heading" className={commerce.sectionHeading}>
          Ordered products
        </h2>
        <ul className={commerce.productRows}>
          {order.lines.map((line, index) => {
            const meta = metaRow(line);
            const category = line.categoryName || line.category || null;
            return (
              <li key={`${line.variantId}-${index}`} className={commerce.productRow}>
                <div className={commerce.thumb}>
                  {line.image?.url ? (
                    <img src={line.image.url} alt={line.image.alt || line.productName || ''} />
                  ) : (
                    <span aria-hidden="true" />
                  )}
                </div>
                <div className={commerce.productCopy}>
                  {category ? <p className={commerce.productCategory}>{category}</p> : null}
                  <p className={commerce.lineName}>{line.productName ?? 'Piece'}</p>
                  {meta ? <p className={commerce.productMeta}>{meta}</p> : null}
                  <p className={commerce.productMeta}>
                    Qty {line.quantity}
                    {line.unitPricePaise !== null && line.unitPricePaise !== undefined
                      ? ` · ${formatPrice(line.unitPricePaise)} each`
                      : ''}
                  </p>
                  {line.slug ? (
                    <Link
                      to={`/products/${encodeURIComponent(line.slug)}`}
                      className={commerce.viewProduct}
                    >
                      View Product
                    </Link>
                  ) : null}
                </div>
                <p className={commerce.lineTotal}>{money(line.lineSubtotalPaise)}</p>
              </li>
            );
          })}
        </ul>
        <div className={commerce.productPayment}>
          <span>
            <span className={commerce.kvLabel}>Payment</span>
            <span className={commerce.kvValue}>{label(order.paymentMethod)}</span>
          </span>
          <span>
            <span className={commerce.kvLabel}>Status</span>
            <span className={commerce.kvValue}>{label(order.paymentState)}</span>
          </span>
        </div>
      </section>

      <OrderTrackingTimeline order={order} />

      <div className={commerce.detailGrid}>
        <section className={commerce.infoCard} aria-labelledby="delivery-heading">
          <h2 id="delivery-heading" className={commerce.sectionHeading}>
            Delivery information
          </h2>
          <dl className={commerce.kvList}>
            <div>
              <dt>Recipient</dt>
              <dd>{order.contact?.fullName || '—'}</dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd className={commerce.addressBlock}>
                {addressLines.length
                  ? addressLines.map((line) => <span key={line}>{line}</span>)
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Contact</dt>
              <dd>{order.contact?.mobile || '—'}</dd>
            </div>
            <div>
              <dt>Delivery status</dt>
              <dd>{label(order.fulfilmentState)}</dd>
            </div>
            {order.shipment?.carrierReference ? (
              <div>
                <dt>Courier</dt>
                <dd>{order.shipment.carrierReference}</dd>
              </div>
            ) : null}
            {order.shipment?.trackingReference ? (
              <div>
                <dt>Tracking number</dt>
                <dd>{order.shipment.trackingReference}</dd>
              </div>
            ) : null}
            {/^https:\/\/\S+$/i.test(order.shipment?.trackingUrl || '') ? (
              <div>
                <dt>Track shipment</dt>
                <dd>
                  <a href={order.shipment.trackingUrl} rel="noopener noreferrer" target="_blank">
                    Open tracking link
                  </a>
                </dd>
              </div>
            ) : null}
            {order.shipment?.estimatedDeliveryAt ? (
              <div>
                <dt>Estimated delivery</dt>
                <dd>{formatOrderDateTime(order.shipment.estimatedDeliveryAt)}</dd>
              </div>
            ) : null}
          </dl>
        </section>

        <section className={commerce.infoCard} aria-labelledby="summary-heading">
          <h2 id="summary-heading" className={commerce.sectionHeading}>
            Order summary
          </h2>
          <dl className={commerce.kvList}>
            <div>
              <dt>Merchandise subtotal</dt>
              <dd>{money(order.totals.merchandiseSubtotalPaise)}</dd>
            </div>
            {(order.totals.discountPaise ?? 0) > 0 ? (
              <div>
                <dt>Discounts</dt>
                <dd>−{money(order.totals.discountPaise)}</dd>
              </div>
            ) : null}
            <div>
              <dt>Delivery charges</dt>
              <dd>
                {chargeLabel(
                  determined,
                  order.shippingConfirmation,
                  determined ? charges.shippingPaise : order.totals.shippingPaise,
                )}
              </dd>
            </div>
            <div>
              <dt>Taxes</dt>
              <dd>
                {chargeLabel(
                  determined,
                  order.taxConfirmation,
                  determined ? charges.taxPaise : order.totals.taxPaise,
                )}
              </dd>
            </div>
            <div className={commerce.kvEmphasis}>
              <dt>Final payable</dt>
              <dd>{finalPayable === null ? 'Pending confirmation' : money(finalPayable)}</dd>
            </div>
            <div>
              <dt>Amount paid</dt>
              <dd>{money(order.amountPaidPaise ?? 0)}</dd>
            </div>
            <div>
              <dt>Outstanding balance</dt>
              <dd>{outstanding === null ? 'Pending confirmation' : money(outstanding)}</dd>
            </div>
          </dl>
        </section>
      </div>

      {activity.length > 0 ? (
        <section className={commerce.activitySection} aria-labelledby="activity-heading">
          <h2 id="activity-heading" className={commerce.sectionHeading}>
            Order activity
          </h2>
          <ol className={commerce.activityList}>
            {activity.map((entry, index) => (
              <li key={`${entry.event}-${index}`}>
                <span className={commerce.activityIcon} aria-hidden="true">
                  <CircleDot size={12} strokeWidth={2} />
                </span>
                <div className={commerce.activityCopy}>
                  <p className={commerce.activityLabel}>{entry.label}</p>
                  {entry.at ? (
                    <p className={commerce.activityWhen}>{formatOrderDateTime(entry.at)}</p>
                  ) : null}
                  {entry.message ? (
                    <p className={commerce.activityMessage}>{entry.message}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className={commerce.actionsSection} aria-labelledby="actions-heading">
        <h2 id="actions-heading" className={commerce.sectionHeading}>
          Need help?
        </h2>
        <p className={commerce.actionsCopy}>
          Questions about this order? See delivery guidance or our FAQ.
        </p>
        <div className={commerce.actionsRow}>
          <Button variant="secondary" size="sm" to="/shipping-info">
            Delivery &amp; Packaging
          </Button>
          <Button variant="secondary" size="sm" to="/faq">
            FAQ
          </Button>
          {canCancel ? (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setCancelOpen(true)}
              data-testid="order-cancel-open"
            >
              Cancel Order
            </Button>
          ) : null}
        </div>
      </section>

      <Dialog
        open={cancelOpen}
        onCancel={() => !cancelling && setCancelOpen(false)}
        onConfirm={confirmCancel}
        title="Cancel order"
        description={`Order ${order.orderNumber || order.id}`}
        confirmLabel="Confirm Cancellation"
        cancelLabel="Keep Order"
        destructive
        loading={cancelling}
      >
        <div className={commerce.cancelDialog} data-testid="order-cancel-modal">
          <p className={commerce.fine}>
            Cancellation is available while payment is pending and the order has not entered
            fulfilment. Inventory held for this order will be released.
          </p>
          <label htmlFor="cancel-preset">
            Reason
            <select
              id="cancel-preset"
              value={preset}
              onChange={(event) => setPreset(event.target.value)}
            >
              {CUSTOMER_CANCEL_PRESETS.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="cancel-details">
            Additional details {preset === 'other' ? '(required)' : '(optional)'}
            <textarea
              id="cancel-details"
              rows={3}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              placeholder="Tell us a little more"
            />
          </label>
          {cancelError ? (
            <p role="alert">{describeCommerceError(cancelError, 'cancel this order')}</p>
          ) : null}
        </div>
      </Dialog>
    </article>
  );
}
