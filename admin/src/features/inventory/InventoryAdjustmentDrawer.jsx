import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

import {
  isStockQuantity,
  signedUnits,
  stockNumber,
  stockState,
  variantDescription,
} from './inventoryPresentation.js';
import styles from './InventoryStudio.module.css';

const modes = [
  ['add', 'Add stock'],
  ['remove', 'Remove stock'],
  ['set', 'Set available'],
];

function requestKey() {
  return `p18b-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

function validation({ quantity, delta, next, reserved, reason }) {
  if (
    quantity === null ||
    !isStockQuantity(quantity) ||
    !Number.isSafeInteger(delta) ||
    delta === 0
  ) {
    return 'Enter a whole number that changes the available stock.';
  }
  if (!isStockQuantity(next))
    return 'Available stock cannot go below zero or exceed its allowed range.';
  if (reserved !== null && !Number.isSafeInteger(next + reserved)) {
    return 'Available and reserved stock together exceed the allowed range.';
  }
  if (!reason || reason.length > 300) return 'Enter an adjustment reason of 1–300 characters.';
  return '';
}

export default function InventoryAdjustmentDrawer({ row, adapter, onClose, onSuccess }) {
  const id = useId();
  const dialog = useRef(null);
  const pending = useRef(false);
  const key = useRef(null);
  const [liveRow, setLiveRow] = useState(row);
  const [refreshingRow, setRefreshingRow] = useState(false);
  const [mode, setMode] = useState('add');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [conflictRecoverable, setConflictRecoverable] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const initialized = stockState(liveRow) !== 'missing';
  const baseline = initialized ? liveRow.availableStock : 0;
  const reserved =
    initialized && isStockQuantity(liveRow.reservedStock) ? liveRow.reservedStock : null;
  const units = /^\d+$/.test(quantity) ? Number(quantity) : null;
  const delta =
    units === null ? null : mode === 'set' ? units - baseline : mode === 'remove' ? -units : units;
  const next = delta === null ? null : baseline + delta;
  const preview =
    isStockQuantity(next) && (reserved === null || Number.isSafeInteger(next + reserved));
  const label = variantDescription(liveRow.options);

  useEffect(() => {
    const layer = dialog.current;
    const trigger = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (typeof layer.showModal === 'function') layer.showModal();
    else layer.setAttribute('open', '');
    layer.querySelector('input')?.focus();
    return () => {
      if (typeof layer.close === 'function') layer.close();
      document.body.style.overflow = overflow;
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);

  function edit(setter, value) {
    key.current = null;
    setError('');
    setConflictRecoverable(false);
    setter(value);
  }

  function close() {
    if (!pending.current && !refreshingRow) onClose();
  }

  async function refreshBalance() {
    if (typeof adapter.getInventoryItem !== 'function' || refreshingRow) return;
    setRefreshingRow(true);
    try {
      const latest = await adapter.getInventoryItem(liveRow.variantId);
      setLiveRow((prev) => ({ ...prev, ...latest }));
      key.current = null;
      setError('');
      setConflictRecoverable(false);
    } catch (refreshError) {
      setError(refreshError?.message || 'Unable to reload latest variant stock balance.');
    } finally {
      setRefreshingRow(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const trimmedReason = reason.trim();
    const invalid = validation({ quantity: units, delta, next, reserved, reason: trimmedReason });
    if (invalid) {
      setError(invalid);
      return;
    }
    setError('');
    setConflictRecoverable(false);
    pending.current = true;
    setSubmitting(true);
    key.current ??= requestKey();
    try {
      const result = await adapter.adjustInventory({
        variantId: liveRow.variantId,
        delta,
        nextAvailableStock: next,
        currentAvailableStock: baseline,
        reason: trimmedReason,
        idempotencyKey: key.current,
      });
      const confirmed = result.inventory;
      if (confirmed?.initialized === false || !isStockQuantity(confirmed?.availableStock)) {
        throw new Error(
          'Unable to confirm the updated balance. Retry the same adjustment to verify it.',
        );
      }
      onSuccess(confirmed.availableStock, result.isPreviewMutation);
    } catch (failure) {
      const isConflict = failure?.code === 'STOCK_CONFLICT' || failure?.status === 409;
      if (isConflict) {
        key.current = null;
        setConflictRecoverable(typeof adapter.getInventoryItem === 'function');
      }
      setError(failure?.message || 'Unable to adjust stock. Please try again.');
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.drawer}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <form className={styles.drawerForm} onSubmit={submit} noValidate>
        <header className={styles.drawerHeader}>
          <div>
            <p className={styles.eyebrow}>Variant inventory</p>
            <h2 id={id}>Adjust stock.</h2>
          </div>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Close stock adjustment"
            disabled={submitting}
            onClick={close}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className={styles.drawerBody}>
          <section className={styles.target} aria-label="Selected variant">
            <strong>
              {liveRow.productName || liveRow.productId || 'Product details unavailable'}
            </strong>
            <p>{label || liveRow.variantId}</p>
            {liveRow.sku ? (
              <p className={styles.fullSku}>SKU {liveRow.sku}</p>
            ) : (
              <p>SKU unavailable</p>
            )}
            <dl className={styles.balances}>
              <div>
                <dt>Available</dt>
                <dd>{initialized ? stockNumber.format(baseline) : 'Uninitialized'}</dd>
              </div>
              <div>
                <dt>Reserved</dt>
                <dd>{reserved === null ? 'Unavailable' : stockNumber.format(reserved)}</dd>
              </div>
            </dl>
          </section>
          {!initialized && (
            <p className={styles.help}>Adding stock will initialize inventory for this variant.</p>
          )}
          {adapter.isPreview && (
            <p className={styles.help}>Preview adjustments apply to local demonstration stock.</p>
          )}
          <fieldset disabled={submitting} className={styles.operation}>
            <legend>Adjustment</legend>
            <div role="group" aria-label="Adjustment direction">
              {modes.map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => edit(setMode, value)}
                >
                  {text}
                </button>
              ))}
            </div>
          </fieldset>
          <div className={styles.field}>
            <label htmlFor={id + '-quantity'}>
              {mode === 'set' ? 'New available stock' : 'Quantity'}
            </label>
            <input
              id={id + '-quantity'}
              value={quantity}
              inputMode="numeric"
              disabled={submitting}
              required
              onChange={(event) => edit(setQuantity, event.target.value)}
              placeholder="Whole units"
            />
          </div>
          <div className={styles.field}>
            <label htmlFor={id + '-reason'}>Adjustment reason</label>
            <textarea
              id={id + '-reason'}
              value={reason}
              rows={3}
              maxLength={300}
              disabled={submitting}
              required
              onChange={(event) => edit(setReason, event.target.value)}
              placeholder="For example, stock received or a count correction"
            />
          </div>
          <dl className={styles.projection} aria-label="Stock projection">
            <div>
              <dt>Change</dt>
              <dd>{preview ? signedUnits(delta) : '—'}</dd>
            </div>
            <div>
              <dt>Projected available</dt>
              <dd>{preview ? stockNumber.format(next) : '—'}</dd>
            </div>
          </dl>
          <p className={styles.help}>
            The confirmed balance may differ if stock changes while you work. Reserved units are
            unaffected.
          </p>
          {error && (
            <div className={styles.formError} role="alert">
              <p>{error}</p>
              {conflictRecoverable && (
                <button
                  type="button"
                  className={styles.textButton}
                  disabled={refreshingRow}
                  onClick={refreshBalance}
                >
                  {refreshingRow ? 'Refreshing balance…' : 'Refresh latest balance'}
                </button>
              )}
            </div>
          )}
        </div>
        <footer className={styles.drawerFooter}>
          <button type="button" className={styles.button} disabled={submitting} onClick={close}>
            Cancel
          </button>
          <button type="submit" className={styles.primaryButton} disabled={submitting}>
            {submitting
              ? 'Confirming…'
              : adapter.isPreview
                ? 'Apply preview adjustment'
                : 'Confirm adjustment'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
