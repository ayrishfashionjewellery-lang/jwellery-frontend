import { Outlet } from 'react-router';

import StickyViewBag from '../../components/bag/StickyViewBag.jsx';
import { SiteFooter } from '../../components/layout';
import { SiteHeader } from '../../components/navigation';
import { useStickyHeader } from '../../hooks/useStickyHeader.js';
import { BagDrawerProvider } from '../../state/BagDrawerProvider.jsx';
import { WishlistProvider } from '../../state/WishlistContext.jsx';

import styles from './StorefrontLayout.module.css';

/**
 * Customer-facing chrome: skip link, sticky site header, routed page content, and editorial
 * footer. Session and bag state come from `CustomerSessionLayout`. Checkout is not a child of
 * this layout; it mounts `CheckoutLayout` instead.
 * Filter/sort and variant URL updates opt out of scroll restoration with `preventScrollReset`.
 */
export default function StorefrontLayout() {
  const { sentinelRef, compact } = useStickyHeader();
  return (
    <WishlistProvider>
      <BagDrawerProvider>
        <div className={styles.shell} data-storefront-shell data-header-compact={compact}>
          <a className="skip-link" href="#main-content">
            Skip to content
          </a>
          <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />
          <SiteHeader compact={compact} />
          <main id="main-content" tabIndex={-1} className={styles.main}>
            <Outlet />
          </main>
          <SiteFooter />
          <StickyViewBag />
        </div>
      </BagDrawerProvider>
    </WishlistProvider>
  );
}
