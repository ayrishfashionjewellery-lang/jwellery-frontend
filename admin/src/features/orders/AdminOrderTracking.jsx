import { Check, X } from 'lucide-react';

import { TRACKING_STAGES, formatOrderDateTime, resolveOrderTracking } from '@jewellery/shared/commerce';

import styles from './AdminOrderTracking.module.css';

const STAGE_INDEX = Object.fromEntries(TRACKING_STAGES.map((stage, index) => [stage.id, index]));

function progressPercent(tracking, columnCount) {
  const span = Math.max((columnCount || 5) - 1, 1);
  if (tracking.cancelled) {
    const completed = tracking.stages.filter((stage) => stage.state === 'completed');
    if (completed.length === 0) return 0;
    return ((completed.length - 1) / span) * 100;
  }
  const id = tracking.currentStageId;
  if (id === 'awaiting_payment' || id === 'expired') return 0;
  const index = STAGE_INDEX[id] ?? 0;
  return (index / span) * 100;
}

export default function AdminOrderTracking({ order }) {
  const tracking = resolveOrderTracking(order);
  const cancelled = Boolean(tracking.cancelled);
  const columnCount = tracking.stages.length + (cancelled ? 1 : 0);
  const percent = progressPercent(tracking, columnCount);

  return (
    <section
      className={styles.timeline}
      aria-label="Order tracking"
      data-testid="admin-order-tracking"
      data-cancelled={cancelled ? 'true' : undefined}
      style={{ '--cols': String(Math.max(columnCount, 1)), '--progress': `${percent}%` }}
    >
      <p className={styles.message}>{tracking.statusMessage}</p>
      <div className={styles.trackWrap}>
        <div className={styles.rail} aria-hidden="true">
          <span className={styles.railBase} />
          <span className={styles.railProgress} />
        </div>
        <ol className={styles.track}>
          {tracking.stages.map((stage) => (
            <li
              key={stage.id}
              className={styles.stage}
              data-state={stage.state}
              data-testid={`admin-stage-${stage.id}`}
            >
              <span className={styles.marker} aria-hidden="true">
                {stage.state === 'completed' || stage.state === 'current' ? (
                  <Check size={14} strokeWidth={2.5} />
                ) : null}
              </span>
              <div className={styles.copy}>
                <p className={styles.label}>{stage.label}</p>
                {stage.at ? <p className={styles.when}>{formatOrderDateTime(stage.at)}</p> : null}
              </div>
            </li>
          ))}
          {cancelled ? (
            <li className={styles.stage} data-state="cancelled" data-testid="admin-stage-cancelled">
              <span className={styles.marker} aria-hidden="true">
                <X size={14} strokeWidth={2.5} />
              </span>
              <div className={styles.copy}>
                <p className={styles.label}>Cancelled</p>
                {tracking.cancelled?.at ? (
                  <p className={styles.when}>{formatOrderDateTime(tracking.cancelled.at)}</p>
                ) : null}
                {tracking.cancelled?.reason ? (
                  <p className={styles.when}>{tracking.cancelled.reason}</p>
                ) : null}
              </div>
            </li>
          ) : null}
        </ol>
      </div>
    </section>
  );
}
