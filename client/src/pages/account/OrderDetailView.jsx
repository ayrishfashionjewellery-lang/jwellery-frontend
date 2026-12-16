import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import Dialog from '../../components/overlays/Dialog.jsx';
import OrderTrackingTimeline, {
  OrderStatusMessage,
} from '../../components/orders/OrderTrackingTimeline.jsx';
import Button from '../../components/ui/Button.jsx';
import {
  CUSTOMER_CANCEL_PRESETS,
  describeVariantOptions,
  formatOrderDateTime,
  resolveOrderTracking,
} from '@jewellery/shared/commerce';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { formatPrice } from '../../utils/formatPrice.js';

import styles from './account.module.css';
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

function StatusBadge({ order }) {
  const tracking = resolveOrderTracking(order);
  const text =
    order.orderState === 'cancelled'
      ? 'Cancelled'
      : tracking.currentStageId === 'confirmed'
        ? 'Confirmed'
        : label(tracking.currentStageId);
  return (
    <span className={commerce.statusBadge} data-state={order.orderState} data-testid="order-status-badge">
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
  const tracking = resolveOrderTracking(order);
  const charges = order.chargeConfirmation;
  const addressLines = useMemo(() => formatAddress(order.deliveryAddress), [order.deliveryAddress]);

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

  return (
    <article data-testid="order-detail" className={commerce.orderDetail}>
      <header className={commerce.detailHeader}>
        <Link to="/account/orders" className={commerce.orderLink}>
          Back to My Orders
        </Link>
        <p className={commerce.eyebrow}>Order Details</p>
        <div className={commerce.detailTitleRow}>
          <h1 className={styles.title}>Order {order.orderNumber || order.id}</h1>
          <StatusBadge order={order} />
        </div>
        <p className={styles.lede}>
          Placed {formatDate(order.placedAt)}
          {order.sandbox ? ' · Test order' : ''}
        </p>
      </header>

      <OrderTrackingTimeline order={order} />
      <OrderStatusMessage order={order} />

      {order.orderState === 'cancelled' && (
        <section className={commerce.cancelPanel} data-testid="cancellation-section">
          <h2 className={commerce.subheading}>Order Cancelled</h2>
          <p className={commerce.fine}>
            Cancelled
            {tracking.cancelled?.at ? ` on ${formatOrderDateTime(tracking.cancelled.at)}` : ''}
            {order.cancelledBy === 'admin'
              ? ' by Ayrish Jewels'
              : order.cancelledBy === 'customer'
                ? ' by you'
                : ''}
          </p>
          {order.cancellationReason && (
            <div data-testid="cancellation-reason">
              <p className={commerce.fine}>Reason for cancellation</p>
              <p>{order.cancellationReason}</p>
            </div>
          )}
          <p className={commerce.fine}>
            {order.amountPaidPaise > 0
              ? `Amount collected: ${money(order.amountPaidPaise)}.`
              : 'No payment was collected for this order.'}
          </p>
        </section>
      )}

      <div className={commerce.detailGrid}>
        <div className={commerce.detailMain}>
          <section>
            <h2 className={commerce.subheading}>Ordered pieces</h2>
            <ul className={commerce.productRows}>
              {order.lines.map((line, index) => {
                const options = describeVariantOptions(line.options);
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
                      <p className={commerce.lineName}>{line.productName ?? 'Piece'}</p>
                      {options.map((option) => (
                        <p key={option.label} className={commerce.fine}>
                          {option.label}: {option.value}
                        </p>
                      ))}
                      <p className={commerce.fine}>
                        Qty {line.quantity}
                        {line.unitPricePaise !== null && ` · ${formatPrice(line.unitPricePaise)} each`}
                      </p>
                      {line.slug ? (
                        <Link to={`/products/${encodeURIComponent(line.slug)}`} className={commerce.orderLink}>
                          View Product
                        </Link>
                      ) : null}
                    </div>
                    <p className={commerce.orderTotal}>{money(line.lineSubtotalPaise)}</p>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className={commerce.subheading}>Delivery information</h2>
            <dl className={commerce.infoList}>
              <div>
                <dt>Recipient</dt>
                <dd>{order.contact?.fullName || '—'}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>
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
            </dl>
          </section>

          {order.activity?.length > 0 && (
            <section>
              <h2 className={commerce.subheading}>Order activity</h2>
              <ol className={commerce.activityList}>
                {order.activity.map((entry, index) => (
                  <li key={`${entry.event}-${index}`}>
                    <p>{entry.label}</p>
                    {entry.at ? <p className={commerce.fine}>{formatOrderDateTime(entry.at)}</p> : null}
                    {entry.message ? <p className={commerce.fine}>{entry.message}</p> : null}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <aside className={commerce.detailAside}>
          <section>
            <h2 className={commerce.subheading}>Payment information</h2>
            <dl className={commerce.infoList}>
              <div>
                <dt>Payment method</dt>
                <dd>{label(order.paymentMethod)}</dd>
              </div>
              <div>
                <dt>Payment status</dt>
                <dd>{label(order.paymentState)}</dd>
              </div>
              <div>
                <dt>Amount collected</dt>
                <dd>{money(order.amountPaidPaise ?? 0)}</dd>
              </div>
              <div>
                <dt>Outstanding balance</dt>
                <dd>{outstanding === null ? 'Pending confirmation' : money(outstanding)}</dd>
              </div>
              <div>
                <dt>Final payable</dt>
                <dd>{finalPayable === null ? 'Pending confirmation' : money(finalPayable)}</dd>
              </div>
            </dl>
          </section>

          <section>
            <h2 className={commerce.subheading}>Order summary</h2>
            <dl className={commerce.totals}>
              <div>
                <dt>Merchandise subtotal</dt>
                <dd>{money(order.totals.merchandiseSubtotalPaise)}</dd>
              </div>
              {(order.totals.discountPaise ?? 0) > 0 && (
                <div>
                  <dt>Discounts</dt>
                  <dd>−{money(order.totals.discountPaise)}</dd>
                </div>
              )}
              <div>
                <dt>Delivery</dt>
                <dd>
                  {charges?.chargesDetermined
                    ? money(charges.shippingPaise)
                    : order.shippingConfirmation === 'pending_team'
                      ? 'To be confirmed'
                      : money(order.totals.shippingPaise)}
                </dd>
              </div>
              <div>
                <dt>Taxes</dt>
                <dd>
                  {charges?.chargesDetermined
                    ? money(charges.taxPaise)
                    : order.taxConfirmation === 'pending_team'
                      ? 'To be confirmed'
                      : money(order.totals.taxPaise)}
                </dd>
              </div>
              <div>
                <dt>Final payable</dt>
                <dd>{finalPayable === null ? 'Pending confirmation' : money(finalPayable)}</dd>
              </div>
              <div>
                <dt>Amount paid</dt>
                <dd>{money(order.amountPaidPaise ?? 0)}</dd>
              </div>
              <div>
                <dt>Outstanding</dt>
                <dd>{outstanding === null ? 'Pending confirmation' : money(outstanding)}</dd>
              </div>
            </dl>
          </section>

          {canCancel && (
            <div className={commerce.asideActions}>
              <Button variant="secondary" onClick={() => setCancelOpen(true)} data-testid="order-cancel-open">
                Cancel Order
              </Button>
            </div>
          )}
        </aside>
      </div>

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
          {cancelError && (
            <p role="alert">{describeCommerceError(cancelError, 'cancel this order')}</p>
          )}
        </div>
      </Dialog>
    </article>
  );
}
