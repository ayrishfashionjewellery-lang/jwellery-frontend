import { useEffect, useId, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';

import styles from './ProductsPage.module.css';

export default function ProductFiltersPopover({
  categoryId,
  subcategories,
  subcategoryId,
  onSubcategoryChange,
  collections,
  collectionId,
  onCollectionChange,
  onResetSecondary,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverId = useId();
  const subId = useId();
  const colId = useId();

  const activeCount = (subcategoryId ? 1 : 0) + (collectionId ? 1 : 0);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={styles.filterPopoverWrap}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.filterTriggerBtn} ${activeCount > 0 || open ? styles.filterTriggerActive : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((prev) => !prev)}
      >
        <SlidersHorizontal size={14} strokeWidth={1.65} aria-hidden="true" />
        <span>Filters</span>
        {activeCount > 0 ? <span className={styles.filterCountPill}>{activeCount}</span> : null}
      </button>

      {open ? (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Additional catalogue filters"
          className={styles.filterPopover}
        >
          <div className={styles.popoverHead}>
            <span className={styles.popoverTitle}>Refine catalogue</span>
            {activeCount > 0 ? (
              <button
                type="button"
                className={styles.popoverResetBtn}
                onClick={onResetSecondary}
              >
                Reset
              </button>
            ) : null}
          </div>

          <div className={styles.popoverField}>
            <label htmlFor={subId} className={styles.popoverLabel}>
              Subcategory
            </label>
            <select
              id={subId}
              className={styles.controlSelect}
              aria-label="Filter by subcategory"
              value={subcategoryId}
              disabled={!subcategories.length}
              onChange={(e) => onSubcategoryChange(e.target.value)}
            >
              <option value="">All subcategories</option>
              {subcategories.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
            {!categoryId ? (
              <span className={styles.popoverHint}>
                Select a category first to filter by subcategory.
              </span>
            ) : !subcategories.length ? (
              <span className={styles.popoverHint}>
                No subcategories found for this category.
              </span>
            ) : null}
          </div>

          <div className={styles.popoverField}>
            <label htmlFor={colId} className={styles.popoverLabel}>
              Collection
            </label>
            <select
              id={colId}
              className={styles.controlSelect}
              aria-label="Filter by collection"
              value={collectionId}
              onChange={(e) => onCollectionChange(e.target.value)}
            >
              <option value="">All collections</option>
              {collections.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.popoverFoot}>
            <button
              type="button"
              className={styles.popoverDoneBtn}
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              Done
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
