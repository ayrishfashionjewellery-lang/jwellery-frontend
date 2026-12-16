import { ArrowRight, ShoppingBag } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { useReducedMotion } from '../motion/motionContext.js';
import Icon from '../ui/Icon.jsx';
import { formatPrice } from '../../utils/formatPrice.js';

import { useBagActions } from './useBagActions.js';
import styles from './stickyViewBag.module.css';

/**
 * Shopping surfaces that keep the bar. Account, checkout, the bag itself and the admin
 * console are excluded by falling through to false.
 */
export function showStickyViewBag(pathname) {
  if (pathname === '/' || pathname === '/wishlist' || pathname === '/search') return true;
  if (pathname === '/new-arrivals' || pathname === '/bestsellers') return true;
  return (
    pathname.startsWith('/products/') ||
    pathname === '/shop' ||
    pathname.startsWith('/shop/') ||
    pathname === '/collections' ||
    pathname.startsWith('/collections/') ||
    pathname.startsWith('/occasions/') ||
    pathname === '/gifting' ||
    pathname.startsWith('/gifting/')
  );
}

function pieces(count) {
  return `${count} ${count === 1 ? 'piece' : 'pieces'}`;
}

function usePresence(open, reduced) {
  const [mounted, setMounted] = useState(open);
  const [state, setState] = useState(open ? 'open' : 'closed');
  const seen = useRef(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      if (reduced || !seen.current) {
        setState('open');
        seen.current = true;
        return undefined;
      }
      setState('closed');
      const frame = requestAnimationFrame(() => setState('open'));
      return () => cancelAnimationFrame(frame);
    }
    seen.current = true;
    if (!mounted) return undefined;
    if (reduced) {
      setState('closed');
      setMounted(false);
      return undefined;
    }
    setState('closed');
    const timer = window.setTimeout(() => setMounted(false), 180);
    return () => window.clearTimeout(timer);
  }, [open, reduced, mounted]);

  return { mounted, state };
}

/**
 * Floating View Bag bar for the storefront. It reads the same resolved bag as the header
 * count and the Shopping Bag page, and it never appears for an empty bag or a failed add.
 */
export default function StickyViewBag() {
  const { pathname } = useLocation();
  const reduced = useReducedMotion();
  const { resolved, accountPending } = useBagActions();
  const count = resolved.itemCount;
  const onShoppingPage = showStickyViewBag(pathname);
  // Local bag count is the source of truth for visibility. Only the initial account cart
  // load (or a hard error with no data) keeps the bar hidden — never a pending mutation.
  const hasItems = count > 0 && !accountPending;
  const { mounted, state } = usePresence(hasItems, reduced);
  const previousCount = useRef(count);
  const [acknowledgement, setAcknowledgement] = useState(0);

  useEffect(() => {
    if (previousCount.current !== null && count > previousCount.current) {
      setAcknowledgement((value) => value + 1);
    }
    previousCount.current = count;
  }, [count]);

  useEffect(() => {
    const shell = document.querySelector('[data-storefront-shell]');
    const root = document.documentElement;
    if (!shell) return undefined;
    const shown = onShoppingPage && mounted;
    if (shown) {
      shell.dataset.viewBag = 'open';
      root.style.setProperty('--view-bag-clearance', '4.75rem');
      if (!root.style.getPropertyValue('--mobile-purchase-clearance')) {
        root.style.scrollPaddingBottom =
          'calc(var(--view-bag-clearance) + env(safe-area-inset-bottom))';
      }
    } else {
      delete shell.dataset.viewBag;
      root.style.removeProperty('--view-bag-clearance');
      if (!root.style.getPropertyValue('--mobile-purchase-clearance')) {
        root.style.scrollPaddingBottom = '';
      }
    }
    return () => {
      delete shell.dataset.viewBag;
      root.style.removeProperty('--view-bag-clearance');
    };
  }, [mounted, onShoppingPage]);

  if (!onShoppingPage || !mounted) return null;

  const priced =
    resolved.pendingCount === 0 && Number.isSafeInteger(resolved.subtotal)
      ? formatPrice(resolved.subtotal)
      : null;
  const summary = pieces(count);
  const label = priced ? `Go to Bag, ${summary}, ${priced}` : `Go to Bag, ${summary}`;

  return (
    <Link
      to="/bag"
      className={styles.bar}
      data-state={state}
      data-reduced={reduced ? 'true' : 'false'}
      data-testid="sticky-view-bag"
      aria-label={label}
    >
      <span
        key={acknowledgement}
        className={styles.icon}
        data-acknowledge={acknowledgement > 0 ? 'true' : 'false'}
      >
        <Icon icon={ShoppingBag} size={18} />
      </span>
      <span className={styles.details}>
        <span key={count} className={styles.count} data-testid="sticky-view-bag-count">
          {summary}
        </span>
        {priced && (
          <span key={priced} className={styles.subtotal} data-testid="sticky-view-bag-subtotal">
            {priced}
          </span>
        )}
      </span>
      <span className={styles.action}>
        Go to Bag
        <Icon icon={ArrowRight} size={16} className={styles.arrow} />
      </span>
    </Link>
  );
}
