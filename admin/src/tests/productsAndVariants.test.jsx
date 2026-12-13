import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiCatalogueAdapter } from '../services/adapters/apiCatalogueAdapter.js';
import { renderRoute } from './renderWithRouter.jsx';

describe('product listing, editor, and variant workspaces', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('supports Product Studio heading, KPI strip, status tabs, search, taxonomy cascade filters, clear filters, and pagination', async () => {
    const user = userEvent.setup();
    renderRoute('/catalog/products');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Product studio' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Phase 14|fixture arrays|DATABASE_ARCHITECTURE/i),
    ).not.toBeInTheDocument();

    expect(await screen.findByText('Aurelia Solitaire Ring')).toBeInTheDocument();

    // Pagination Next
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Aria Pavé Crest Bangle')).toBeInTheDocument();

    // Status tab filter resets to page 1 and filters drafts
    await user.click(screen.getByRole('tab', { name: /Drafts/i }));
    expect(screen.queryByText('Aurelia Solitaire Ring')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /All products/i }));
    expect(await screen.findByText('Aurelia Solitaire Ring')).toBeInTheDocument();

    // Filter by Rings
    await user.selectOptions(screen.getByLabelText('Filter by category'), 'cat-rings');
    expect(await screen.findByText('Lia Contoured Band')).toBeInTheDocument();
    expect(screen.queryByText('Elara Box Chain')).not.toBeInTheDocument();

    // Open Filters popover -> Subcategory enables dynamically
    await user.click(screen.getByRole('button', { name: /^Filters/i }));
    const subSelect = screen.getByLabelText('Filter by subcategory');
    expect(subSelect).toBeEnabled();
    await user.selectOptions(subSelect, 'sub-rings-bands');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('Aurelia Solitaire Ring')).not.toBeInTheDocument();

    // Clear filters
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Aurelia Solitaire Ring')).toBeInTheDocument();
  });

  it('reads lifecycle counts from deployed product listings and preserves genuine zero', async () => {
    const get = vi.fn(async (path) => {
      const status = new URLSearchParams(path.split('?')[1]).get('status');
      expect(path).toMatch(/^\/admin\/products\?/);
      if (status === 'archived') throw new Error('temporarily unavailable');
      return { meta: { totalItems: status === 'draft' ? 0 : 24 } };
    });
    const adapter = createApiCatalogueAdapter({ get });
    expect(await adapter.getProductLifecycleCounts()).toEqual({
      total: 24,
      active: 24,
      draft: 0,
      archived: null,
    });
    expect(get).toHaveBeenCalledTimes(4);
  });

  it('switches between Gallery and Table view without refetching listProducts', async () => {
    const user = userEvent.setup();
    const listProducts = vi.fn().mockResolvedValue({
      items: [
        {
          publicId: 'prod-1',
          slug: 'kaveri-gold-cuff',
          name: 'Kaveri Sculpted Cuff',
          status: 'active',
          categoryName: 'Bracelets',
          priceFromPaise: 349900,
          priceMaxPaise: 349900,
          variantCount: 1,
          availableTotal: 8,
          reservedTotal: 0,
          missingInventoryCount: 0,
          images: [{ url: 'https://cdn.ayra.test/cuff.webp', alt: 'Cuff', role: 'primary' }],
        },
        {
          publicId: 'prod-2',
          slug: 'noor-pearl-drops',
          name: 'Noor Pearl Drops',
          status: 'draft',
          categoryName: 'Earrings',
          priceFromPaise: null,
          priceMaxPaise: null,
          variantCount: 0,
          images: [],
        },
      ],
      meta: { page: 1, pageSize: 8, totalItems: 2, totalPages: 1, hasNextPage: false },
    });

    renderRoute('/catalog/products', {
      catalogueAdapter: {
        isPreview: false,
        listCategories: vi.fn().mockResolvedValue([]),
        listCollections: vi.fn().mockResolvedValue([]),
        getProductLifecycleCounts: vi
          .fn()
          .mockResolvedValue({ total: 2, active: 1, draft: 1, archived: 0 }),
        listProducts,
      },
    });

    expect(await screen.findByText('Kaveri Sculpted Cuff')).toBeInTheDocument();
    expect(screen.getByText('Price set in variants')).toBeInTheDocument();
    expect(screen.queryByText('₹0')).not.toBeInTheDocument();
    const callsBeforeSwitch = listProducts.mock.calls.length;

    await user.click(screen.getByRole('button', { name: 'Table view' }));
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Kaveri Sculpted Cuff')).toBeInTheDocument();
    expect(listProducts).toHaveBeenCalledTimes(callsBeforeSwitch);
  });

  it('distinguishes genuine empty catalogue from filtered empty state, loading/error states, and archive action menu', async () => {
    const user = userEvent.setup();

    // 1. Confirmed genuinely empty catalogue
    renderRoute('/catalog/products', {
      catalogueAdapter: {
        isPreview: false,
        listCategories: vi.fn().mockResolvedValue([]),
        listCollections: vi.fn().mockResolvedValue([]),
        getProductLifecycleCounts: vi
          .fn()
          .mockResolvedValue({ total: 0, active: 0, draft: 0, archived: 0 }),
        listProducts: vi.fn().mockResolvedValue({
          items: [],
          meta: { page: 1, pageSize: 8, totalItems: 0, totalPages: 1, hasNextPage: false },
        }),
      },
    });
    expect(await screen.findByText('Every collection starts with a piece.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your first product' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage categories' })).toBeInTheDocument();

    // 2. Populated preview catalogue -> filtered empty state -> archive via overflow menu
    cleanup();
    renderRoute('/catalog/products');

    await user.type(await screen.findByLabelText('Search products'), 'nonexistent-sku-xyz');
    expect(await screen.findByText('No products match your filters.')).toBeInTheDocument();
    expect(screen.queryByText('Every collection starts with a piece.')).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(await screen.findByText('Aurelia Solitaire Ring')).toBeInTheDocument();

    // Archive confirmation via overflow menu
    await user.click(screen.getByRole('button', { name: 'Actions for Aurelia Solitaire Ring' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Archive product' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(/Phase 14/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Confirm Archive/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/Preview Action/i);

    // 3. Explicit error state from failing adapter
    cleanup();
    renderRoute('/catalog/products', {
      catalogueAdapter: {
        isPreview: false,
        listCategories: vi.fn().mockResolvedValue([]),
        listCollections: vi.fn().mockResolvedValue([]),
        listProducts: vi.fn().mockRejectedValue(new Error('API unreachable')),
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('API unreachable');
  });

  it('validates required Product fields and protects unsaved changes on Cancel', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/catalog/products/new');

    await user.click(await screen.findByRole('button', { name: /Save Draft/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Please check highlighted fields/i);

    // Dirty check on Cancel
    await user.type(screen.getByLabelText(/Product Name/i), 'Zara Textured Cuff');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Discard unsaved changes/i);

    await user.click(screen.getByRole('button', { name: 'Discard Changes' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/products');
    });
  });

  it('detects duplicate variant optionKey and reserved option names locally', async () => {
    const user = userEvent.setup();
    renderRoute('/catalog/products/demo-ring-01/variants');

    await user.click(await screen.findByRole('button', { name: 'Add Variant' }));
    await user.type(screen.getByLabelText('Finish Option'), 'yellow-gold-tone');
    await user.type(screen.getByLabelText('Size Option'), '12');
    await user.click(screen.getByRole('button', { name: /Save Variant/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Duplicate option combination/i);

    // Test reserved key
    await user.type(screen.getByLabelText('Additional Option Name'), 'length-extra');
    await user.type(screen.getByLabelText('Additional Option Value'), '50');
    await user.click(screen.getByRole('button', { name: /Save Variant/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/reserved keys/i);
  });
});
