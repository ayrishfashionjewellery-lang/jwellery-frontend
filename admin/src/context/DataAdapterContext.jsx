import { useEffect, useMemo, useState } from 'react';

import { LoadingState } from '../components/ui/StateBlocks.jsx';
import { env } from '../config/env.js';
import { BusinessAdapterContext } from '../hooks/useBusinessAdapter.js';
import { DataAdapterContext } from '../hooks/useCatalogueAdapter.js';
import { OrderAdapterContext } from '../hooks/useOrdersAdapter.js';
import { apiClient } from '../services/apiClient.js';
import { createAdm03ApiAdapter } from '../services/adapters/adm03ApiAdapter.js';
import { createApiCatalogueAdapter } from '../services/adapters/apiCatalogueAdapter.js';
import { createOrdersAdapter } from '../services/adapters/ordersAdapter.js';

/**
 * Supplies catalogue, read-only transactional order, and business management adapters.
 *
 * Production builds statically lock to API adapters with zero fixture/sandbox fallbacks.
 */
export function DataAdapterProvider({
  children,
  adapter: customAdapter,
  ordersAdapter: customOrdersAdapter,
  businessAdapter: customBusinessAdapter,
}) {
  const needsDevMock = !customAdapter && import.meta.env.DEV && env.allowDevPreview;
  const needsDevBusiness =
    !customBusinessAdapter && import.meta.env.DEV && env.allowDevBusinessPreview;
  const [devMockAdapter, setDevMockAdapter] = useState(null);
  const [devBusinessAdapter, setDevBusinessAdapter] = useState(null);

  useEffect(() => {
    if (!import.meta.env.DEV || (!needsDevMock && !needsDevBusiness)) return undefined;
    let cancelled = false;
    if (needsDevMock) {
      import('../services/adapters/mockCatalogueAdapter.js').then(
        ({ createMockCatalogueAdapter }) => {
          if (!cancelled) setDevMockAdapter(createMockCatalogueAdapter());
        },
      );
    }
    if (needsDevBusiness) {
      import('../services/adapters/adm03PreviewAdapter.js').then(
        ({ createAdm03PreviewAdapter }) => {
          if (!cancelled) setDevBusinessAdapter(createAdm03PreviewAdapter());
        },
      );
    }
    return () => {
      cancelled = true;
    };
  }, [needsDevMock, needsDevBusiness]);

  const adapter = useMemo(() => {
    if (customAdapter) return customAdapter;
    if (needsDevMock) return devMockAdapter;
    return createApiCatalogueAdapter(apiClient);
  }, [customAdapter, needsDevMock, devMockAdapter]);

  const ordersAdapter = useMemo(() => {
    if (customOrdersAdapter) return customOrdersAdapter;
    return createOrdersAdapter({
      mode: adapter?.isPreview ? 'preview' : 'api',
      isProduction: import.meta.env.PROD,
      apiClient,
    });
  }, [customOrdersAdapter, adapter]);

  const businessAdapter = useMemo(() => {
    if (customBusinessAdapter) return customBusinessAdapter;
    if (needsDevBusiness) return devBusinessAdapter;
    return createAdm03ApiAdapter(env.allowDevBusinessIntegration ? apiClient : undefined);
  }, [customBusinessAdapter, needsDevBusiness, devBusinessAdapter]);

  if (!adapter || (needsDevBusiness && !businessAdapter)) {
    return <LoadingState label="Initializing workspace…" />;
  }

  return (
    <DataAdapterContext.Provider value={adapter}>
      <OrderAdapterContext.Provider value={ordersAdapter}>
        <BusinessAdapterContext.Provider value={businessAdapter}>
          {children}
        </BusinessAdapterContext.Provider>
      </OrderAdapterContext.Provider>
    </DataAdapterContext.Provider>
  );
}
