import { isLiveCatalogue } from '../../services/catalogue/source.js';
import { formatPrice } from '../../utils/formatPrice.js';

import styles from './bag.module.css';

/**
 * Merchandise summary shared by the drawer, bag page and checkout, so every surface shows the
 * same figure. Only the merchandise subtotal of available pieces is known: delivery, taxes and
 * the final payable amount are not calculated in this preview, and the copy says so.
 */
export default function BagSummary({ resolved, variant = 'page', heading, children }) {
  const {
    subtotal,
    availableCount,
    blockedCount,
    unverifiedCount = 0,
    pendingCount = 0,
  } = resolved;
  const priceNote = resolved.authoritative
    ? 'Prices checked with your account bag.'
    : isLiveCatalogue
      ? 'Current catalogue prices.'
      : 'Illustrative prices.';
  const compact = variant === 'drawer';
  return (
    <div className={styles.summary} data-variant={variant} data-testid="bag-summary">
      {heading}
      <dl className={styles.summaryRows}>
        <div className={styles.summaryRow}>
          <dt>
            Merchandise subtotal
            <span className={styles.summaryHint}>
              {' '}
              ({availableCount} {availableCount === 1 ? 'piece' : 'pieces'})
            </span>
          </dt>
          <dd data-testid="bag-subtotal">{subtotal === null ? '—' : formatPrice(subtotal)}</dd>
        </div>
        {!compact && (
          <div className={styles.summaryRow}>
            <dt>Delivery</dt>
            <dd className={styles.summaryPending}>Not yet calculated</dd>
          </div>
        )}
      </dl>
      <p className={styles.summaryNote}>
        {compact
          ? `${priceNote} Delivery, any taxes and the final total are not calculated yet.`
          : `${priceNote} Delivery and any taxes may be confirmed by our team for Pay Later orders before final collection.`}
      </p>
      {resolved.items?.some((item) => item.status === 'available' && item.demonstration) && (
        <p className={styles.summaryNote} role="note" data-testid="bag-demonstration-note">
          These pieces use demonstration availability. Purchases are not yet available, and nothing
          will be charged.
        </p>
      )}
      {resolved.items?.some((item) => item.status === 'available' && item.confirmOnOrder) && (
        <p className={styles.summaryNote} role="note" data-testid="bag-confirm-on-order-note">
          Stock for these pieces is confirmed by our team after you place the order. Payment stays
          pending until we confirm availability and delivery details.
        </p>
      )}
      {blockedCount > 0 && (
        <p className={styles.summaryWarning} role="note" data-testid="bag-blocked-note">
          {blockedCount === 1 ? 'One piece is' : `${blockedCount} pieces are`} unavailable and not
          included in the subtotal. Remove {blockedCount === 1 ? 'it' : 'them'} to continue to
          checkout.
        </p>
      )}
      {resolved.priceChangedCount > 0 && (
        <p className={styles.summaryWarning} role="note" data-testid="bag-price-changed-note">
          {resolved.priceChangedCount === 1 ? 'One price has' : 'Some prices have'} changed. The
          subtotal uses the current {resolved.priceChangedCount === 1 ? 'price' : 'prices'}.
        </p>
      )}
      {pendingCount > 0 && (
        <p className={styles.summaryNote} role="status">
          Checking current prices and availability…
        </p>
      )}
      {unverifiedCount > 0 && pendingCount === 0 && (
        <p className={styles.summaryWarning} role="note" data-testid="bag-unverified-note">
          {unverifiedCount === 1 ? 'One piece' : `${unverifiedCount} pieces`} could not be checked
          just now and {unverifiedCount === 1 ? 'is' : 'are'} not included in the subtotal. Your bag
          is unchanged.{' '}
          {resolved.retryCatalogue && (
            <button type="button" className={styles.textAction} onClick={resolved.retryCatalogue}>
              Try again
            </button>
          )}
        </p>
      )}
      {children}
    </div>
  );
}
