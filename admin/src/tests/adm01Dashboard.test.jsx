import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createCatalogueAdapter } from '../services/adapters/catalogueAdapter.js';

import { renderRoute } from './renderWithRouter.jsx';

describe('ADM-01 Admin Layout & Dashboard redesign', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('supports collapsible sidebar, Advanced section toggle, global search, and profile menu without phase jargon', async () => {
    const user = userEvent.setup();
    renderRoute('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(
      screen.queryByText(/Phase 14|Phase 16|Phase 17|API Adapter Mode/i),
    ).not.toBeInTheDocument();

    // Sidebar collapse toggle
    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    await user.click(collapseBtn);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    // Advanced section collapsed by default on Dashboard, opens on click
    expect(screen.queryByRole('link', { name: 'System Health' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    expect(screen.getByRole('link', { name: 'Order Reconciliation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'System Health' })).toBeInTheDocument();

    // Global quick search navigates directly to matched product
    const searchInput = screen.getByPlaceholderText(/Search products or order ID/i);
    await user.type(searchInput, 'Aurelia');
    const resultBtn = await screen.findByRole('button', { name: /Aurelia Solitaire Ring/i });
    expect(resultBtn).toBeInTheDocument();

    // Profile menu opens cleanly with identity header and Escape restores focus
    const profileBtn = screen.getByRole('button', { name: /Administrator profile menu/i });
    await user.click(profileBtn);
    expect(screen.getByText('operator@ayra.test')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'System Health' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(profileBtn);
  });

  it('persists collapsed sidebar preference, exposes tooltips, and highlights nested routes with structured breadcrumbs', async () => {
    const user = userEvent.setup();
    renderRoute('/products/new');

    const breadcrumb = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(breadcrumb).toHaveTextContent('Catalogue/Products/Create product');
    expect(screen.getByRole('link', { name: 'Products' })).toHaveAttribute('aria-current', 'page');

    // Collapse sidebar -> persists in localStorage and shows tooltip on focus
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(window.localStorage.getItem('ayra:admin:sidebar-collapsed')).toBe('true');

    const categoriesLink = screen.getByRole('link', { name: 'Categories' });
    categoriesLink.focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Categories');

    // Remounting preserves collapsed state; nested order detail highlights Orders
    cleanup();
    renderRoute('/orders/ord-123');
    expect(await screen.findByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent(
      'Operations/Orders/Order detail',
    );
  });

  it('never replaces unavailable metrics with misleading zeros while showing actual 0 counts', async () => {
    const catalogueAdapter = {
      mode: 'api',
      isPreview: false,
      getDashboardSummary: vi.fn().mockResolvedValue({
        isPreview: false,
        products: { total: 24, active: 24, draft: 0, archived: 0 },
        taxonomy: { categories: 4, collections: 4 },
        customers: { total: 0 },
        orders: { available: false, scope: 'sandbox', total: null, pending: null, recent: null },
        inventory: {
          lowStockVariants: 2,
          outOfStockVariants: 1,
          uninitializedVariants: 0,
          lowStockThreshold: 3,
        },
        attention: [],
        sales: { available: false, reason: 'COMMERCIAL_PURCHASING_DISABLED' },
      }),
    };

    renderRoute('/', { catalogueAdapter });

    expect(await screen.findByText('24')).toBeInTheDocument();
    expect(screen.getByText('24 active · 0 draft · 0 archived')).toBeInTheDocument();
    expect(screen.getAllByText('4')).toHaveLength(2);
    expect(screen.getByText('Primary groups')).toBeInTheDocument();
    expect(screen.getByText('Curated edits')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('Registered customer accounts')).toBeInTheDocument();
    expect(screen.getByText('2 low · 1 out · 0 unset (≤ 3)')).toBeInTheDocument();

    // Orders unavailable -> explicitly render Unavailable instead of 0
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText('Sales data unavailable')).toBeInTheDocument();
    expect(screen.getByText('Recent orders unavailable')).toBeInTheDocument();
  });

  it('calls single GET /admin/dashboard/summary endpoint and preserves saleEnabled + variantStatus on inventory rows', async () => {
    const stubClient = {
      get: vi.fn(async (url) => {
        if (url === '/admin/dashboard/summary') {
          return {
            data: {
              summary: {
                products: { total: 10, active: 8, draft: 2, archived: 0 },
                taxonomy: { categories: 3, collections: 2 },
                customers: { total: 4 },
                orders: {
                  available: true,
                  scope: 'sandbox',
                  total: 5,
                  pending: 1,
                  recent: [],
                },
                inventory: {
                  lowStockVariants: 2,
                  outOfStockVariants: 1,
                  uninitializedVariants: 0,
                  lowStockThreshold: 3,
                },
                attention: [
                  { publicId: 'p-1', name: 'Aurelia Ring', status: 'draft', reason: 'DRAFT' },
                ],
                sales: { available: false, reason: 'COMMERCIAL_PURCHASING_DISABLED' },
              },
            },
          };
        }
        if (url.startsWith('/admin/inventory')) {
          return {
            data: {
              items: [
                {
                  variantId: 'v-1',
                  productId: 'p-1',
                  sku: 'AYR-001',
                  initialized: true,
                  availableStock: 4,
                  reservedStock: 1,
                  saleEnabled: true,
                  variantStatus: 'active',
                },
                {
                  variantId: 'v-2',
                  productId: 'p-1',
                  sku: 'AYR-002',
                  initialized: true,
                  availableStock: 2,
                  reservedStock: 0,
                  saleEnabled: false,
                  variantStatus: 'draft',
                },
              ],
            },
            meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1, hasNextPage: false },
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
    };

    const adapter = createCatalogueAdapter({
      mode: 'api',
      isProduction: true,
      apiClient: stubClient,
    });
    const summary = await adapter.getDashboardSummary();

    expect(stubClient.get).toHaveBeenCalledTimes(1);
    expect(stubClient.get).toHaveBeenCalledWith('/admin/dashboard/summary', expect.any(Object));
    expect(summary.products.total).toBe(10);
    expect(summary.taxonomy).toEqual({ categories: 3, collections: 2 });
    expect(summary.customers.total).toBe(4);
    expect(summary.inventory.lowStockVariants).toBe(2);
    expect(summary.attention).toHaveLength(1);

    const inv = await adapter.listInventory({ page: 1, pageSize: 20 });
    expect(inv.items[0]).toMatchObject({ saleEnabled: true, variantStatus: 'active' });
    expect(inv.items[1]).toMatchObject({ saleEnabled: false, variantStatus: 'draft' });

    const brokenAdapter = createCatalogueAdapter({
      mode: 'api',
      isProduction: true,
      apiClient: { get: vi.fn().mockResolvedValue({ data: {} }) },
    });
    await expect(brokenAdapter.getDashboardSummary()).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });
});
