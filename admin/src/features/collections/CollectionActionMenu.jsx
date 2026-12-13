import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Archive, Copy, ExternalLink, Gem, MoreHorizontal, Pencil } from 'lucide-react';

import { getStorefrontCollectionPath } from './collectionAtelierUtils.js';
import styles from './CollectionsPage.module.css';

export default function CollectionActionMenu({
  collection,
  onEdit,
  onManageProducts,
  onCopyLink,
  onArchive,
  surfaceTrigger = false,
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined;
    const updatePosition = () => {
      const rect = triggerRef.current.getBoundingClientRect();
      const estimatedHeight = 220;
      const openUpward = rect.bottom + estimatedHeight > window.innerHeight - 12;
      setCoords({
        top: openUpward ? Math.max(12, rect.top - estimatedHeight) : rect.bottom + 6,
        right: Math.max(12, window.innerWidth - rect.right),
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleScroll = () => setOpen(false);

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  const runAction = (fn) => {
    setOpen(false);
    fn?.(collection);
  };

  const storefrontPath = getStorefrontCollectionPath(collection.slug);

  return (
    <div ref={wrapRef} className={styles.menuWrap}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.menuTrigger} ${surfaceTrigger ? styles.menuTriggerSurface : ''}`}
        aria-label={`Manage ${collection.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
      >
        <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          className={styles.menuPopup}
          style={
            coords
              ? { position: 'fixed', top: `${coords.top}px`, right: `${coords.right}px` }
              : undefined
          }
        >
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => runAction(onEdit)}
          >
            <Pencil size={14} strokeWidth={1.7} aria-hidden="true" />
            <span>{collection.status === 'archived' ? 'View collection' : 'Edit collection'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => runAction(onManageProducts)}
          >
            <Gem size={14} strokeWidth={1.7} aria-hidden="true" />
            <span>Manage products</span>
          </button>

          {collection.status === 'active' ? (
            <a
              role="menuitem"
              href={storefrontPath}
              target="_blank"
              rel="noreferrer"
              className={styles.menuItem}
              onClick={() => setOpen(false)}
            >
              <ExternalLink size={14} strokeWidth={1.7} aria-hidden="true" />
              <span>View on storefront</span>
            </a>
          ) : null}

          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => runAction(onCopyLink)}
          >
            <Copy size={14} strokeWidth={1.7} aria-hidden="true" />
            <span>Copy collection link</span>
          </button>

          {collection.status !== 'archived' ? (
            <>
              <div className={styles.menuDivider} role="separator" />
              <button
                type="button"
                role="menuitem"
                className={`${styles.menuItem} ${styles.menuItemDanger}`}
                onClick={() => runAction(onArchive)}
              >
                <Archive size={14} strokeWidth={1.7} aria-hidden="true" />
                <span>Archive collection</span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
