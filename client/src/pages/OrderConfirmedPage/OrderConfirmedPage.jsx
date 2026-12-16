import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import { Container } from '../../components/layout';
import Button from '../../components/ui/Button.jsx';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import { commerceApi } from '../../services/commerce/commerceApi.js';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { AUTH_STATUS, useAuth } from '../../state/authStore.js';
import { formatPrice } from '../../utils/formatPrice.js';

import styles from './OrderConfirmedPage.module.css';

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Order Confirmed — fetches the persisted order by id. Refresh never re-creates an order.
 */
export default function OrderConfirmedPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const auth = useAuth();
  const [state, setState] = useState({ status: 'loading', order: null, error: null });
  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
    [],
  );

  useEffect(() => {
    if (auth.status === AUTH_STATUS.UNKNOWN) return undefined;
    if (auth.status !== AUTH_STATUS.SIGNED_IN) {
      setState({ status: 'error', order: null, error: { status: 401, message: 'Sign in required' } });
      return undefined;
    }
    if (!ORDER_ID.test(orderId ?? '')) {
      setState({ status: 'error', order: null, error: { status: 404, message: 'Not found' } });
      return undefined;
    }
    let active = true;
    const run = () => commerceApi.getOrder(orderId);
    (auth.withSession ? auth.withSession(run) : run()).then(
      (order) => active && setState({ status: 'ready', order, error: null }),
      (error) => active && setState({ status: 'error', order: null, error }),
    );
    return () => {
      active = false;
    };
  }, [auth.status, auth.withSession, orderId]);

  const order = state.order;
  const displayNumber =
    order?.orderNumber || location.state?.orderNumber || order?.id || orderId;

  return (
    <div className={styles.page} data-testid="order-confirmed-page">
      <PageMeta title="Order Confirmed" robots={ROBOTS_PRIVATE} />
      <Container size="narrow">
        {state.status === 'loading' && (
          <p className={styles.lede} role="status">
            Loading your order…
          </p>
        )}
        {state.status === 'error' && (
          <div className={styles.panel} role="alert">
            <h1 className={styles.title}>We could not load this order</h1>
            <p className={styles.lede}>
              {describeCommerceError(state.error, 'load your order')} Your order was not placed
              again.
            </p>
            <div className={styles.actions}>
              <Button to="/account/orders">My Orders</Button>
              <Button variant="secondary" to="/shop">
                Continue Shopping
              </Button>
            </div>
          </div>
        )}
        {state.status === 'ready' && order && (
          <div className={styles.panel}>
            <div
              className={styles.hero}
              data-reduced-motion={reducedMotion ? 'true' : 'false'}
              aria-hidden="true"
            >
              {!reducedMotion && (
                <div className={styles.particles}>
                  {Array.from({ length: 18 }, (_, i) => (
                    <span key={i} className={styles.particle} style={{ '--i': i }} />
                  ))}
                </div>
              )}
              <div className={styles.check} data-testid="order-confirmed-check">
                <svg viewBox="0 0 64 64" fill="none">
                  <circle cx="32" cy="32" r="30" stroke="currentColor" strokeWidth="2" />
                  <path
                    d="M18 33.5 27 42.5 46 22"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>
            <h1 className={styles.title}>Order Confirmed</h1>
            <p className={styles.lede}>
              Thank you. Your order is confirmed with payment pending. We will be in touch about
              delivery and payment.
            </p>
            <dl className={styles.facts}>
              <div>
                <dt>Order number</dt>
                <dd data-testid="confirmed-order-number">{displayNumber}</dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>Payment Pending · Pay Later</dd>
              </div>
              <div>
                <dt>Amount due</dt>
                <dd>{formatPrice(order.totals.payablePaise)}</dd>
              </div>
              <div>
                <dt>Paid so far</dt>
                <dd>{formatPrice(order.amountPaidPaise ?? 0)}</dd>
              </div>
            </dl>
            <div className={styles.actions}>
              <Button to={`/account/orders/${encodeURIComponent(order.id)}`}>View Order</Button>
              <Button variant="secondary" to="/account/orders">
                My Orders
              </Button>
            </div>
            <p className={styles.fine}>
              <Link to="/shop">Continue shopping</Link>
            </p>
          </div>
        )}
      </Container>
    </div>
  );
}
