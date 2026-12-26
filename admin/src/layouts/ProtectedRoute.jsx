import { BrandLogo } from '@jewellery/shared/brand';
import { Navigate, Outlet, useLocation } from 'react-router';

import { LoadingState } from '../components/ui/StateBlocks.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useAdminPath } from '../routes/adminPaths.js';

/**
 * Route guard enforcing fail-closed administrator authentication on workspace routes.
 * Renders Outlet only when the session resolves a server-verified `administrator` object.
 */
export default function ProtectedRoute() {
  const { status, administrator, errorReason } = useAuth();
  const location = useLocation();
  const adminPath = useAdminPath();

  if (status === 'checking') {
    return (
      <main style={{ padding: '4rem 1.5rem' }}>
        <BrandLogo variant="symbol" style={{ marginBlockEnd: '1.5rem', marginInline: 'auto' }} />
        <LoadingState label="Verifying administrator session…" />
      </main>
    );
  }

  if (status !== 'authenticated' || !administrator?.id) {
    return (
      <Navigate
        to={adminPath('/login')}
        replace
        state={{
          from: `${location.pathname}${location.search}`,
          reason: errorReason || 'unauthorized',
        }}
      />
    );
  }

  return <Outlet />;
}
