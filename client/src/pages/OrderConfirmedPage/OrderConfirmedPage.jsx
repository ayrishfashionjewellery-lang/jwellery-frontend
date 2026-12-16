import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import { Container } from '../../components/layout';
import Button from '../../components/ui/Button.jsx';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import { signInPath } from '../../services/account/returnPath.js';
import { commerceApi } from '../../services/commerce/commerceApi.js';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { AUTH_STATUS, useAuth } from '../../state/authStore.js';
import { formatPrice } from '../../utils/formatPrice.js';

import styles from './OrderConfirmedPage.module.css';

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ORDER_HEADINGS = {
  confirmed: 'Order Confirmed',
  cancelled: 'Order Cancelled',
  awaiting_payment: 'Payment Pending',
  expired: 'Order Expired',
};

const PAYMENT_LABELS = {
  pending: 'Payment Pending',
  paid: 'Paid',
  failed: 'Payment Failed',
  reconciliation_required: 'Payment Review Required',
};

const METHOD_LABELS = {
  pay_later: 'Pay Later',
  sandbox: 'Sandbox',
};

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
      setState({ status: 'signed_out', order: null, error: null });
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

  if (state.status === 'signed_out') {
    return <Navigate to={signInPath(location)} replace />;
  }

  const order = state.order;
  const displayNumber =
    order?.orderNumber || location.state?.orderNumber || order?.id || orderId;
  const heading = ORDER_HEADINGS[order?.orderState] || 'Order Details';
  const paymentLabel = [
    PAYMENT_LABELS[order?.paymentState] || order?.paymentState,
    METHOD_LABELS[order?.paymentMethod] || order?.paymentMethod,
  ]
    .filter(Boolean)
    .join(' · ');
  const chargesPending =
    order?.shippingConfirmation === 'pending_team' || order?.taxConfirmation === 'pending_team';
  const showCelebration = order?.orderState === 'confirmed' && !reducedMotion;

  return (
    <div className={styles.page} data-testid="order-confirmed-page">
      <PageMeta title={heading} robots={ROBOTS_PRIVATE} />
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
            {order.orderState === 'confirmed' && (
              <div
                className={styles.hero}
                data-reduced-motion={reducedMotion ? 'true' : 'false'}
                aria-hidden="true"
              >
                {showCelebration && (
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
            )}
            <h1 className={styles.title}>{heading}</h1>
            <p className={styles.lede}>
              {order.orderState === 'confirmed'
                ? 'Thank you for choosing Ayrish Jewels. Your order has been successfully placed. Our team will review your delivery details and contact you regarding payment and delivery arrangements.'
                : order.orderState === 'cancelled'
                  ? 'This order has been cancelled. If payment was collected, any refund will follow the store policy.'
                  : 'Here are the latest details for this order.'}
            </p>
            <dl className={styles.facts}>
              <div>
                <dt>Order number</dt>
                <dd data-testid="confirmed-order-number">{displayNumber}</dd>
              </div>
              <div>
                <dt>Order status</dt>
                <dd>{order.orderState}</dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>{paymentLabel}</dd>
              </div>
              <div>
                <dt>{chargesPending ? 'Merchandise subtotal' : 'Amount due'}</dt>
                <dd>
                  {formatPrice(
                    chargesPending
                      ? order.totals?.merchandiseSubtotalPaise
                      : order.totals?.payablePaise,
                  )}
                </dd>
              </div>
              <div>
                <dt>Paid so far</dt>
                <dd>{formatPrice(order.amountPaidPaise ?? 0)}</dd>
              </div>
            </dl>
            {chargesPending && (
              <p className={styles.fine}>
                Delivery and tax charges will be confirmed by the team before collection.
              </p>
            )}
            <div className={styles.actions}>
              <Button to={`/account/orders/${encodeURIComponent(order.id)}`}>View My Order</Button>
              <Button variant="secondary" to="/shop">
                Continue Shopping
              </Button>
            </div>
            <p className={styles.fine}>
              <Link to="/account/orders">My Orders</Link>
            </p>
          </div>
        )}
      </Container>
    </div>
  );
}
