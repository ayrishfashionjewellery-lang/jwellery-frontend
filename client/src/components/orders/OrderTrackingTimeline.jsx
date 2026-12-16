import { useLayoutEffect, useRef } from 'react';
import { Check, Package, X } from 'lucide-react';

import {
  TRACKING_STAGES,
  formatOrderDateTime,
  resolveOrderTracking,
} from '@jewellery/shared/commerce';

import styles from './orderTracking.module.css';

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

function latestUpdate(tracking) {
  if (tracking.cancelled?.at) return tracking.cancelled.at;
  for (let i = tracking.stages.length - 1; i >= 0; i -= 1) {
    if (tracking.stages[i].at) return tracking.stages[i].at;
  }
  return null;
}

function stageList(tracking) {
  if (tracking.cancelled) {
    return tracking.stages.filter(
      (stage) => stage.state === 'completed' || stage.state === 'current',
    );
  }
  return TRACKING_STAGES.map((meta) => {
    const found = tracking.stages.find((stage) => stage.id === meta.id);
    return (
      found ?? {
        id: meta.id,
        label: meta.label,
        state: 'upcoming',
        at: null,
      }
    );
  });
}

/**
 * Continuous order progress track.
 * Desktop: equal-column grid with a single horizontal rail + progress overlay.
 * Mobile: vertical continuous rail. Timestamps never invent delivery estimates.
 */
export default function OrderTrackingTimeline({ order, className = '', compact = false }) {
  const tracking = resolveOrderTracking(order);
  const cancelled = Boolean(tracking.cancelled);
  const latest = latestUpdate(tracking);
  const stages = stageList(tracking);
  const columnCount = stages.length + (cancelled ? 1 : 0);
  const percent = progressPercent(tracking, columnCount);
  const trackRef = useRef(null);

  useLayoutEffect(() => {
    const root = trackRef.current;
    if (!root) return undefined;
    const measure = () => {
      const markers = root.querySelectorAll('[data-marker]');
      if (markers.length < 2) return;
      const wrap = root.getBoundingClientRect();
      const first = markers[0].getBoundingClientRect();
      const last = markers[markers.length - 1].getBoundingClientRect();
      const horizontal =
        compact || window.matchMedia('(min-width: 768px)').matches;
      if (horizontal) {
        const left = first.left - wrap.left + first.width / 2;
        const width = last.left + last.width / 2 - (first.left + first.width / 2);
        root.style.setProperty('--rail-top', `${first.top - wrap.top + first.height / 2 - 1}px`);
        root.style.setProperty('--rail-left', `${left}px`);
        root.style.setProperty('--rail-size', `${Math.max(width, 0)}px`);
        root.dataset.rail = 'horizontal';
      } else {
        const top = first.top - wrap.top + first.height / 2;
        const height = last.top + last.height / 2 - (first.top + first.height / 2);
        root.style.setProperty('--rail-top', `${top}px`);
        root.style.setProperty('--rail-left', `${first.left - wrap.left + first.width / 2 - 1}px`);
        root.style.setProperty('--rail-size', `${Math.max(height, 0)}px`);
        root.dataset.rail = 'vertical';
      }
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [columnCount, compact, cancelled, tracking.currentStageId]);

  return (
    <section
      className={`${styles.panel} ${compact ? styles.compact : ''} ${className}`.trim()}
      aria-label="Track your order"
      data-testid="order-tracking-timeline"
      data-cancelled={cancelled ? 'true' : undefined}
      data-compact={compact ? 'true' : undefined}
      style={{ '--cols': String(Math.max(columnCount, 1)) }}
    >
      {!compact ? (
        <header className={styles.panelHead}>
          <h2 className={styles.panelTitle}>Track your order</h2>
          <div className={styles.statusRow} data-testid="order-status-message" role="status">
            <span className={styles.statusIcon} aria-hidden="true">
              <Package size={18} strokeWidth={1.75} />
            </span>
            <p className={styles.statusCopy}>{tracking.statusMessage}</p>
          </div>
        </header>
      ) : null}

      <div className={styles.trackWrap} ref={trackRef}>
        <div className={styles.rail} style={{ '--progress': `${percent}%` }} aria-hidden="true">
          <span className={styles.railBase} />
          <span className={styles.railProgress} />
        </div>

        <ol className={styles.track}>
          {stages.map((stage) => {
            const stamp = compact ? null : formatOrderDateTime(stage.at);
            const showCheck = stage.state === 'completed' || stage.state === 'current';
            return (
              <li
                key={stage.id}
                className={styles.stage}
                data-state={stage.state}
                data-testid={`tracking-stage-${stage.id}`}
              >
                <span className={styles.marker} data-marker="" aria-hidden="true">
                  {showCheck ? <Check size={14} strokeWidth={2.5} /> : null}
                </span>
                <div className={styles.copy}>
                  <p className={styles.label}>{stage.label}</p>
                  {!compact ? (
                    stamp ? (
                      <p className={styles.when}>{stamp}</p>
                    ) : (
                      <p className={styles.whenSpacer} aria-hidden="true" />
                    )
                  ) : null}
                </div>
              </li>
            );
          })}
          {cancelled ? (
            <li
              className={styles.stage}
              data-state="cancelled"
              data-testid="tracking-stage-cancelled"
            >
              <span className={styles.marker} data-marker="" aria-hidden="true">
                <X size={14} strokeWidth={2.5} />
              </span>
              <div className={styles.copy}>
                <p className={styles.label}>Cancelled</p>
                {!compact && tracking.cancelled?.at ? (
                  <p className={styles.when}>{formatOrderDateTime(tracking.cancelled.at)}</p>
                ) : !compact ? (
                  <p className={styles.whenSpacer} aria-hidden="true" />
                ) : null}
              </div>
            </li>
          ) : null}
        </ol>
      </div>

      {!compact && cancelled && tracking.cancelled?.reason ? (
        <div className={styles.cancelNote} data-testid="cancellation-section">
          <p className={styles.cancelTitle}>Order cancelled</p>
          <p className={styles.cancelMeta}>
            {tracking.cancelled.at ? formatOrderDateTime(tracking.cancelled.at) : null}
            {order.cancelledBy === 'admin'
              ? ' · Cancelled by Ayrish Jewels'
              : order.cancelledBy === 'customer'
                ? ' · Cancelled by you'
                : ''}
          </p>
          <p className={styles.cancelReason} data-testid="cancellation-reason">
            {tracking.cancelled.reason}
          </p>
        </div>
      ) : null}

      {!compact && latest ? (
        <p className={styles.latest}>Latest update · {formatOrderDateTime(latest)}</p>
      ) : null}
    </section>
  );
}
