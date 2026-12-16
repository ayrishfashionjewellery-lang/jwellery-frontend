import { Check } from 'lucide-react';

import { formatOrderDateTime, resolveOrderTracking } from '@jewellery/shared/commerce';

import styles from './AdminOrderTracking.module.css';

export default function AdminOrderTracking({ order }) {
  const tracking = resolveOrderTracking(order);
  const cancelled = Boolean(tracking.cancelled);

  return (
    <section className={styles.timeline} aria-label="Order tracking" data-testid="admin-order-tracking">
      <ol className={styles.track}>
        {tracking.stages.map((stage, index) => (
          <li key={stage.id} className={styles.stage} data-state={stage.state}>
            {index > 0 ? <span className={styles.connector} aria-hidden="true" /> : null}
            <span className={styles.marker} aria-hidden="true">
              {stage.state === 'completed' ? <Check size={12} strokeWidth={2.5} /> : null}
            </span>
            <div>
              <p className={styles.label}>{stage.label}</p>
              {stage.at ? <p className={styles.when}>{formatOrderDateTime(stage.at)}</p> : null}
            </div>
          </li>
        ))}
        {cancelled ? (
          <li className={styles.stage} data-state="cancelled">
            <span className={styles.connector} aria-hidden="true" />
            <span className={styles.marker} aria-hidden="true" />
            <div>
              <p className={styles.label}>Cancelled</p>
              {tracking.cancelled?.at ? (
                <p className={styles.when}>{formatOrderDateTime(tracking.cancelled.at)}</p>
              ) : null}
            </div>
          </li>
        ) : null}
      </ol>
      <p className={styles.message}>{tracking.statusMessage}</p>
    </section>
  );
}
