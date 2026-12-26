import { ArrowLeft, Lock } from 'lucide-react';
import { Link, Outlet } from 'react-router';

import { BrandWordmark } from '../../components/navigation';
import Icon from '../../components/ui/Icon.jsx';
import { brand } from '../../config/brand.js';

import styles from './CheckoutLayout.module.css';

/**
 * Dedicated checkout chrome. Session and bag come from `CustomerSessionLayout`.
 * Storefront search, catalogue navigation, account, wishlist, bag drawer and the
 * editorial footer never mount here.
 */
export default function CheckoutLayout() {
  return (
    <div className={styles.shell} data-testid="checkout-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className={styles.header} data-testid="checkout-header">
        <Link to="/bag" className={styles.back} data-testid="checkout-back-to-bag">
          <Icon icon={ArrowLeft} size={18} />
          <span className={styles.backLabel}>Back to Bag</span>
        </Link>
        <div className={styles.brand}>
          <BrandWordmark variant="checkout" asLink={false} />
        </div>
        <p className={styles.secure} data-testid="checkout-secure-label">
          <Icon icon={Lock} size={14} />
          <span className={styles.secureLabel}>Checkout</span>
        </p>
      </header>
      <main id="main-content" tabIndex={-1} className={styles.main}>
        <Outlet />
      </main>
      <footer className={styles.footer} data-testid="checkout-footer">
        <p>© 2026 {brand.name}</p>
      </footer>
    </div>
  );
}
