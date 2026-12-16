import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';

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

import styles from './account.module.css';
import commerce from './accountCommerce.module.css';
import { OrderHistory, OrdersLoading } from './OrderHistory.jsx';
import OrderDetailView from './OrderDetailView.jsx';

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

const PAGE_SIZE = 10;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function dayBound(value, edge) {
  if (!DAY.test(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(
    year,
    month - 1,
    day,
    edge === 'end' ? 23 : 0,
    edge === 'end' ? 59 : 0,
    edge === 'end' ? 59 : 0,
    edge === 'end' ? 999 : 0,
  );
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/**
 * Order history (`/me/orders`). Filters and cards use the server list; progress comes from
 * the same tracking payload as Order Details.
 */
export function OrdersSection() {
  const auth = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.min(50, Number.parseInt(params.get('page') ?? '1', 10) || 1));
  const q = params.get('q') ?? '';
  const view = params.get('view') ?? 'all';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const [draftQuery, setDraftQuery] = useState(q);
  const request = {
    page,
    pageSize: PAGE_SIZE,
    q: q.trim() || undefined,
    view: view === 'all' ? undefined : view,
    placedFrom: dayBound(from, 'start'),
    placedTo: dayBound(to, 'end'),
  };
  const requestKey = JSON.stringify(request);
  const list = useAccountRead((options) => commerceApi.listOrders(request, options));
  const { retry, replace } = list;
  const lastKey = useRef(requestKey);
  const requestRef = useRef(request);
  requestRef.current = request;

  useEffect(() => {
    setDraftQuery(q);
  }, [q]);

  useEffect(() => {
    if (draftQuery.trim() === q.trim()) return undefined;
    const handle = window.setTimeout(() => {
      const next = new URLSearchParams(params);
      const trimmed = draftQuery.trim();
      if (trimmed) next.set('q', trimmed);
      else next.delete('q');
      next.delete('page');
      setParams(next);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [draftQuery, q, params, setParams]);

  useEffect(() => {
    if (lastKey.current === requestKey) return;
    lastKey.current = requestKey;
    retry();
  }, [requestKey, retry]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      auth.withSession((options) => commerceApi.listOrders(requestRef.current, options)).then(
        (data) => replace(data),
        () => {},
      );
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [auth.withSession, replace]);

  const write = (patch, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (!value || value === 'all') next.delete(key);
      else next.set(key, value);
    }
    if (resetPage) next.delete('page');
    setParams(next);
  };

  const filtered = Boolean(q.trim() || (view && view !== 'all') || from || to);
  const items = list.data?.items ?? [];
  const meta = list.data?.meta;

  return (
    <>
      <PageMeta title={'Orders'} robots={ROBOTS_PRIVATE} />
      {list.status === 'loading' && <OrdersLoading />}
      {list.status === 'error' && (
        <LoadFailure what="orders" error={list.error} onRetry={list.retry} testId="orders-error" />
      )}
      {list.status === 'ready' && (
        <OrderHistory
          items={items}
          meta={meta}
          filters={{ view, from, to }}
          draftQuery={draftQuery}
          onDraftQuery={setDraftQuery}
          onView={(nextView) => write({ view: nextView })}
          onDate={(key, value) => write({ [key]: value })}
          filtered={filtered}
          onClear={() => setParams({})}
          onPage={(nextPage) => {
            const next = new URLSearchParams(params);
            if (nextPage <= 1) next.delete('page');
            else next.set('page', String(nextPage));
            setParams(next);
          }}
        />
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
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const notFound =
    order.status === 'error' && (order.error?.status === 404 || order.error?.status === 400);
  const canCancel =
    order.status === 'ready' &&
    (order.data.canCancel === true ||
      (order.data.orderState === 'confirmed' &&
        order.data.paymentState === 'pending' &&
        order.data.fulfilmentState === 'unfulfilled' &&
        order.data.paymentMethod === 'pay_later' &&
        !order.data.sandbox));

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') order.retry();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [order.retry]);

  const onCancel = async (reason) => {
    if (!canCancel || cancelling || reason.trim().length < 3) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await auth.withSession(() =>
        commerceApi.cancelOrder(order.data.id, reason.trim()),
      );
      order.replace(updated);
    } catch (error) {
      setCancelError(error);
      throw error;
    } finally {
      setCancelling(false);
    }
  };

  return (
    <>
      <PageMeta title={'Order'} robots={ROBOTS_PRIVATE} />
      {order.status === 'loading' && (
        <div className={commerce.detailSkeleton} role="status" data-testid="order-loading">
          <div />
          <div />
          <div />
        </div>
      )}
      {notFound && (
        <div className={styles.empty} data-testid="order-not-found">
          <p className={styles.emptyTitle}>Order not found</p>
          <p className={styles.lede}>This order does not exist on your account.</p>
          <Button variant="secondary" to="/account/orders">
            Back to My Orders
          </Button>
        </div>
      )}
      {order.status === 'error' && !notFound && (
        <LoadFailure what="order" error={order.error} onRetry={order.retry} testId="order-error" />
      )}
      {order.status === 'ready' && (
        <OrderDetailView
          order={order.data}
          canCancel={canCancel}
          onCancel={onCancel}
          cancelling={cancelling}
          cancelError={cancelError}
        />
      )}
    </>
  );
}
