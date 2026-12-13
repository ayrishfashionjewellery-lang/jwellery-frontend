import { AlertCircle, ChevronDown, LockKeyhole, RefreshCw } from 'lucide-react';

import { EmptyState, ErrorState } from '../../components/ui/StateBlocks.jsx';
import { orderLabel } from './orderMeta.js';
import styles from './OrdersStudio.module.css';

export function RefreshOrders({ busy, onClick, label = 'Refresh' }) {
  return (
    <button type="button" className={styles.button} disabled={busy} onClick={onClick}>
      <RefreshCw className={busy ? styles.spinning : undefined} size={15} aria-hidden="true" />
      {busy ? 'Refreshing…' : label}
    </button>
  );
}

export function OperationsNotice() {
  return (
    <details className={styles.notice}>
      <summary>
        <LockKeyhole size={16} aria-hidden="true" />
        <span>
          <strong>Commercial operations are disabled.</strong>{' '}
          <span className={styles.muted}>Order monitoring remains available.</span>
        </span>
        <span className={styles.disclosureLabel}>
          View details <ChevronDown size={14} aria-hidden="true" />
        </span>
      </summary>
      <p>
        Commercial order placement, payment capture, shipping, cancellations and refunds remain
        blocked pending approval.
      </p>
    </details>
  );
}

export function OrderStatus({ value, tones = {} }) {
  const tone = tones[value] ?? 'neutral';
  return (
    <span className={styles.status} data-tone={tone}>
      {orderLabel(value)}
    </span>
  );
}

export function OrderError({ message, onRetry }) {
  const unavailable = /unavailable|503|commerce (write|storage)/i.test(message);
  return (
    <ErrorState
      title={unavailable ? 'Order monitoring unavailable' : 'Unable to load orders'}
      message={
        unavailable ? 'Order records are temporarily unavailable. Please try again.' : message
      }
      onRetry={onRetry}
    />
  );
}

export function NoOrderResults({ lookup, filtered, onClear, onRefresh }) {
  if (lookup) {
    return (
      <EmptyState title="Order not found" description="Check the full order ID and try again." />
    );
  }

  return (
    <div className={styles.empty}>
      <div aria-hidden="true" className={styles.emptyMark}>
        <svg
          width="29"
          height="27"
          viewBox="0 0 32 30"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 10V3h9v11M21 6h3m-3 3h3M5 15l10-5 11 5-11 5-10-5v9l10 4 11-4v-9M15 20v8m-5-15 11 5" />
        </svg>
      </div>
      <h3>{filtered ? 'No orders match your filters.' : 'No orders recorded yet.'}</h3>
      <p>
        {filtered
          ? 'Try a different order status or adjust your filters.'
          : 'Order activity will appear here when records become available.'}
      </p>
      <button className={styles.button} type="button" onClick={filtered ? onClear : onRefresh}>
        {filtered ? 'Clear filters' : 'Refresh orders'}
      </button>
    </div>
  );
}

export function ReconciliationIndicator({ required }) {
  if (required === true) {
    return (
      <span className={styles.flag}>
        <AlertCircle size={15} aria-hidden="true" /> Flagged
      </span>
    );
  }
  return <span className={styles.muted}>{required === false ? 'Clear' : 'Unavailable'}</span>;
}
