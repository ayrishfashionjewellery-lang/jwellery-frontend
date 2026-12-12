import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderRoute } from './renderWithRouter.jsx';

describe('Phase 23E-A Admin UI, Responsive & Accessibility refinements', () => {
  it('supports keyboard ArrowRight/ArrowLeft/Home/End navigation across ProductEditor tabs', async () => {
    const user = userEvent.setup();
    renderRoute('/products/new');

    const basicTab = await screen.findByRole('tab', { name: /A\. Basic Info/i });
    const materialsTab = screen.getByRole('tab', { name: /B\. Materials & Stones/i });
    const variantsTab = screen.getByRole('tab', { name: /D–F\. Variants & Stock/i });

    expect(basicTab).toHaveAttribute('aria-controls', 'ed-panel-basic');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', basicTab.id);

    basicTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(materialsTab).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(materialsTab);

    await user.keyboard('{End}');
    expect(variantsTab).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{Home}');
    expect(basicTab).toHaveAttribute('aria-selected', 'true');
  });

  it('renders broken media fallback when an external image fails to load and allows clearing filters', async () => {
    const user = userEvent.setup();
    const catalogueAdapter = {
      isPreview: false,
      listMedia: vi.fn().mockResolvedValue([
        {
          id: 'asset-broken-1',
          productId: 'prod-1',
          productName: 'Solitaire Ring',
          filename: 'broken.webp',
          url: 'https://res.cloudinary.com/ayra/broken.webp',
          alt: 'Broken preview',
          role: 'primary',
          provenance: 'external_ref',
          qualityStatus: 'external_origin',
          isPrimaryForProduct: true,
        },
      ]),
    };

    renderRoute('/media', { catalogueAdapter });
    const img = await screen.findByAltText('Broken preview');
    fireEvent.error(img);

    expect(await screen.findByText('broken.webp')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Filter by provenance'), 'external_ref');
    await user.click(screen.getByRole('button', { name: 'Clear Filters' }));
    expect(screen.getByLabelText('Filter by provenance')).toHaveValue('');
  });

  it('displays loaded inventory summary counts strictly from returned items', async () => {
    const catalogueAdapter = {
      isPreview: false,
      listInventory: vi.fn().mockResolvedValue({
        items: [
          {
            variantId: 'v-1',
            productId: 'p-1',
            sku: 'SKU-1',
            availableStock: 5,
            reservedStock: 1,
            stockStatus: 'in_stock',
            variantStatus: 'active',
            saleEnabled: true,
          },
          {
            variantId: 'v-2',
            productId: 'p-1',
            sku: 'SKU-2',
            availableStock: 0,
            reservedStock: 0,
            stockStatus: 'out_of_stock',
            variantStatus: 'active',
            saleEnabled: false,
          },
          {
            variantId: 'v-3',
            productId: 'p-2',
            availableStock: 0,
            reservedStock: 0,
            stockStatus: 'missing',
            variantStatus: 'draft',
            saleEnabled: false,
          },
        ],
        meta: { page: 1, pageSize: 48, totalItems: 120, totalPages: 3, hasNextPage: true },
        history: [],
      }),
    };

    renderRoute('/inventory', { catalogueAdapter });
    expect(await screen.findByText('SKU-1')).toBeInTheDocument();
    expect(screen.getByLabelText('Loaded inventory status summary')).toHaveTextContent(
      /In Stock1.*Out of Stock1.*Missing Row1.*Reserved Units1/s,
    );
    expect(
      screen.getByText(
        /Page view scope: page 1 of 3 \(3 shown of 120 catalogue variants\), not catalogue-wide totals\./i,
      ),
    ).toBeInTheDocument();
  });

  it('renders Quick Actions on OverviewPage and traps/restores focus on mobile drawer Escape', async () => {
    const user = userEvent.setup();
    renderRoute('/');

    const quickNav = await screen.findByRole('navigation', { name: 'Quick operational actions' });
    expect(quickNav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage Inventory' })).toBeInTheDocument();

    const menuBtn = screen.getByRole('button', { name: 'Open navigation menu' });
    await user.click(menuBtn);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Close navigation menu' }),
      ),
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(menuBtn));
  });
});
