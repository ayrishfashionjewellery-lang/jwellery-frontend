import { useState } from 'react';
import { ShoppingBag } from 'lucide-react';

import OrderTrackingTimeline from '../../components/orders/OrderTrackingTimeline.jsx';
import Button from '../../components/ui/Button.jsx';
import { formatOrderDateTime } from '@jewellery/shared/commerce';
import { formatPrice } from '../../utils/formatPrice.js';

import commerce from './accountCommerce.module.css';

const VIEWS = [
  { id: 'all', label: 'All Orders' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
];

const STATE_LABELS = {
  awaiting_payment: 'Awaiting payment',
  confirmed: 'Order Confirmed',
  cancelled: 'Cancelled',
  expired: 'Expired',
  pending: 'Payment pending',
  failed: 'Failed',
  paid: 'Paid',
  reconciliation_required: 'Being checked',
  unfulfilled: 'Order Confirmed',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  none: 'None',
  requested: 'Refund requested',
  pay_later: 'Pay Later',
};

const label = (value) =>
  STATE_LABELS[value] ?? (value ? value.replace(/[_-]+/g, ' ') : 'Not available');

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
const formatDate = (iso) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : null;
};

const money = (paise) => (paise === null || paise === undefined ? 'Not calculated' : formatPrice(paise));

function statusBadge(order) {
  if (order.orderState === 'cancelled' || order.tracking?.currentStageId === 'cancelled') {
    return { id: 'cancelled', label: 'Cancelled' };
  }
  const current = order.tracking?.stages?.find((stage) => stage.state === 'current');
  if (current) return { id: current.id, label: current.label };
  return { id: order.orderState || 'confirmed', label: label(order.orderState) };
}

function cancelledByLabel(by) {
  if (by === 'customer') return 'You';
  if (by === 'admin') return 'Ayrish Jewels';
  return null;
}

function Thumb({ line }) {
  if (line.image?.url) {
    return (
      <span className={commerce.cardThumb}>
        <img src={line.image.url} alt={line.image.alt || ''} />
      </span>
    );
  }
  const mark = (line.productName || 'A').trim().charAt(0).toUpperCase() || 'A';
  return (
    <span className={commerce.cardThumb} aria-hidden="true">
      {mark}
    </span>
  );
}

function ProductLine({ line }) {
  const details = [
    line.finish,
    line.size ? `Size ${line.size}` : null,
    line.quantity ? `Qty ${line.quantity}` : null,
  ].filter(Boolean);
  return (
    <li className={commerce.cardLine}>
      <Thumb line={line} />
      <div className={commerce.cardCopy}>
        <p className={commerce.lineName}>{line.productName || 'Piece'}</p>
        {details.length > 0 && <p className={commerce.fine}>{details.join(' · ')}</p>}
        <p className={commerce.orderTotal}>{money(line.lineSubtotalPaise ?? line.unitPricePaise)}</p>
      </div>
    </li>
  );
}

function latestStamp(order) {
  const stages = order.tracking?.stages;
  if (!Array.isArray(stages)) return null;
  for (let i = stages.length - 1; i >= 0; i -= 1) {
    if (stages[i]?.at) return formatOrderDateTime(stages[i].at);
  }
  return null;
}

function OrderCard({ order }) {
  const [expanded, setExpanded] = useState(false);
  const badge = statusBadge(order);
  const cancelled = badge.id === 'cancelled';
  const lines = Array.isArray(order.lines) ? order.lines : [];
  const hidden = expanded ? 0 : Math.max(0, lines.length - 2);
  const visible = hidden ? lines.slice(0, 2) : lines;
  const determined = order.chargesDetermined === true && order.determinedPayablePaise !== null;
  const footerAmount = determined
    ? order.determinedPayablePaise
    : order.totals?.merchandiseSubtotalPaise;
  const who = cancelledByLabel(order.cancelledBy);
  const cancelledOn = formatDate(order.cancelledAt);
  const placed = formatDate(order.placedAt);
  const detailHref = `/account/orders/${encodeURIComponent(order.id)}`;

  return (
    <article
      className={commerce.orderCard}
      data-testid="order-card"
      data-cancelled={cancelled ? 'true' : undefined}
    >
      <header className={commerce.cardHead}>
        <div>
          <p className={commerce.orderNumber}>{order.orderNumber || order.id}</p>
          {placed && <p className={commerce.fine}>Placed {placed}</p>}
        </div>
        <div className={commerce.cardBadges}>
          <p className={commerce.statusBadge} data-state={badge.id}>
            {badge.label}
          </p>
          {order.paymentState ? (
            <p className={commerce.statusBadge} data-state={order.paymentState}>
              {label(order.paymentState)}
            </p>
          ) : null}
        </div>
      </header>

      {lines.length > 0 && (
        <ul className={commerce.cardLines}>
          {visible.map((line, index) => (
            <ProductLine key={`${line.slug || line.productName || 'line'}-${index}`} line={line} />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <button type="button" className={commerce.moreLines} onClick={() => setExpanded(true)}>
          Show {hidden} more
        </button>
      )}

      <p className={commerce.fine}>
        {label(order.paymentMethod)}
        {order.paymentState ? ` · ${label(order.paymentState)}` : ''}
      </p>
      {order.refundState && order.refundState !== 'none' && (
        <p className={commerce.fine}>Refund {label(order.refundState)}</p>
      )}

      {cancelled ? (
        <div className={commerce.cancelNote} data-testid="order-cancellation">
          {cancelledOn && <p>Cancelled on {cancelledOn}</p>}
          {who && <p>Cancelled by {who}</p>}
          {order.cancellationReason && <p>{order.cancellationReason}</p>}
        </div>
      ) : (
        <div className={commerce.cardTrack}>
          <OrderTrackingTimeline order={order} compact />
          {order.tracking?.statusMessage && (
            <p className={commerce.trackMessage}>{order.tracking.statusMessage}</p>
          )}
          {latestStamp(order) ? (
            <p className={commerce.fine}>Latest update · {latestStamp(order)}</p>
          ) : null}
        </div>
      )}

      <footer className={commerce.cardFoot}>
        <p className={commerce.cardAmount}>
          <span>{determined ? 'Order total' : 'Merchandise subtotal'}</span>
          <strong>{money(footerAmount)}</strong>
        </p>
        <div className={commerce.cardActions}>
          <Button size="sm" to={detailHref}>
            {cancelled ? 'View Order Details' : 'View & Track Order'}
          </Button>
          {order.canCancel && (
            <Button size="sm" variant="text" to={detailHref}>
              Cancel order
            </Button>
          )}
        </div>
      </footer>
    </article>
  );
}

function OrderSkeleton() {
  return (
    <div className={commerce.orderCard} aria-hidden="true">
      <span className={commerce.skel} />
      <span className={commerce.skelLine} />
      <span className={commerce.skelWide} />
    </div>
  );
}

export function OrderHistory({
  items,
  meta,
  filters,
  draftQuery,
  onDraftQuery,
  onView,
  onDate,
  onPage,
  filtered,
  onClear,
}) {
  const accountTotal =
    typeof meta?.accountTotal === 'number' ? meta.accountTotal : (meta?.totalItems ?? null);
  const countLabel =
    accountTotal === null ? null : `${accountTotal} ${accountTotal === 1 ? 'order' : 'orders'}`;
  const showToolbar = filtered || (accountTotal ?? items.length) > 0;

  return (
    <div className={commerce.orders}>
      <header className={commerce.ordersHead}>
        <h1 className={commerce.ordersTitle}>My Orders</h1>
        <p className={commerce.fine}>Manage and track your purchases.</p>
        {countLabel && <p className={commerce.ordersCount}>{countLabel}</p>}
      </header>

      {showToolbar && (
      <div className={commerce.toolbar}>
        <label className={commerce.searchLabel}>
          <span className="visually-hidden">Search orders</span>
          <input
            className={commerce.search}
            type="search"
            value={draftQuery}
            placeholder="Order number or product"
            onChange={(event) => onDraftQuery(event.target.value)}
          />
        </label>
        <div className={commerce.tabs} role="tablist" aria-label="Order status">
          {VIEWS.map((view) => (
            <button
              key={view.id}
              type="button"
              role="tab"
              className={commerce.tab}
              aria-selected={filters.view === view.id}
              onClick={() => onView(view.id)}
            >
              {view.label}
            </button>
          ))}
        </div>
        <div className={commerce.dates}>
          <label>
            From
            <input
              className={commerce.dateInput}
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(event) => onDate('from', event.target.value)}
            />
          </label>
          <label>
            To
            <input
              className={commerce.dateInput}
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(event) => onDate('to', event.target.value)}
            />
          </label>
        </div>
      </div>
      )}

      {items.length === 0 ? (
        <OrdersEmpty filtered={filtered} onClear={onClear} />
      ) : (
        <>
          <ul className={commerce.orderCards} data-testid="order-list">
            {items.map((order) => (
              <li key={order.id}>
                <OrderCard order={order} />
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <nav aria-label="Order pages" className={commerce.pager}>
              <Button variant="text" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
                Previous
              </Button>
              <span>
                Page {meta.page} of {meta.totalPages}
              </span>
              <Button
                variant="text"
                disabled={!meta.hasNextPage}
                onClick={() => onPage(meta.page + 1)}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

export function OrdersLoading() {
  return (
    <div className={commerce.orders} data-testid="orders-loading" role="status" aria-busy="true">
      <p className="visually-hidden">Loading your orders…</p>
      <header className={commerce.ordersHead}>
        <h1 className={commerce.ordersTitle}>My Orders</h1>
        <p className={commerce.fine}>Manage and track your purchases.</p>
      </header>
      <OrderSkeleton />
      <OrderSkeleton />
    </div>
  );
}

export function OrdersEmpty({ filtered, onClear }) {
  if (filtered) {
    return (
      <div className={commerce.ordersEmpty} data-testid="orders-filtered-empty">
        <p className={commerce.ordersTitle}>No matching orders</p>
        <p className={commerce.fine}>Try a different search, status, or date range.</p>
        <div>
          <Button variant="secondary" onClick={onClear}>
            Clear filters
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={commerce.ordersEmpty} data-testid="orders-empty">
      <ShoppingBag size={28} strokeWidth={1.25} aria-hidden="true" />
      <p className={commerce.ordersTitle}>No orders yet</p>
      <p className={commerce.fine}>When you place an order, it will appear here.</p>
      <div>
        <Button variant="secondary" to="/shop">
          Continue Shopping
        </Button>
      </div>
    </div>
  );
}

export { OrderCard };
