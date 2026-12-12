import { Heart, LayoutGrid, LogOut, MapPin, ShoppingBag, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router';

import FormMessage from '../../components/account/FormMessage.jsx';
import CatalogueBreadcrumbs from '../../components/catalogue/CatalogueBreadcrumbs/CatalogueBreadcrumbs.jsx';
import InlineLoader from '../../components/feedback/InlineLoader';
import { Container } from '../../components/layout';
import Button from '../../components/ui/Button.jsx';
import Icon from '../../components/ui/Icon.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { signInPath } from '../../services/account';
import { describeHttpError } from '../../services/http';
import { AUTH_STATUS, useAuth } from '../../state/authStore.js';

import { AccountWelcome } from './AccountOverview.jsx';
import styles from './account.module.css';

const ACCOUNT_SECTIONS = [
  { to: '/account', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/account/profile', label: 'Profile', icon: UserRound },
  { to: '/account/addresses', label: 'Addresses', icon: MapPin },
  { to: '/account/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/wishlist', label: 'Wishlist', icon: Heart },
];

function AccountFrame({ children, testId = 'account-page', overview = false }) {
  return (
    <div className={overview ? styles.overviewPage : styles.page} data-testid={testId}>
      <meta name="robots" content="noindex" />
      <Container size={overview ? 'default' : 'wide'}>
        <CatalogueBreadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Account' }]} />
        {children}
      </Container>
    </div>
  );
}

/**
 * Account area (Phase 19A): only for a restored customer session.
 * - `unknown`: a sized loading state (no protected content flashes before restoration).
 * - `unavailable`: the session could not be checked; offers a retry (guest pages are unaffected).
 * - `signed-out`: redirects to Sign In with a validated `returnTo` (and `reason=expired` when the
 *   session ended while in use).
 * - `signed-in`: section navigation, Sign Out and the section outlet, remounted per customer so no
 *   form state carries over between accounts on one browser.
 */
export default function AccountLayout() {
  const auth = useAuth();
  const location = useLocation();
  const overview = Boolean(useMatch({ path: '/account', end: true }));
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(null);

  if (auth.status === AUTH_STATUS.UNKNOWN) {
    return (
      <AccountFrame testId="account-restoring">
        <PageMeta title={'Your Account'} robots={ROBOTS_PRIVATE} />
        <div className={styles.restoring}>
          <InlineLoader label="Checking your sign-in" showLabel />
        </div>
      </AccountFrame>
    );
  }

  if (auth.status === AUTH_STATUS.UNAVAILABLE) {
    const { message } = describeHttpError(auth.error);
    return (
      <AccountFrame testId="account-unavailable">
        <PageMeta title={'Your Account'} robots={ROBOTS_PRIVATE} />
        <div className={styles.restoring}>
          <FormMessage tone="error" title="We could not check your sign-in">
            <p>{message}</p>
            <p>You can keep browsing, and your bag, wishlist and checkout still work.</p>
          </FormMessage>
          <div className={styles.previewActions}>
            <Button size="sm" onClick={() => auth.refresh()}>
              Try Again
            </Button>
          </div>
        </div>
      </AccountFrame>
    );
  }

  if (auth.status === AUTH_STATUS.SIGNED_OUT) {
    if (signingOut) return null;
    return (
      <Navigate to={signInPath(location, auth.expired ? { reason: 'expired' } : {})} replace />
    );
  }

  const onSignOut = async () => {
    if (signingOut) return;
    setSignOutError(null);
    setSigningOut(true);
    try {
      await auth.signOut();
      navigate('/account/sign-in?reason=signed-out', { replace: true });
    } catch (error) {
      setSignOutError(describeHttpError(error).message);
      setSigningOut(false);
    }
  };

  return (
    <AccountFrame overview={overview}>
      {overview && <AccountWelcome fullName={auth.customer.fullName} />}
      <div className={`${styles.layout} ${styles.accountBody}`}>
        <nav aria-label="Account" className={styles.nav}>
          <ul>
            {ACCOUNT_SECTIONS.map(({ to, end, icon, label }) => (
              <li key={to}>
                <NavLink to={to} end={end} className={styles.navLink}>
                  <Icon icon={icon} size={16} />
                  {label}
                </NavLink>
              </li>
            ))}
            <li className={styles.signOut}>
              <Button
                variant="ghost"
                size="sm"
                className={styles.signOutButton}
                iconStart={LogOut}
                onClick={onSignOut}
                loading={signingOut}
                loadingLabel="Signing out"
                data-testid="sign-out"
              >
                Sign Out
              </Button>
            </li>
          </ul>
        </nav>
        <div className={styles.content}>
          {signOutError && (
            <FormMessage tone="error" title="You are still signed in" testId="sign-out-error">
              <p>We could not sign you out. {signOutError}</p>
            </FormMessage>
          )}
          <Outlet key={auth.customer.id} />
        </div>
      </div>
    </AccountFrame>
  );
}
