import { useCallback } from 'react';
import { AlertCircle, ChevronDown, CircleCheck, LockKeyhole, RefreshCw } from 'lucide-react';

import { EmptyState, ErrorState } from '../../components/ui/StateBlocks.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useOrdersAdapter } from '../../hooks/useOrdersAdapter.js';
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

function describeOperations(capabilities) {
  if (!capabilities) {
    return {
      icon: 'lock',
      headline: 'Commercial operations status unavailable.',
      summary: 'Order monitoring remains available.',
      detail: 'Server commerce capabilities could not be confirmed. Refresh to try again.',
    };
  }
  const { payLaterOrders, onlinePayments } = capabilities;
  if (!payLaterOrders && !onlinePayments) {
    return {
      icon: 'lock',
      headline: 'Commercial operations are disabled.',
      summary: 'Order monitoring remains available.',
      detail:
        'Commercial order placement, payment capture, shipping, cancellations and refunds remain blocked pending approval.',
    };
  }
  const enabled = [payLaterOrders && 'Pay-later orders', onlinePayments && 'Online payments'];
  return {
    icon: 'ok',
    headline: `${enabled.filter(Boolean).join(' and ')} are enabled.`,
    summary: 'Order monitoring and fulfilment are available.',
    detail: [
      payLaterOrders && 'Customers can place pay-later orders; payment is confirmed by the team.',
      !onlinePayments && 'Online payment capture is not enabled.',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

export function OperationsNotice() {
  const adapter = useOrdersAdapter();
  const fetchCapabilities = useCallback(
    async (signal) => {
      try {
        const stats = await adapter.getStats?.({ signal });
        return stats?.capabilities ?? null;
      } catch (error) {
        if (signal.aborted) throw error;
        return null;
      }
    },
    [adapter],
  );
  const { data, loading } = useAsyncResource(fetchCapabilities);
  if (loading) return null;
  const { icon, headline, summary, detail } = describeOperations(data);
  const Icon = icon === 'ok' ? CircleCheck : LockKeyhole;
  return (
    <details className={styles.notice}>
      <summary>
        <Icon size={16} aria-hidden="true" />
        <span>
          <strong>{headline}</strong> <span className={styles.muted}>{summary}</span>
        </span>
        <span className={styles.disclosureLabel}>
          View details <ChevronDown size={14} aria-hidden="true" />
        </span>
      </summary>
      <p>{detail}</p>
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
