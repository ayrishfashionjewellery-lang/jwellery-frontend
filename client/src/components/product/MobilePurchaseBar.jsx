import { useEffect, useState } from 'react';

import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import Button from '../ui/Button.jsx';

import styles from './product.module.css';
import { ADD_LABELS } from './productCopy.js';
import ProductPrice from './ProductPrice.jsx';

const DESKTOP_QUERY = '(min-width: 1024px)';

/**
 * Mobile/tablet sticky purchase bar (below 1024px only; desktop keeps a sticky info column).
 * Shown only once the main purchase controls have scrolled above the viewport, and hidden again
 * when the footer comes into view, so it never covers the footer. Modals and drawers render above
 * it (higher z-index, page made inert). While visible it reserves scroll padding so keyboard focus
 * is never scrolled underneath it. Hidden state is `inert` and out of the accessibility tree.
 */
export default function MobilePurchaseBar({ targetRef, price, purchaseState, onAdd }) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [pastControls, setPastControls] = useState(false);
  const [footerVisible, setFooterVisible] = useState(false);
  const visible = !isDesktop && pastControls && !footerVisible;

  useEffect(() => {
    const target = targetRef.current;
    if (isDesktop || !target || typeof IntersectionObserver === 'undefined') return undefined;
    // The root extends far below the viewport, so the controls only stop "intersecting" once
    // they are entirely above it: a fast scroll or jump past them still changes the state.
    const controlsObserver = new IntersectionObserver(
      ([entry]) => setPastControls(!entry.isIntersecting),
      { rootMargin: '0px 0px 100000px 0px' },
    );
    controlsObserver.observe(target);
    const footer = document.querySelector('footer');
    const footerObserver = footer
      ? new IntersectionObserver(([entry]) => setFooterVisible(entry.isIntersecting))
      : null;
    if (footer) footerObserver.observe(footer);
    return () => {
      controlsObserver.disconnect();
      footerObserver?.disconnect();
    };
  }, [isDesktop, targetRef]);

  useEffect(() => {
    const root = document.documentElement;
    if (!visible) {
      root.style.removeProperty('--mobile-purchase-clearance');
      return undefined;
    }
    const previous = root.style.scrollPaddingBottom;
    root.style.setProperty(
      '--mobile-purchase-clearance',
      'calc(4.5rem + env(safe-area-inset-bottom))',
    );
    root.style.scrollPaddingBottom =
      'calc(5.5rem + var(--view-bag-clearance, 0px) + env(safe-area-inset-bottom))';
    return () => {
      root.style.removeProperty('--mobile-purchase-clearance');
      const viewBag = root.style.getPropertyValue('--view-bag-clearance').trim();
      root.style.scrollPaddingBottom = viewBag
        ? 'calc(var(--view-bag-clearance) + env(safe-area-inset-bottom))'
        : previous;
    };
  }, [visible]);

  if (isDesktop) return null;

  const blocked =
    purchaseState.status === 'unavailable' || purchaseState.status === 'product-unavailable';

  return (
    <div
      className={styles.mobileBar}
      data-visible={visible}
      inert={!visible}
      aria-hidden={!visible}
      data-testid="mobile-purchase-bar"
    >
      <ProductPrice price={price} size="sm" showNote={false} announce={false} />
      <Button size="md" disabled={blocked} onClick={onAdd} className={styles.mobileBarButton}>
        {ADD_LABELS[purchaseState.status]}
      </Button>
    </div>
  );
}
