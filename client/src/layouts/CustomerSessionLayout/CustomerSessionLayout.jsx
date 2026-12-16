import { Outlet, ScrollRestoration } from 'react-router';

import { AuthProvider } from '../../state/AuthContext.jsx';
import { BagProvider } from '../../state/BagContext.jsx';

/**
 * Shared customer session for the storefront and the dedicated checkout shell.
 * Auth and bag stay mounted when the customer moves between them, so a sign-in
 * that returns to /checkout does not lose its session.
 */
export default function CustomerSessionLayout() {
  return (
    <AuthProvider>
      <BagProvider>
        <Outlet />
        <ScrollRestoration />
      </BagProvider>
    </AuthProvider>
  );
}
