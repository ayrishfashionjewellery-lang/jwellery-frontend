import { Suspense, lazy } from 'react';

import RouteErrorPage from '../components/feedback/RouteErrorPage';
import { LoadingState } from '../components/ui/StateBlocks.jsx';
import AdminLayout from '../layouts/AdminLayout';
import ProtectedRoute from '../layouts/ProtectedRoute.jsx';

const LoginPage = lazy(() => import('../features/auth/LoginPage.jsx'));
const OverviewPage = lazy(() => import('../features/dashboard/OverviewPage.jsx'));
const ProductsPage = lazy(() => import('../features/products/ProductsPage.jsx'));
const ProductEditorPage = lazy(() => import('../features/products/ProductEditorPage.jsx'));
const VariantsPage = lazy(() => import('../features/products/VariantsPage.jsx'));
const CategoriesPage = lazy(() => import('../features/categories/CategoriesPage.jsx'));
const CollectionsPage = lazy(() => import('../features/collections/CollectionsPage.jsx'));
const InventoryPage = lazy(() => import('../features/inventory/InventoryPage.jsx'));
const MediaLibraryPage = lazy(() => import('../features/media/MediaLibraryPage.jsx'));
const OrdersPage = lazy(() => import('../features/orders/OrdersPage.jsx'));
const ReconciliationPage = lazy(() => import('../features/orders/ReconciliationPage.jsx'));
const OrderDetailPage = lazy(() => import('../features/orders/OrderDetailPage.jsx'));
const CustomersPage = lazy(() => import('../features/customers/CustomersPage.jsx'));
const CustomerDetailPage = lazy(() => import('../features/customers/CustomerDetailPage.jsx'));
const DiscountsPage = lazy(() => import('../features/discounts/DiscountsPage.jsx'));
const DiscountEditorPage = lazy(() => import('../features/discounts/DiscountEditorPage.jsx'));
const AccessPage = lazy(() => import('../features/access/AccessPage.jsx'));
const SettingsPage = lazy(() => import('../features/provisional/SettingsPage.jsx'));
const SystemHealthPage = lazy(() => import('../features/system/SystemHealthPage.jsx'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));

function withSuspense(node) {
  return <Suspense fallback={<LoadingState label="Loading view…" />}>{node}</Suspense>;
}

/**
 * Admin route factory supporting both standalone root mounting (`relative: false`) and unified
 * `/admin/*` sub-router mounting (`relative: true`).
 * Protected workspace routes fail closed via `<ProtectedRoute />`.
 */
export function createAdminRoutes({ relative = false } = {}) {
  return [
    {
      path: relative ? 'login' : '/login',
      element: withSuspense(<LoginPage />),
      errorElement: <RouteErrorPage />,
    },
    {
      element: <ProtectedRoute />,
      errorElement: <RouteErrorPage />,
      children: [
        {
          element: <AdminLayout />,
          children: [
            { index: true, element: withSuspense(<OverviewPage />) },
            // Canonical Phase 20+ unified routes
            { path: 'products', element: withSuspense(<ProductsPage />) },
            { path: 'products/new', element: withSuspense(<ProductEditorPage />) },
            { path: 'products/:id', element: withSuspense(<ProductEditorPage />) },
            { path: 'products/:productId/variants', element: withSuspense(<VariantsPage />) },
            { path: 'categories', element: withSuspense(<CategoriesPage />) },
            { path: 'collections', element: withSuspense(<CollectionsPage />) },
            { path: 'collections/:slug', element: withSuspense(<CollectionsPage />) },
            { path: 'inventory', element: withSuspense(<InventoryPage />) },
            { path: 'media', element: withSuspense(<MediaLibraryPage />) },
            { path: 'orders', element: withSuspense(<OrdersPage />) },
            { path: 'reconciliation', element: withSuspense(<ReconciliationPage />) },
            { path: 'orders/reconciliation', element: withSuspense(<ReconciliationPage />) },
            { path: 'orders/:id', element: withSuspense(<OrderDetailPage />) },
            { path: 'customers', element: withSuspense(<CustomersPage />) },
            { path: 'customers/:customerId', element: withSuspense(<CustomerDetailPage />) },
            { path: 'customers/:id', element: withSuspense(<CustomerDetailPage />) },
            { path: 'discounts', element: withSuspense(<DiscountsPage />) },
            { path: 'discounts/new', element: withSuspense(<DiscountEditorPage />) },
            { path: 'discounts/:discountId', element: withSuspense(<DiscountEditorPage />) },
            { path: 'access', element: withSuspense(<AccessPage />) },
            { path: 'settings', element: withSuspense(<SettingsPage />) },
            { path: 'system', element: withSuspense(<SystemHealthPage />) },
            // Legacy Phase 18A/18B deep-link aliases preserved cleanly
            { path: 'catalog/products', element: withSuspense(<ProductsPage />) },
            { path: 'catalog/products/new', element: withSuspense(<ProductEditorPage />) },
            { path: 'catalog/products/:id', element: withSuspense(<ProductEditorPage />) },
            {
              path: 'catalog/products/:productId/variants',
              element: withSuspense(<VariantsPage />),
            },
            { path: 'catalog/categories', element: withSuspense(<CategoriesPage />) },
            { path: 'catalog/collections', element: withSuspense(<CollectionsPage />) },
            { path: 'catalog/collections/:slug', element: withSuspense(<CollectionsPage />) },
            { path: 'catalog/inventory', element: withSuspense(<InventoryPage />) },
            { path: '*', element: withSuspense(<NotFoundPage />) },
          ],
        },
      ],
    },
  ];
}

export const routes = createAdminRoutes({ relative: false });
