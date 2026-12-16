import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import DeliveryAddressEditor from '../../components/address/DeliveryAddressEditor.jsx';
import FormMessage from '../../components/account/FormMessage.jsx';
import Button from '../../components/ui/Button.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { COUNTRY } from '../../services/checkout';
import {
  formatAddressLines,
  MAX_ADDRESSES,
  toFormValues,
} from '../../services/commerce/addresses.js';
import { commerceApi } from '../../services/commerce/commerceApi.js';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { HTTP_ERROR_CODES } from '../../services/http';
import { useAuth } from '../../state/authStore.js';
import { formatPrice } from '../../utils/formatPrice.js';

import styles from './account.module.css';
import commerce from './accountCommerce.module.css';

/* ------------------------------------------------------------------ addresses */

/**
 * One account read for this page (memory only). Errors are shown as errors, never as "none".
 */
function useAccountRead(read) {
  const auth = useAuth();
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  });
  const withSession = auth.withSession;
  useEffect(() => {
    const controller = new AbortController();
    withSession(() => readRef.current({ signal: controller.signal })).then(
      (data) => !controller.signal.aborted && setState({ status: 'ready', data, error: null }),
      (error) =>
        !controller.signal.aborted &&
        error?.name !== 'AbortError' &&
        setState({ status: 'error', data: null, error }),
    );
    return () => controller.abort();
  }, [withSession, attempt]);
  const retry = useCallback(() => {
    setState({ status: 'loading', data: null, error: null });
    setAttempt((value) => value + 1);
  }, []);
  const replace = useCallback((data) => setState({ status: 'ready', data, error: null }), []);
  return { ...state, retry, replace };
}

function LoadFailure({ what, error, onRetry, testId }) {
  return (
    <div className={styles.empty} role="alert" data-testid={testId}>
      <p className={styles.emptyTitle}>We could not load your {what}</p>
      <p className={styles.lede}>{describeCommerceError(error, `load your ${what}`)}</p>
      <div>
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  );
}

function blankAddress(fullName = '') {
  return {
    fullName,
    mobile: '',
    house: '',
    street: '',
    area: '',
    landmark: '',
    city: '',
    state: '',
    pinCode: '',
    country: COUNTRY.code,
    label: 'Home',
    isDefault: false,
    latitude: '',
    longitude: '',
    located: false,
  };
}

/**
 * Saved addresses (Phase 17 `/me/addresses`). Held in this page's memory only — never in Web
 * Storage. The server decides the default (the first address becomes default automatically).
 */
export function AddressesSection() {
  const auth = useAuth();
  const list = useAccountRead((options) => commerceApi.getAddresses(options));
  const [editing, setEditing] = useState(null); // null | 'new' | address id
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState(null);
  const headingRef = useRef(null);

  const mutate = async (task, success) => {
    const data = await auth.withSession(task);
    list.replace(data);
    setEditing(null);
    setMessage(success);
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  };

  const rowAction = async (id, task, success) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await mutate(task, success);
    } catch (error) {
      if (error?.code !== HTTP_ERROR_CODES.UNAUTHENTICATED) {
        setMessage(describeCommerceError(error, 'update this address'));
      }
    } finally {
      setBusyId(null);
    }
  };

  const addresses = list.data?.addresses ?? [];
  const editingAddress = addresses.find((address) => address.id === editing);

  return (
    <>
      <PageMeta title={'Addresses'} robots={ROBOTS_PRIVATE} />
      <header className={styles.sectionHeader}>
        <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
          Addresses
        </h1>
        <p className={styles.lede}>Saved delivery addresses for checkout.</p>
      </header>
      <p className="visually-hidden" role="status" aria-live="polite">
        {message}
      </p>

      {list.status === 'loading' && (
        <p className={styles.lede} role="status" data-testid="addresses-loading">
          Loading your addresses…
        </p>
      )}
      {list.status === 'error' && (
        <LoadFailure
          what="addresses"
          error={list.error}
          onRetry={list.retry}
          testId="addresses-error"
        />
      )}

      {list.status === 'ready' && editing === 'new' && (
        <section aria-labelledby="new-address-heading" className={commerce.panel}>
          <h2 id="new-address-heading" className={commerce.subheading}>
            New address
          </h2>
          <DeliveryAddressEditor
            initial={blankAddress(auth.customer?.fullName)}
            submitLabel="Save Address"
            onCancel={() => setEditing(null)}
            onSubmit={(body) => mutate(() => commerceApi.createAddress(body), 'Address saved.')}
          />
        </section>
      )}

      {list.status === 'ready' && editingAddress && (
        <section aria-labelledby="edit-address-heading" className={commerce.panel}>
          <h2 id="edit-address-heading" className={commerce.subheading}>
            Edit address
          </h2>
          <DeliveryAddressEditor
            initial={toFormValues(editingAddress)}
            submitLabel="Save Changes"
            onCancel={() => setEditing(null)}
            onSubmit={(body) =>
              mutate(() => commerceApi.updateAddress(editingAddress.id, body), 'Address updated.')
            }
          />
        </section>
      )}

      {list.status === 'ready' && !editing && (
        <>
          {addresses.length === 0 ? (
            <div className={styles.empty} data-testid="addresses-empty">
              <p className={styles.emptyTitle}>No saved addresses</p>
              <p className={styles.lede}>Save an address to use it quickly at checkout.</p>
            </div>
          ) : (
            <ul className={commerce.addressList} data-testid="address-list">
              {addresses.map((address) => (
                <li
                  key={address.id}
                  className={commerce.addressCard}
                  aria-busy={busyId === address.id || undefined}
                  data-testid="address-card"
                >
                  {address.label && <p className={commerce.badge}>{address.label}</p>}
                  {address.isDefault && <p className={commerce.badge}>Default address</p>}
                  <address className={commerce.address}>
                    {formatAddressLines(address).map((line, index) => (
                      <span key={`${address.id}-${index}`}>
                        {line}
                        <br />
                      </span>
                    ))}
                  </address>
                  <div className={commerce.addressActions}>
                    <Button
                      variant="text"
                      onClick={() => setEditing(address.id)}
                      aria-label={`Edit address: ${address.line1}`}
                    >
                      Edit
                    </Button>
                    {!address.isDefault && (
                      <Button
                        variant="text"
                        disabled={Boolean(busyId)}
                        onClick={() =>
                          rowAction(
                            address.id,
                            () => commerceApi.updateAddress(address.id, { isDefault: true }),
                            'Default address updated.',
                          )
                        }
                        aria-label={`Make default: ${address.line1}`}
                      >
                        Make Default
                      </Button>
                    )}
                    <Button
                      variant="text"
                      disabled={Boolean(busyId)}
                      onClick={() => {
                        if (!window.confirm('Remove this address?')) return;
                        rowAction(
                          address.id,
                          () => commerceApi.removeAddress(address.id),
                          'Address removed.',
                        );
                      }}
                      aria-label={`Remove address: ${address.line1}`}
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className={styles.formActions}>
            {addresses.length < MAX_ADDRESSES ? (
              <Button variant="secondary" onClick={() => setEditing('new')}>
                Add an Address
              </Button>
            ) : (
              <p className={commerce.fine}>
                You have saved the maximum of {MAX_ADDRESSES} addresses. Remove one to add another.
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
}

/* --------------------------------------------------------------------- orders */

const STATE_LABELS = {
  awaiting_payment: 'Awaiting payment',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  expired: 'Expired',
  pending: 'Payment Pending',
  failed: 'Failed',
  paid: 'Paid',
  reconciliation_required: 'Being checked',
  unfulfilled: 'Not yet dispatched',
  processing: 'Being prepared',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  none: 'None',
  requested: 'Refund requested',
  pay_later: 'Pay Later',
};
const label = (value) =>
  STATE_LABELS[value] ?? (value ? value.replace(/[_-]+/g, ' ') : 'Not available');
const money = (paise) => (paise === null ? 'Not calculated' : formatPrice(paise));
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
const formatDate = (iso) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : 'Date not available';
};
const PAGE_SIZE = 10;

/**
 * Order history (Phase 17 `/me/orders`). Shows only orders the server returns, with their
 * recorded totals; an empty history is shown only after a successful read.
 */
export function OrdersSection() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.min(50, Number.parseInt(params.get('page') ?? '1', 10) || 1));
  const list = useAccountRead((options) =>
    commerceApi.listOrders({ page, pageSize: PAGE_SIZE }, options),
  );
  const { retry } = list;
  const lastPage = useRef(page);
  useEffect(() => {
    if (lastPage.current === page) return;
    lastPage.current = page;
    retry();
  }, [page, retry]);
  const meta = list.data?.meta;

  return (
    <>
      <PageMeta title={'Orders'} robots={ROBOTS_PRIVATE} />
      <header className={styles.sectionHeader}>
        <h1 className={styles.title}>My Orders</h1>
      </header>
      {list.status === 'loading' && (
        <p className={styles.lede} role="status" data-testid="orders-loading">
          Loading your orders…
        </p>
      )}
      {list.status === 'error' && (
        <LoadFailure what="orders" error={list.error} onRetry={list.retry} testId="orders-error" />
      )}
      {list.status === 'ready' && list.data.items.length === 0 && (
        <div className={styles.empty} data-testid="orders-empty">
          <p className={styles.emptyTitle}>No orders yet</p>
          <p className={styles.lede}>
            When you place an order, it will appear here.
          </p>
          <div>
            <Button variant="secondary" to="/shop">
              Explore the Collection
            </Button>
          </div>
        </div>
      )}
      {list.status === 'ready' && list.data.items.length > 0 && (
        <>
          <ul className={commerce.orderList} data-testid="order-list">
            {list.data.items.map((order) => (
              <li key={order.id} className={commerce.orderRow} data-testid="order-row">
                <div>
                  <Link
                    to={`/account/orders/${encodeURIComponent(order.id)}`}
                    className={commerce.orderLink}
                  >
                    Order {order.orderNumber || order.id}
                  </Link>
                  <p className={commerce.fine}>
                    Placed {formatDate(order.placedAt)}
                    {order.paymentMethod === 'pay_later' &&
                      order.orderState !== 'cancelled' &&
                      order.paymentState === 'pending' &&
                      ' · Payment pending'}
                    {order.sandbox && ' · Test order'}
                  </p>
                </div>
                <p className={commerce.orderStatus}>{label(order.orderState)}</p>
                <p className={commerce.orderTotal}>{money(order.totals.payablePaise)}</p>
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <nav aria-label="Order pages" className={styles.formActions}>
              <Button
                variant="text"
                disabled={page <= 1}
                onClick={() => setParams({ page: String(page - 1) })}
              >
                Previous
              </Button>
              <span>
                Page {meta.page} of {meta.totalPages}
              </span>
              <Button
                variant="text"
                disabled={!meta.hasNextPage}
                onClick={() => setParams({ page: String(page + 1) })}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </>
  );
}

/**
 * One order (`/me/orders/:id`). Lines show the names and prices recorded when the order was
 * placed (immutable snapshots); nothing is re-priced from the current catalogue.
 */
const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_FOUND = Object.assign(new Error('Order not found'), { status: 404 });

export function OrderDetailSection() {
  const { orderId } = useParams();
  const auth = useAuth();
  // Order ids are UUIDs: anything else cannot be an order, so it is not requested.
  const order = useAccountRead((options) =>
    ORDER_ID.test(orderId ?? '')
      ? commerceApi.getOrder(orderId, options)
      : Promise.reject(NOT_FOUND),
  );
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const notFound =
    order.status === 'error' && (order.error?.status === 404 || order.error?.status === 400);
  const canCancel =
    order.status === 'ready' &&
    order.data.orderState === 'confirmed' &&
    order.data.paymentState === 'pending' &&
    order.data.fulfilmentState === 'unfulfilled' &&
    order.data.paymentMethod === 'pay_later' &&
    !order.data.sandbox;

  const onCancel = async () => {
    if (!canCancel || cancelling || cancelReason.trim().length < 3) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await auth.withSession(() => commerceApi.cancelOrder(order.data.id, cancelReason.trim()));
      order.retry();
    } catch (error) {
      setCancelError(error);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <>
      <PageMeta title={'Order'} robots={ROBOTS_PRIVATE} />
      <p>
        <Link to="/account/orders" className={commerce.orderLink}>
          Back to My Orders
        </Link>
      </p>
      {order.status === 'loading' && (
        <p className={styles.lede} role="status">
          Loading the order…
        </p>
      )}
      {notFound && (
        <div className={styles.empty} data-testid="order-not-found">
          <p className={styles.emptyTitle}>Order not found</p>
          <p className={styles.lede}>This order does not exist on your account.</p>
        </div>
      )}
      {order.status === 'error' && !notFound && (
        <LoadFailure what="order" error={order.error} onRetry={order.retry} testId="order-error" />
      )}
      {order.status === 'ready' && (
        <article data-testid="order-detail" className={commerce.orderDetail}>
          <header className={styles.sectionHeader}>
            <h1 className={styles.title}>Order {order.data.orderNumber || order.data.id}</h1>
            <p className={styles.lede}>
              Placed {formatDate(order.data.placedAt)}
              {order.data.sandbox && ' · Test order'}
            </p>
          </header>
          <dl className={commerce.states}>
            <div>
              <dt>Order</dt>
              <dd>{label(order.data.orderState)}</dd>
            </div>
            <div>
              <dt>Payment</dt>
              <dd>
                {label(order.data.paymentState)}
                {order.data.paymentMethod ? ` · ${label(order.data.paymentMethod)}` : ''}
              </dd>
            </div>
            <div>
              <dt>Delivery</dt>
              <dd>{label(order.data.fulfilmentState)}</dd>
            </div>
            <div>
              <dt>Refund</dt>
              <dd>{label(order.data.refundState)}</dd>
            </div>
          </dl>
          <h2 className={commerce.subheading}>Pieces</h2>
          <ul className={commerce.orderList}>
            {order.data.lines.map((line, index) => (
              <li key={`${line.variantId}-${index}`} className={commerce.orderRow}>
                <div>
                  <p className={commerce.lineName}>{line.productName ?? 'Piece'}</p>
                  <p className={commerce.fine}>
                    Quantity {line.quantity}
                    {line.unitPricePaise !== null && ` · ${formatPrice(line.unitPricePaise)} each`}
                  </p>
                </div>
                <p className={commerce.orderTotal}>{money(line.lineSubtotalPaise)}</p>
              </li>
            ))}
          </ul>
          <dl className={commerce.totals}>
            <div>
              <dt>Merchandise subtotal</dt>
              <dd>{money(order.data.totals.merchandiseSubtotalPaise)}</dd>
            </div>
            <div>
              <dt>Delivery</dt>
              <dd>
                {order.data.shippingConfirmation === 'pending_team'
                  ? 'Confirmed by team'
                  : money(order.data.totals.shippingPaise)}
              </dd>
            </div>
            <div>
              <dt>Taxes</dt>
              <dd>
                {order.data.taxConfirmation === 'pending_team'
                  ? 'Confirmed by team'
                  : money(order.data.totals.taxPaise)}
              </dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>{money(order.data.totals.payablePaise)}</dd>
            </div>
            <div>
              <dt>Amount paid</dt>
              <dd>{money(order.data.amountPaidPaise ?? 0)}</dd>
            </div>
          </dl>
          {order.data.orderState === 'cancelled' && order.data.cancellationReason && (
            <p className={styles.lede} data-testid="cancellation-reason">
              Cancelled: {order.data.cancellationReason}
            </p>
          )}
          {canCancel && (
            <div className={styles.formActions} data-testid="order-cancel">
              <label className={styles.lede} htmlFor="cancel-reason">
                Cancel this order (payment still pending, not yet dispatched)
              </label>
              <textarea
                id="cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                placeholder="Reason for cancellation"
              />
              <Button
                variant="secondary"
                loading={cancelling}
                disabled={cancelReason.trim().length < 3}
                onClick={onCancel}
              >
                Cancel order
              </Button>
              {cancelError && (
                <p role="alert">{describeCommerceError(cancelError, 'cancel this order')}</p>
              )}
            </div>
          )}
        </article>
      )}
    </>
  );
}
