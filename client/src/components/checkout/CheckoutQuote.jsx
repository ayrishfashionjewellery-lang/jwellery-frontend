import { compareQuote } from '../../hooks/useCheckoutQuote.js';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { formatPrice } from '../../utils/formatPrice.js';
import Button from '../ui/Button.jsx';

import styles from './checkout.module.css';

const BLOCKER_TEXT = {
  SHIPPING_POLICY_PENDING: 'Delivery charges have not been set yet.',
  TAX_POLICY_PENDING: 'Tax calculation has not been set up yet.',
  PAYMENT_PROVIDER_UNAVAILABLE: 'Online payment is not connected yet.',
  CART_INVALID: 'Some pieces in your bag changed. Review your bag to continue.',
};
const notCalculated = (paise) => (paise === null ? 'Not yet calculated' : formatPrice(paise));

function lineProblem(line) {
  if (line.status === 'quantity-unavailable') {
    return line.availableQuantity > 0
      ? `Only ${line.availableQuantity} available now.`
      : 'Now sold out.';
  }
  if (line.status === 'unavailable') return 'Currently unavailable.';
  if (line.status === 'removed') return 'No longer part of the collection.';
  return null;
}

/**
 * The server's checkout validation at Review. Shows exactly what the server returned: the
 * merchandise subtotal, line problems and price changes, and every amount it did not calculate
 * as "Not yet calculated" — never zero. It never presents the subtotal as the amount payable.
 */
export default function CheckoutQuote({ state, items }) {
  if (state.status === 'idle') return null;
  if (state.status === 'loading') {
    return (
      <p className={styles.quoteState} role="status" data-testid="quote-loading">
        Checking current prices and availability with our servers…
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <div className={styles.notice} role="alert" data-testid="quote-error">
        <div>
          <p className={styles.noticeTitle}>We could not check your order just now</p>
          <div className={styles.noticeBody}>
            <p>{describeCommerceError(state.error, 'check your bag')}</p>
            <Button variant="secondary" onClick={state.retry}>
              Try again
            </Button>
          </div>
        </div>
      </div>
    );
  }
  const { quote } = state;
  const lines = compareQuote(quote, items);
  const problems = lines.filter((line) => lineProblem(line));
  const changes = lines.filter((line) => line.priceChanged);
  return (
    <section className={styles.quote} aria-labelledby="quote-heading" data-testid="checkout-quote">
      <h3 id="quote-heading" className={styles.quoteTitle}>
        Checked just now
      </h3>
      {problems.length > 0 && (
        <ul className={styles.quoteProblems} data-testid="quote-problems">
          {problems.map((line) => (
            <li key={line.key}>
              <strong>{line.name}</strong>
              {line.summary && ` (${line.summary})`}: {lineProblem(line)}
            </li>
          ))}
        </ul>
      )}
      {changes.length > 0 && (
        <ul className={styles.quoteProblems} data-testid="quote-price-changes">
          {changes.map((line) => (
            <li key={line.key}>
              <strong>{line.name}</strong>: price changed from {formatPrice(line.shownPricePaise)}{' '}
              to {formatPrice(line.unitPricePaise)} each.
            </li>
          ))}
        </ul>
      )}
      <dl className={styles.quoteTotals}>
        <div>
          <dt>Merchandise subtotal</dt>
          <dd data-testid="quote-subtotal">
            {notCalculated(quote.totals.merchandiseSubtotalPaise)}
          </dd>
        </div>
        <div>
          <dt>Delivery</dt>
          <dd data-testid="quote-shipping">
            {quote.shippingConfirmation === 'pending_team'
              ? 'Confirmed by team'
              : notCalculated(quote.totals.shippingPaise)}
          </dd>
        </div>
        <div>
          <dt>Taxes</dt>
          <dd data-testid="quote-tax">
            {quote.taxConfirmation === 'pending_team'
              ? 'Confirmed by team'
              : notCalculated(quote.totals.taxPaise)}
          </dd>
        </div>
        <div>
          <dt>
            {quote.shippingConfirmation === 'pending_team' ||
            quote.taxConfirmation === 'pending_team'
              ? 'Merchandise total'
              : 'Total payable'}
          </dt>
          <dd data-testid="quote-payable">
            {quote.shippingConfirmation === 'pending_team' ||
            quote.taxConfirmation === 'pending_team'
              ? notCalculated(quote.totals.merchandiseSubtotalPaise)
              : notCalculated(quote.totals.payablePaise)}
          </dd>
        </div>
      </dl>
      {(quote.shippingConfirmation === 'pending_team' ||
        quote.taxConfirmation === 'pending_team') && (
        <p className={styles.fine} data-testid="quote-charges-pending">
          Final payable amount will be confirmed once delivery and tax are set by the team.
        </p>
      )}
      {quote.payable && quote.paymentMethod === 'pay_later' && (
        <p className={styles.fine} data-testid="quote-pay-later">
          Pay Later — order will be confirmed with payment pending. No money is collected online.
        </p>
      )}
      {quote.blockers.length > 0 && (
        <ul className={styles.quoteBlockers} data-testid="quote-blockers">
          {quote.blockers.map((code) => (
            <li key={code}>{BLOCKER_TEXT[code] ?? 'Ordering is not available yet.'}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
