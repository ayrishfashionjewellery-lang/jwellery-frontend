import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { AuthProvider } from '../context/AuthContext.jsx';
import { DataAdapterProvider } from '../context/DataAdapterContext.jsx';
import { AdminBasePathContext } from '../routes/adminPaths.js';
import { routes as defaultRoutes } from '../routes/routes.jsx';
import { createAdm03ApiAdapter } from '../services/adapters/adm03ApiAdapter.js';
import { createAdm03PreviewAdapter } from '../services/adapters/adm03PreviewAdapter.js';
import { createMockCatalogueAdapter } from '../services/adapters/catalogueAdapter.js';

export const DEFAULT_TEST_ADMIN = {
  id: 'admin-test-1',
  fullName: 'Test Operator',
  email: 'operator@ayra.test',
  mobile: null,
  emailVerified: true,
};

export function renderRoute(path = '/', options = {}) {
  const initialSession = 'initialSession' in options ? options.initialSession : DEFAULT_TEST_ADMIN;
  const {
    authAdapter = undefined,
    catalogueAdapter = undefined,
    ordersAdapter = undefined,
    businessAdapter = undefined,
    basePath = '',
    routes = defaultRoutes,
  } = options;
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const effectiveCatalogueAdapter = catalogueAdapter ?? createMockCatalogueAdapter();
  const effectiveBusinessAdapter =
    businessAdapter ??
    (effectiveCatalogueAdapter?.isPreview === false
      ? createAdm03ApiAdapter()
      : createAdm03PreviewAdapter());

  return {
    router,
    catalogueAdapter: effectiveCatalogueAdapter,
    businessAdapter: effectiveBusinessAdapter,
    ...render(
      <AuthProvider initialSession={initialSession} adapter={authAdapter}>
        <DataAdapterProvider
          adapter={effectiveCatalogueAdapter}
          ordersAdapter={ordersAdapter}
          businessAdapter={effectiveBusinessAdapter}
        >
          <AdminBasePathContext.Provider value={basePath}>
            <RouterProvider router={router} />
          </AdminBasePathContext.Provider>
        </DataAdapterProvider>
      </AuthProvider>,
    ),
  };
}
