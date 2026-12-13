import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderRoute } from './renderWithRouter.jsx';

describe('inventory, taxonomy, media library, and provisional routes', () => {
  it('displays missing inventory explicitly and records preview stock adjustments', async () => {
    const user = userEvent.setup();
    renderRoute('/catalog/inventory');

    expect(await screen.findAllByText('Uninitialized')).not.toHaveLength(0);
    expect(await screen.findByText('Archived product')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search product, SKU or variant'), 'AYR-R01-YG-12');
    const adjustBtn = await screen.findByRole('button', { name: 'Adjust stock for AYR-R01-YG-12' });
    await user.click(adjustBtn);

    await user.click(screen.getByRole('button', { name: 'Set available' }));
    const stockInput = await screen.findByLabelText('New available stock');
    await user.clear(stockInput);
    await user.type(stockInput, '19');
    await user.type(screen.getByLabelText('Adjustment reason'), 'Inventory count');
    await user.click(screen.getByRole('button', { name: /Apply preview adjustment/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(/updated to 19 available units/i);
  });

  it('manages categories (2-level hierarchy) and collections cleanly', async () => {
    const user = userEvent.setup();
    renderRoute('/catalog/categories');

    expect(await screen.findByText('Rings')).toBeInTheDocument();
    expect(screen.getByText(/Solitaire/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add category' }));
    await user.selectOptions(await screen.findByLabelText('Category type'), 'sub');
    const parentSelect = await screen.findByLabelText('Parent category');
    // Only root categories offered (subcategories never nested inside subcategories)
    expect(parentSelect).toHaveTextContent('Rings');
    expect(parentSelect).not.toHaveTextContent('Solitaire');
    await user.type(screen.getByLabelText('Category name'), 'Pearl Drops');
    await user.click(screen.getByText('Advanced settings'));
    expect(screen.getByLabelText('URL slug')).toHaveValue('pearl-drops');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    renderRoute('/catalog/collections');
    expect(await screen.findByText('Everyday Gold')).toBeInTheDocument();
  });

  it('shows a category read failure as unavailable and recovers to a genuine empty catalogue', async () => {
    const user = userEvent.setup();
    const listCategories = vi
      .fn()
      .mockRejectedValueOnce(new Error('Catalogue service unavailable'))
      .mockResolvedValueOnce([]);
    renderRoute('/catalog/categories', {
      catalogueAdapter: { mode: 'api', isPreview: false, listCategories },
    });

    expect(
      await screen.findByRole('heading', { name: 'Categories are temporarily unavailable' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('0 categories')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Create your first category' }),
    ).toBeInTheDocument();
    expect(screen.getByText('0 categories')).toBeInTheDocument();
  });

  it('opens media details without uploads and keeps unsupported settings read-only', async () => {
    const user = userEvent.setup();
    renderRoute('/media', {
      catalogueAdapter: {
        listMedia: vi.fn().mockResolvedValue({
          items: [
            {
              id: 'media-ring',
              sourceId: 'ring',
              sourceType: 'product',
              productName: 'Fixture Ring',
              filename: 'ring.webp',
              url: 'https://res.cloudinary.com/example/image/upload/ring.webp',
              alt: 'Fixture ring',
              role: 'primary',
            },
          ],
        }),
      },
    });

    expect(await screen.findByRole('heading', { name: 'Media Library' })).toBeInTheDocument();
    await user.click((await screen.findAllByRole('button', { name: /Fullscreen preview of/ }))[0]);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    await user.click(screen.getByRole('button', { name: 'Fixture Ring', exact: true }));
    expect(screen.getByRole('dialog', { name: 'Image details' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(screen.queryByRole('button', { name: /upload/i })).not.toBeInTheDocument();

    renderRoute('/orders');
    expect(
      await screen.findByRole('heading', { name: 'Order monitoring unavailable' }),
    ).toBeInTheDocument();

    renderRoute('/customers', { catalogueAdapter: { isPreview: false } });
    expect(
      await screen.findByRole('heading', { name: 'Customer records unavailable' }),
    ).toBeInTheDocument();

    renderRoute('/settings');
    expect(await screen.findByRole('heading', { name: 'Settings directory' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Store launch checklist' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'General', exact: true }));
    expect(await screen.findByRole('heading', { name: 'General' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: /Save Settings/i })).not.toBeInTheDocument();
  });
});
