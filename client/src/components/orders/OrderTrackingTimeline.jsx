import { Check } from 'lucide-react';

import { formatOrderDateTime, resolveOrderTracking } from '@jewellery/shared/commerce';

import styles from './orderTracking.module.css';

/**
 * Connected order journey — horizontal on desktop, vertical on mobile.
 * Stages and timestamps come from persisted order tracking only.
 */
export default function OrderTrackingTimeline({ order, className = '', compact = false }) {
  const tracking = resolveOrderTracking(order);
  const cancelled = Boolean(tracking.cancelled);

  return (
    <section
      className={`${styles.timeline} ${className}`.trim()}
      aria-label={compact ? 'Order progress' : 'Order tracking'}
      data-testid="order-tracking-timeline"
      data-compact={compact ? 'true' : undefined}
      data-cancelled={cancelled ? 'true' : undefined}
    >
      <ol className={styles.track}>
        {tracking.stages.map((stage, index) => {
          const stamp = compact ? null : formatOrderDateTime(stage.at);
          return (
            <li
              key={stage.id}
              className={styles.stage}
              data-state={stage.state}
              data-testid={`tracking-stage-${stage.id}`}
            >
              {index > 0 && <span className={styles.connector} aria-hidden="true" />}
              <span className={styles.marker} aria-hidden="true">
                {!compact && stage.state === 'completed' ? (
                  <Check size={14} strokeWidth={2.25} />
                ) : null}
              </span>
              <div className={styles.copy}>
                <p className={styles.label}>{stage.label}</p>
                {stamp ? <p className={styles.when}>{stamp}</p> : null}
              </div>
            </li>
          );
        })}
        {cancelled && (
          <li className={styles.stage} data-state="cancelled" data-testid="tracking-stage-cancelled">
            <span className={styles.connector} aria-hidden="true" />
            <span className={styles.marker} aria-hidden="true" />
            <div className={styles.copy}>
              <p className={styles.label}>Cancelled</p>
              {tracking.cancelled?.at ? (
                <p className={styles.when}>{formatOrderDateTime(tracking.cancelled.at)}</p>
              ) : null}
            </div>
          </li>
        )}
      </ol>
    </section>
  );
}

export function OrderStatusMessage({ order }) {
  const tracking = resolveOrderTracking(order);
  return (
    <p className={styles.statusMessage} data-testid="order-status-message" role="status">
      {tracking.statusMessage}
    </p>
  );
}
