import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, Boxes, MoreHorizontal, Pencil } from 'lucide-react';
import { Link } from 'react-router';

import { useAdminPath } from '../../routes/adminPaths.js';

import styles from './ProductsPage.module.css';

/**
 * Accessible, viewport-aware overflow menu for product card and table row actions.
 */
export default function ProductActionMenu({ product, onArchive }) {
  const adminPath = useAdminPath();
  const menuId = useId();
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined;

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const menuWidth = menuRef.current?.offsetWidth || 192;
      const menuHeight = menuRef.current?.offsetHeight || 136;
      const padding = 12;

      let left = rect.right - menuWidth;
      if (left < padding) left = padding;
      if (left + menuWidth > window.innerWidth - padding) {
        left = Math.max(padding, window.innerWidth - menuWidth - padding);
      }

      let top = rect.bottom + 6;
      if (top + menuHeight > window.innerHeight - padding && rect.top - menuHeight - 6 >= padding) {
        top = rect.top - menuHeight - 6;
      }

      setCoords({ top, left });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const focusTimer = window.setTimeout(() => {
      const firstItem = menuRef.current?.querySelector('[role="menuitem"]');
      firstItem?.focus();
    }, 0);

    const onPointerDown = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target) &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (!menuRef.current) return;
      const items = Array.from(menuRef.current.querySelectorAll('[role="menuitem"]'));
      if (!items.length) return;
      const currentIdx = items.indexOf(document.activeElement);

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const next = items[(currentIdx + 1) % items.length];
        next?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        const prev = items[(currentIdx - 1 + items.length) % items.length];
        prev?.focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        items[items.length - 1]?.focus();
      } else if (event.key === 'Tab') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const canArchive = product.status !== 'archived';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.menuTrigger}
        aria-label={`Actions for ${product.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
      >
        <MoreHorizontal size={16} strokeWidth={1.65} aria-hidden="true" />
      </button>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={`Actions for ${product.name}`}
              className={styles.menuPortal}
              style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
            >
              <Link
                to={adminPath(`/products/${product.publicId}`)}
                role="menuitem"
                className={styles.menuItem}
                onClick={() => setOpen(false)}
              >
                <Pencil size={14} strokeWidth={1.6} aria-hidden="true" />
                <span>Edit product</span>
              </Link>
              <Link
                to={adminPath(`/products/${product.publicId}/variants`)}
                role="menuitem"
                className={styles.menuItem}
                onClick={() => setOpen(false)}
              >
                <Boxes size={14} strokeWidth={1.6} aria-hidden="true" />
                <span>Manage variants</span>
              </Link>
              {canArchive ? (
                <button
                  type="button"
                  role="menuitem"
                  className={`${styles.menuItem} ${styles.menuItemDanger}`}
                  onClick={() => {
                    setOpen(false);
                    onArchive(product);
                  }}
                >
                  <Archive size={14} strokeWidth={1.6} aria-hidden="true" />
                  <span>Archive product</span>
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
