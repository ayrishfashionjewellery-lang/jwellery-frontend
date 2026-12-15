import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Navigate, useLocation } from 'react-router';

import { BagSummary } from '../../components/bag';
import CatalogueBreadcrumbs from '../../components/catalogue/CatalogueBreadcrumbs/CatalogueBreadcrumbs.jsx';
import {
  CheckoutDelivery,
  CheckoutQuote,
  ErrorSummary,
  FormFields,
  NotConnectedNotice,
} from '../../components/checkout';
import { Container } from '../../components/layout';
import Button from '../../components/ui/Button.jsx';
import Icon from '../../components/ui/Icon.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { useFormFields } from '../../hooks/useFormFields.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useProductLookup } from '../../hooks/useCatalogueProducts.js';
import { useCheckoutQuote } from '../../hooks/useCheckoutQuote.js';
import { accountLookupIds, resolveAccountBag, resolveBag } from '../../services/bag';
import {
  buildQuoteRequest,
  CHECKOUT_PLACE_FIELDS,
  CONTACT_FIELDS,
  COUNTRY,
  emptyValues,
  getDeliveryOptions,
  hasErrors,
  normalizeMobile,
  schemaFor,
} from '../../services/checkout';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { signInPath } from '../../services/account/returnPath.js';
import { AUTH_STATUS, useAuth, useOptionalAuth } from '../../state/authStore.js';
import { useBag } from '../../state/bagStore.js';
import { formatPrice } from '../../utils/formatPrice.js';

import styles from './CheckoutPage.module.css';

const STEPS = [
  { id: 'details', label: 'Contact & delivery' },
  { id: 'delivery', label: 'Delivery options' },
  { id: 'payment', label: 'Payment' },
  { id: 'review', label: 'Review' },
];
const DETAIL_FIELDS = [...CONTACT_FIELDS, ...CHECKOUT_PLACE_FIELDS];

function pieces(count) {
  return `${count} ${count === 1 ? 'piece' : 'pieces'}`;
}

/**
 * Checkout (`/checkout`, lazy) for a signed-in customer. Personal details stay in this
 * component's memory only. At Review they are sent once to the side-effect-free quote check.
 * Ordering and payment are not connected, so the flow ends at Review without an order.
 */
function CheckoutSession() {
  const bag = useBag();
  const { lines } = bag;
  const isAccount = bag.mode === 'account';
  const auth = useOptionalAuth();
  const productIds = useMemo(
    () => (isAccount ? accountLookupIds(bag.serverCart) : lines.map((line) => line.productId)),
    [isAccount, bag.serverCart, lines],
  );
  const catalogue = useProductLookup(productIds);
  const resolved = isAccount
    ? resolveAccountBag(bag.serverCart, catalogue.lookup)
    : resolveBag(lines, catalogue.lookup);
  const [step, setStep] = useState(0);
  const [completed, setCompleted] = useState(() => new Set());
  const [savingAddress, setSavingAddress] = useState(false);
  const headingRef = useRef(null);
  const deliveryRef = useRef(null);
  const submitting = useRef(false);
  const contactEdited = useRef(new Set());
  const placeEdited = useRef(new Set());
  const customer = auth?.customer;
  const form = useFormFields({
    initialValues: {
      ...emptyValues(DETAIL_FIELDS),
      fullName: customer?.fullName?.trim() ?? '',
      email: customer?.email?.trim() ?? '',
      mobile: customer?.mobile ? normalizeMobile(customer.mobile) : '',
      latitude: '',
      longitude: '',
      located: false,
    },
    schema: schemaFor(DETAIL_FIELDS),
    idPrefix: 'checkout',
  });
  const delivery = getDeliveryOptions(form.values);
  const quoteBody = useMemo(
    () =>
      step === STEPS.length - 1
        ? buildQuoteRequest({ lines, contact: form.values, address: form.values })
        : null,
    [step, lines, form.values],
  );
  const quote = useCheckoutQuote(quoteBody, {
    enabled: step === STEPS.length - 1,
    withSession: auth?.status === AUTH_STATUS.SIGNED_IN ? auth.withSession : undefined,
  });

  useEffect(() => {
    if (step !== 0) return undefined;
    const id = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    return () => cancelAnimationFrame(id);
  }, [step]);

  const goTo = (index) => {
    setStep(index);
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: false }));
  };
  const complete = (index) => {
    setCompleted((previous) => new Set(previous).add(STEPS[index].id));
    goTo(index + 1);
  };
  const canOpen = (index) => index === 0 || STEPS.slice(0, index).every((s) => completed.has(s.id));

  if (bag.status === 'loading' || (isAccount && bag.status !== 'ready')) {
    return (
      <CheckoutFrame>
        <div className={styles.blocked}>
          <h1 className={styles.title}>Checkout</h1>
          {bag.status === 'error' ? (
            <NotConnectedNotice title="We could not load your bag" testId="checkout-bag-error">
              <p>
                {describeCommerceError(bag.error, 'load your bag')} Your bag has not been emptied.
              </p>
              <Button variant="secondary" onClick={bag.retry}>
                Try again
              </Button>
            </NotConnectedNotice>
          ) : (
            <p className={styles.lede} role="status">
              Loading your bag…
            </p>
          )}
        </div>
      </CheckoutFrame>
    );
  }

  if (!resolved.items.length || !resolved.checkoutReady) {
    return (
      <CheckoutFrame>
        <div className={styles.blocked} data-testid="checkout-blocked">
          <h1 className={styles.title}>Checkout</h1>
          {resolved.items.length && resolved.pendingCount > 0 ? (
            <p className={styles.lede} role="status">
              Checking current prices and availability…
            </p>
          ) : resolved.items.length && resolved.unverifiedCount > 0 ? (
            <NotConnectedNotice title="We could not confirm your bag just now">
              <p>
                Current prices and availability could not be checked. Your bag is unchanged; please
                try again in a moment.
              </p>
              <Button variant="secondary" onClick={catalogue.retry}>
                Try again
              </Button>
            </NotConnectedNotice>
          ) : resolved.items.length ? (
            <NotConnectedNotice title="Some pieces in your bag are unavailable">
              <p>
                Remove the unavailable {resolved.blockedCount === 1 ? 'piece' : 'pieces'} from your
                bag to continue to checkout.
              </p>
            </NotConnectedNotice>
          ) : (
            <p className={styles.lede}>Your bag is empty, so there is nothing to check out yet.</p>
          )}
          <div className={styles.actions}>
            {resolved.items.length ? (
              <Button to="/bag">Review Your Bag</Button>
            ) : (
              <Button to="/new-arrivals">Explore New Arrivals</Button>
            )}
            <Button variant="secondary" to="/shop">
              Continue Shopping
            </Button>
          </div>
        </div>
      </CheckoutFrame>
    );
  }

  const current = STEPS[step];
  const onDetailsSubmit = async (event) => {
    event.preventDefault();
    if (submitting.current) return;
    if (hasErrors(form.submit())) return;
    submitting.current = true;
    try {
      const persisted = await deliveryRef.current?.persistIfRequested();
      if (persisted === false) return;
      complete(0);
    } finally {
      submitting.current = false;
    }
  };

  return (
    <CheckoutFrame>
      <h1 className={styles.title}>Checkout</h1>
      <NotConnectedNotice title="Purchasing is not available" testId="sales-unavailable">
        <p>
          Ordering and payment are not connected yet. You can review every step, but no order will
          be placed and nothing will be charged. At Review your details are sent once to check your
          bag and address. A delivery address is saved only if you choose to keep it for future
          orders.
        </p>
      </NotConnectedNotice>
      <nav aria-label="Checkout steps" className={styles.progress}>
        <ol>
          {STEPS.map((item, index) => {
            const isCurrent = index === step;
            const done = completed.has(item.id);
            const label = (
              <>
                <span className={styles.stepNumber} aria-hidden="true">
                  {index + 1}
                </span>
                <span className={styles.stepLabel}>{item.label}</span>
                {done && !isCurrent && <span className="visually-hidden"> (completed)</span>}
              </>
            );
            return (
              <li key={item.id} data-state={isCurrent ? 'current' : done ? 'done' : 'todo'}>
                {canOpen(index) && !isCurrent ? (
                  <button type="button" className={styles.stepLink} onClick={() => goTo(index)}>
                    {label}
                  </button>
                ) : (
                  <span
                    className={styles.stepLink}
                    aria-current={isCurrent ? 'step' : undefined}
                    aria-disabled={isCurrent ? undefined : true}
                  >
                    {label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className={styles.layout}>
        <section className={styles.main} aria-labelledby="checkout-step-heading">
          <h2
            id="checkout-step-heading"
            ref={headingRef}
            tabIndex={-1}
            className={styles.stepHeading}
            data-testid="checkout-step-heading"
          >
            <span className={styles.stepCount}>
              Step {step + 1} of {STEPS.length}
            </span>
            {current.label}
          </h2>

          {current.id === 'details' && (
            <form noValidate onSubmit={onDetailsSubmit} className={styles.form}>
              <ErrorSummary errors={form.errors} fields={DETAIL_FIELDS} fieldId={form.fieldId} />
              <fieldset className={styles.fieldset}>
                <legend className={styles.legend}>Contact</legend>
                <p className={styles.fine}>
                  Used for this order. Corrections here do not change your account profile.
                </p>
                <FormFields
                  fields={DETAIL_FIELDS.slice(0, CONTACT_FIELDS.length)}
                  form={{
                    ...form,
                    setValue(name, value) {
                      contactEdited.current.add(name);
                      form.setValue(name, value);
                    },
                  }}
                />
              </fieldset>
              <fieldset className={styles.fieldset}>
                <legend className={styles.legend}>Delivery address</legend>
                <CheckoutDelivery
                  ref={deliveryRef}
                  form={form}
                  onPending={setSavingAddress}
                  contactEdited={contactEdited}
                  editedRef={placeEdited}
                />
              </fieldset>
              <p className={styles.fine}>
                Fields marked * are required. The map suggests a location; the written address is
                checked on its own. We only check the format here, and delivery to your area is not
                confirmed in this preview.
              </p>
              <div className={styles.stepActions}>
                <Button
                  type="submit"
                  size="lg"
                  loading={savingAddress}
                  loadingLabel="Saving your address"
                >
                  Continue to Delivery Options
                </Button>
                <Button variant="text" to="/bag">
                  Back to Bag
                </Button>
              </div>
            </form>
          )}

          {current.id === 'delivery' && (
            <div className={styles.form}>
              {delivery.status === 'not-configured' && (
                <NotConnectedNotice
                  title="Delivery options are not available yet"
                  testId="delivery-pending"
                >
                  <p>
                    Delivery methods, charges and timings for PIN code {form.values.pinCode} will be
                    confirmed once delivery is connected. No delivery charge is included in this
                    preview.
                  </p>
                </NotConnectedNotice>
              )}
              <div className={styles.stepActions}>
                <Button size="lg" onClick={() => complete(1)}>
                  Continue to Payment
                </Button>
                <Button variant="text" onClick={() => goTo(0)}>
                  Back
                </Button>
              </div>
            </div>
          )}

          {current.id === 'payment' && (
            <div className={styles.form}>
              <NotConnectedNotice title="Payment is not connected" testId="payment-preview">
                <p>
                  This preview does not take payment and never asks for card numbers, CVV, UPI PIN,
                  bank details or one-time passwords.
                </p>
                <p>
                  When payment is connected, you will choose how to pay here and complete payment
                  with the payment provider.
                </p>
              </NotConnectedNotice>
              <div className={styles.futureMethods}>
                <h3 className={styles.subheading}>Planned payment options</h3>
                <ul>
                  {['UPI', 'Debit and credit cards', 'Net banking'].map((method) => (
                    <li key={method}>
                      <span>{method}</span>
                      <span className={styles.pill}>Not available yet</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className={styles.stepActions}>
                <Button size="lg" onClick={() => complete(2)}>
                  Continue to Review
                </Button>
                <Button variant="text" onClick={() => goTo(1)}>
                  Back
                </Button>
              </div>
            </div>
          )}

          {current.id === 'review' && (
            <Review
              resolved={resolved}
              values={form.values}
              quote={quote}
              onEdit={goTo}
              onBack={() => goTo(2)}
            />
          )}
        </section>

        <OrderSummaryAside resolved={resolved} />
      </div>
    </CheckoutFrame>
  );
}

export default function CheckoutPage() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.status === AUTH_STATUS.UNKNOWN) {
    return (
      <CheckoutFrame>
        <div className={styles.blocked} data-testid="checkout-auth">
          <h1 className={styles.title}>Checkout</h1>
          <p className={styles.lede} role="status">
            Checking your sign-in…
          </p>
        </div>
      </CheckoutFrame>
    );
  }
  if (auth.status === AUTH_STATUS.UNAVAILABLE) {
    return (
      <CheckoutFrame>
        <div className={styles.blocked} data-testid="checkout-auth">
          <h1 className={styles.title}>Checkout</h1>
          <NotConnectedNotice title="We could not check your sign-in">
            <p>Checkout stays closed until your session can be confirmed. Your bag is unchanged.</p>
            <Button variant="secondary" onClick={() => auth.refresh()}>
              Try again
            </Button>
          </NotConnectedNotice>
        </div>
      </CheckoutFrame>
    );
  }
  if (auth.status !== AUTH_STATUS.SIGNED_IN) {
    return (
      <Navigate to={signInPath(location, auth.expired ? { reason: 'expired' } : {})} replace />
    );
  }
  return <CheckoutSession />;
}

function CheckoutFrame({ children }) {
  return (
    <div className={styles.page} data-testid="checkout-page">
      <PageMeta title={'Checkout'} robots={ROBOTS_PRIVATE} />
      <meta name="robots" content="noindex" />
      <Container size="wide">
        <CatalogueBreadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Shopping Bag', to: '/bag' },
            { label: 'Checkout' },
          ]}
        />
        {children}
      </Container>
    </div>
  );
}

function Review({ resolved, values, quote, onEdit, onBack }) {
  const stateLabel = values.state;
  return (
    <div className={styles.form} data-testid="checkout-review">
      <section className={styles.reviewBlock} aria-labelledby="review-items">
        <div className={styles.reviewHead}>
          <h3 id="review-items" className={styles.subheading}>
            Pieces ({pieces(resolved.itemCount)})
          </h3>
          <Button variant="text" to="/bag">
            Edit bag
          </Button>
        </div>
        <ul className={styles.reviewItems}>
          {resolved.items.map((item) => (
            <li key={item.key}>
              <span className={styles.reviewName}>{item.name}</span>
              <span className={styles.reviewMeta}>
                {item.summary ? `${item.summary} · ` : ''}Quantity {item.line.quantity}
              </span>
              <span className={styles.reviewPrice}>{formatPrice(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.reviewBlock} aria-labelledby="review-contact">
        <div className={styles.reviewHead}>
          <h3 id="review-contact" className={styles.subheading}>
            Contact and delivery address
          </h3>
          <Button
            variant="text"
            onClick={() => onEdit(0)}
            aria-label="Edit contact and delivery address"
          >
            Edit
          </Button>
        </div>
        <address className={styles.address}>
          {values.fullName}
          <br />
          {values.email} · {values.mobile}
          <br />
          {values.house || values.line1}
          {values.street && (
            <>
              <br />
              {values.street}
            </>
          )}
          {!values.street && values.line2 && (
            <>
              <br />
              {values.line2}
            </>
          )}
          {values.area && (
            <>
              <br />
              {values.area}
            </>
          )}
          {values.landmark && (
            <>
              <br />
              {values.landmark}
            </>
          )}
          <br />
          {values.city}, {stateLabel} {values.pinCode}
          <br />
          {COUNTRY.name}
        </address>
      </section>
      <section className={styles.reviewBlock} aria-labelledby="review-delivery">
        <div className={styles.reviewHead}>
          <h3 id="review-delivery" className={styles.subheading}>
            Delivery
          </h3>
          <Button variant="text" onClick={() => onEdit(1)} aria-label="Edit delivery">
            Edit
          </Button>
        </div>
        <p className={styles.reviewText}>To be confirmed. No delivery charge is included.</p>
      </section>
      <section className={styles.reviewBlock} aria-labelledby="review-payment">
        <div className={styles.reviewHead}>
          <h3 id="review-payment" className={styles.subheading}>
            Payment
          </h3>
        </div>
        <p className={styles.reviewText}>Not connected in this preview.</p>
      </section>
      <CheckoutQuote state={quote} items={resolved.items} />
      <div className={styles.finalAction}>
        <Button size="lg" fullWidth disabled aria-describedby="order-not-connected">
          Place Order
        </Button>
        <p id="order-not-connected" className={styles.fine} data-testid="order-not-connected">
          Ordering and payment are not connected yet, so an order cannot be placed. Nothing has been
          charged and your bag is unchanged.
        </p>
        <Button variant="text" onClick={onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}

function OrderSummaryAside({ resolved }) {
  const desktop = useMediaQuery('(min-width: 1024px)');
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const open = desktop || expanded;
  return (
    <aside className={styles.aside} aria-label="Order summary" data-testid="checkout-summary">
      {!desktop && (
        <button
          type="button"
          className={styles.summaryToggle}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((value) => !value)}
        >
          <span>{expanded ? 'Hide' : 'Show'} order summary</span>
          <span className={styles.summaryToggleTotal}>
            {formatPrice(resolved.subtotal)}
            <Icon icon={ChevronDown} size={18} />
          </span>
        </button>
      )}
      <div id={panelId} hidden={!open} className={styles.summaryPanel}>
        <BagSummary
          resolved={resolved}
          heading={
            <>
              <h2 className={styles.summaryTitle}>Order Summary</h2>
              <ul className={styles.summaryItems}>
                {resolved.items.map((item) => (
                  <li key={item.key}>
                    <img src={item.image?.src} alt="" width="56" height="70" loading="lazy" />
                    <span>
                      <span className={styles.reviewName}>{item.name}</span>
                      <span className={styles.reviewMeta}>
                        {item.summary} · Qty {item.line.quantity}
                      </span>
                    </span>
                    <span className={styles.reviewPrice}>{formatPrice(item.lineTotal)}</span>
                  </li>
                ))}
              </ul>
            </>
          }
        />
      </div>
    </aside>
  );
}
