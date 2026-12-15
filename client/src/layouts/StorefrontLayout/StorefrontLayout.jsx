import { Outlet, ScrollRestoration } from 'react-router';

import StickyViewBag from '../../components/bag/StickyViewBag.jsx';
import { SiteFooter } from '../../components/layout';
import { SiteHeader } from '../../components/navigation';
import { useStickyHeader } from '../../hooks/useStickyHeader.js';
import { AuthProvider } from '../../state/AuthContext.jsx';
import { BagProvider } from '../../state/BagContext.jsx';
import { BagDrawerProvider } from '../../state/BagDrawerProvider.jsx';
import { WishlistProvider } from '../../state/WishlistContext.jsx';

import styles from './StorefrontLayout.module.css';

/**
 * Customer-facing shell: skip link, sticky site header, routed page content, and editorial footer.
 * Shared storefront state (customer session, wishlist, bag) wraps everything so the header stays
 * in sync. Authentication restores in the background: guest pages never wait for it.
 * ScrollRestoration: in-app navigation lands at the top, back/forward restores the previous
 * position (e.g. a filtered listing after a product page); filter/sort and variant URL updates opt
 * out with `preventScrollReset`.
 */
export default function StorefrontLayout() {
  const { sentinelRef, compact } = useStickyHeader();
  return (
    <AuthProvider>
      <WishlistProvider>
        <BagProvider>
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
          <ScrollRestoration />
        </BagProvider>
      </WishlistProvider>
    </AuthProvider>
  );
}
