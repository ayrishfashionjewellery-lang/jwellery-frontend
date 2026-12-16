import InlineLoader from '../components/feedback/InlineLoader';
import RouteErrorPage from '../components/feedback/RouteErrorPage';
import CheckoutLayout from '../layouts/CheckoutLayout';
import CustomerSessionLayout from '../layouts/CustomerSessionLayout';
import RootLayout from '../layouts/RootLayout';
import StorefrontLayout from '../layouts/StorefrontLayout';
import HomePage from '../pages/HomePage';
import ProductListingPage from '../pages/ProductListingPage';
import NotFoundPage from '../pages/NotFoundPage';
import ProductDetailSkeleton from '../pages/ProductDetailPage/ProductDetailSkeleton.jsx';

/**
 * Internal design-system reference. Included in development, and in a build only when
 * VITE_ENABLE_DESIGN_SYSTEM=true (e.g. a protected review deployment). Both conditions are
 * static at build time, so production builds drop the route AND its lazy chunk entirely.
 */
export const DESIGN_SYSTEM_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DESIGN_SYSTEM === 'true';

const designSystemRoutes = DESIGN_SYSTEM_ENABLED
  ? [
      {
        path: 'design-system',
        // Shown while the lazy chunk loads on a direct first visit.
        hydrateFallbackElement: <InlineLoader label="Loading design system" showLabel />,
        lazy: async () => ({ Component: (await import('../pages/DesignSystemPage')).default }),
      },
      {
        path: 'dev/order-detail-preview',
        hydrateFallbackElement: <InlineLoader label="Loading preview" showLabel />,
        lazy: async () => ({
          Component: (await import('../pages/account/OrderDetailPreviewPage.jsx')).default,
        }),
      },
    ]
  : [];

function listingRoute(path, routeType) {
  return {
    path,
    element: <ProductListingPage routeType={routeType} />,
  };
}

/**
 * Phase 09 product discovery routes sharing `ProductListingPage`.
 */
export const CATALOGUE_DISCOVERY_ROUTES = [
  listingRoute('shop', 'category'),
  listingRoute('shop/:category', 'category'),
  listingRoute('shop/:category/:subcategory', 'category'),
  listingRoute('new-arrivals', 'new-arrivals'),
  listingRoute('bestsellers', 'bestsellers'),
  listingRoute('collections', 'collection'),
  listingRoute('collections/:slug', 'collection'),
  listingRoute('occasions/:slug', 'occasion'),
  listingRoute('gifting', 'gifting'),
  listingRoute('gifting/:slug', 'gifting'),
  listingRoute('search', 'search'),
];

/**
 * Phase 10 product detail page: one shared page per catalogue slug, split into its own chunk so
 * the homepage and listings do not download it. The sized skeleton covers a direct first visit;
 * in-app navigation keeps the current page until the chunk arrives. Deeper paths under
 * /products fall through to the not-found page.
 */
export const PRODUCT_DETAIL_ROUTE = {
  path: 'products/:slug',
  hydrateFallbackElement: <ProductDetailSkeleton />,
  lazy: async () => ({ Component: (await import('../pages/ProductDetailPage')).default }),
};

/** Fallback while a lazy commerce/content page loads on a direct first visit. */
/**
 * Reserves a viewport of height while a lazy page loads on a direct visit, so the footer never
 * jumps when the page replaces the fallback (CLS).
 */
const pageFallback = (
  <div
    style={{
      minBlockSize: '100svh',
      display: 'grid',
      justifyItems: 'center',
      alignContent: 'start',
      paddingBlock: 'var(--space-16)',
    }}
  >
    <InlineLoader label="Loading page" />
  </div>
);

function lazyPage(path, load) {
  return {
    path,
    hydrateFallbackElement: pageFallback,
    lazy: async () => ({ Component: (await load()).default }),
  };
}

/**
 * Phase 11 commerce pages, each its own chunk (the homepage bundle does not carry them). The bag
 * drawer is a separate lazy chunk opened from the header. Checkout uses `CHECKOUT_ROUTE` so it
 * mounts the dedicated checkout shell instead of the storefront chrome.
 */
export const COMMERCE_ROUTES = [
  lazyPage('bag', () => import('../pages/BagPage')),
  lazyPage('wishlist', () => import('../pages/WishlistPage')),
];

export const CHECKOUT_ROUTE = lazyPage('checkout', () => import('../pages/CheckoutPage'));
export const ORDER_CONFIRMED_ROUTE = lazyPage(
  'order-confirmed/:orderId',
  () => import('../pages/OrderConfirmedPage'),
);

/**
 * Account area and auth screens: one lazy chunk (`pages/account`). Phase 12 UI, connected to the
 * Phase 15 API in Phase 19A (`/account/verify-email` added for the email verification link).
 */
function accountPage(path, exportName, extra = {}) {
  return {
    path,
    hydrateFallbackElement: pageFallback,
    lazy: async () => ({ Component: (await import('../pages/account'))[exportName] }),
    ...extra,
  };
}

export const ACCOUNT_ROUTES = [
  accountPage('account', 'AccountLayout', {
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import('../pages/account')).AccountOverview }),
      },
      {
        path: 'profile',
        lazy: async () => ({ Component: (await import('../pages/account')).ProfileSection }),
      },
      {
        path: 'addresses',
        lazy: async () => ({ Component: (await import('../pages/account')).AddressesSection }),
      },
      {
        path: 'orders',
        lazy: async () => ({ Component: (await import('../pages/account')).OrdersSection }),
      },
      {
        path: 'orders/:orderId',
        lazy: async () => ({ Component: (await import('../pages/account')).OrderDetailSection }),
      },
    ],
  }),
  accountPage('account/sign-in', 'SignInPage'),
  accountPage('account/register', 'RegisterPage'),
  accountPage('account/forgot-password', 'ForgotPasswordPage'),
  accountPage('account/reset-password', 'ResetPasswordPage'),
  accountPage('account/verify-email', 'VerifyEmailPage'),
];

/**
 * Phase 13 supporting pages: canonical client-care, brand and policy routes, one lazy chunk
 * (`pages/content`, content from `config/supportingPages.js`).
 */
export const SUPPORTING_PATHS = [
  'story',
  'lookbook',
  'assistance',
  'faq',
  'shipping-info',
  'returns',
  'payment-info',
  'care',
  'size-guide',
  'privacy',
  'terms',
  'cookies',
  'accessibility',
];

export const SUPPORTING_ROUTES = SUPPORTING_PATHS.map((path) =>
  lazyPage(path, () => import('../pages/content')),
);

export const routes = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      {
        // Shared customer session for the storefront and the focused checkout shell.
        element: <CustomerSessionLayout />,
        children: [
          {
            // Customer storefront: header + persistent wishlist + routed page + editorial footer.
            element: <StorefrontLayout />,
            children: [
              { index: true, element: <HomePage /> },
              ...CATALOGUE_DISCOVERY_ROUTES,
              PRODUCT_DETAIL_ROUTE,
              ...COMMERCE_ROUTES,
              ...ACCOUNT_ROUTES,
              ...SUPPORTING_ROUTES,
              { path: '*', element: <NotFoundPage /> },
            ],
          },
          {
            // Focused purchasing shell: no search, catalogue navigation, account or bag chrome.
            element: <CheckoutLayout />,
            children: [CHECKOUT_ROUTE, ORDER_CONFIRMED_ROUTE],
          },
        ],
      },
      {
        // Internal tools keep the bare shell (no storefront chrome).
        element: <RootLayout />,
        children: designSystemRoutes,
      },
      {
        // Lazy-loaded administration console on the same origin without storefront chrome or CSS.
        path: 'admin/*',
        hydrateFallbackElement: pageFallback,
        lazy: async () => ({ Component: (await import('@jewellery/admin/unified')).default }),
      },
    ],
  },
];
