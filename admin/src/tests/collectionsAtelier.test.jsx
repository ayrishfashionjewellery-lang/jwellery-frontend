import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createCatalogueAdapter } from '../services/adapters/catalogueAdapter.js';

import { renderRoute } from './renderWithRouter.jsx';

describe('ADM-02 Collections Atelier', () => {
  it('renders editorial header, summary strip, tabs, Grid/List view switch without redundant fetches, and filters cleanly', async () => {
    const user = userEvent.setup();
    const listCollections = vi.fn().mockResolvedValue([
      {
        id: 'signature',
        slug: 'signature',
        name: 'Signature Collection',
        description: 'Core editorial silhouettes.',
        status: 'active',
        sortOrder: 1,
        images: [],
      },
      {
        id: 'bridal',
        slug: 'bridal',
        name: 'Bridal Jewellery',
        description: 'Ceremonial silhouettes.',
        status: 'draft',
        sortOrder: 2,
        images: [],
      },
    ]);
    const getPublishedCollectionCounts = vi.fn().mockResolvedValue({
      bySlug: new Map([['signature', 7]]),
      totalPublishedProducts: 7,
    });

    renderRoute('/collections', {
      catalogueAdapter: {
        mode: 'api',
        isPreview: false,
        listCollections,
        getPublishedCollectionCounts,
      },
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Collections' })).toBeInTheDocument();
    expect(screen.getByText('Curate your pieces into meaningful collections.')).toBeInTheDocument();
    expect(screen.queryByText(/Phase 14/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Product\.collectionIds/i)).not.toBeInTheDocument();

    expect(await screen.findByText('Signature Collection')).toBeInTheDocument();
    expect(screen.getByText('Bridal Jewellery')).toBeInTheDocument();
    expect(screen.getByText('7 pieces')).toBeInTheDocument();
    expect(screen.getByText('Count unavailable')).toBeInTheDocument();

    const summaryRegion = screen.getByRole('region', { name: 'Collections summary' });
    expect(within(summaryRegion).getByText('2')).toBeInTheDocument();

    // Switching Grid <-> List reuses loaded state without redundant requests
    expect(listCollections).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'List view' }));
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(listCollections).toHaveBeenCalledTimes(1);

    // Filter by Drafts tab
    await user.click(screen.getByRole('tab', { name: /Drafts/i }));
    expect(screen.getByText('Bridal Jewellery')).toBeInTheDocument();
    expect(screen.queryByText('Signature Collection')).not.toBeInTheDocument();

    // Search -> filtered empty state -> Clear filters
    await user.type(screen.getByLabelText('Search collections'), 'nonexistent');
    expect(await screen.findByText('No collections match your search')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(await screen.findByText('Signature Collection')).toBeInTheDocument();
  });

  it('distinguishes API failures from genuinely empty catalogues and recovers cleanly', async () => {
    const user = userEvent.setup();
    const listCollections = vi
      .fn()
      .mockRejectedValueOnce(new Error('Collections service unreachable'))
      .mockResolvedValueOnce([]);

    renderRoute('/collections', {
      catalogueAdapter: {
        mode: 'api',
        isPreview: false,
        listCollections,
      },
    });

    expect(
      await screen.findByRole('heading', { name: 'Collections are temporarily unavailable' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Create your first collection.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Create your first collection.' }),
    ).toBeInTheDocument();
  });

  it('creates a collection with slug validation and protects unsaved edits on close', async () => {
    const user = userEvent.setup();
    renderRoute('/collections');

    expect(await screen.findByText('Signature Collection')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create collection' }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Collection name/i), 'Festive Pearls');
    expect(within(dialog).getByText(/\/collections\/festive-pearls/)).toBeInTheDocument();

    // Cancel with unsaved edits prompts confirmation
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard new collection?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));

    // Submit valid collection -> opens workspace
    await user.click(within(dialog).getByRole('button', { name: /^Create collection/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Festive Pearls' }),
    ).toBeInTheDocument();

    // Duplicate slug validation in Create drawer
    await user.click(screen.getByRole('button', { name: 'Back to Collections' }));
    await user.click(await screen.findByRole('button', { name: 'Create collection' }));
    const dupDialog = await screen.findByRole('dialog');
    await user.type(within(dupDialog).getByLabelText(/Collection name/i), 'Festive Pearls');
    await user.click(within(dupDialog).getByRole('button', { name: /^Create collection/i }));
    expect(await within(dupDialog).findByText(/already exists/i)).toBeInTheDocument();
  });

  it('manages collection details, products, dependency-protected archiving, and preserves unrelated collections', async () => {
    const user = userEvent.setup();
    renderRoute('/collections/signature');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Signature Collection' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Aurelia Solitaire Ring')).toBeInTheDocument();
    // Raw product IDs stay hidden
    expect(screen.queryByText('demo-ring-01')).not.toBeInTheDocument();

    // Published slug is read-only inside Advanced settings
    await user.click(screen.getByText('Advanced settings'));
    expect(screen.getByLabelText('URL slug')).toHaveAttribute('readonly');

    // Add a product via searchable ProductPickerDrawer
    await user.click(screen.getByRole('button', { name: 'Add products' }));
    const picker = await screen.findByRole('dialog');
    await user.type(within(picker).getByLabelText('Search products to add'), 'Lia Contoured');
    const liaCheckbox = await within(picker).findByRole('checkbox', { name: 'Lia Contoured Band' });
    await user.click(liaCheckbox);
    await user.click(within(picker).getByRole('button', { name: 'Add to collection' }));

    expect(await screen.findByText('Lia Contoured Band')).toBeInTheDocument();

    // Remove product from collection
    await user.click(
      screen.getByRole('button', { name: 'Remove Lia Contoured Band from Signature Collection' }),
    );
    await waitFor(() => {
      expect(screen.queryByText('Lia Contoured Band')).not.toBeInTheDocument();
    });

    // Archive collection with active dependent products triggers conflict error
    await user.selectOptions(screen.getByLabelText('Publication status'), 'archived');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: /Archive collection/i }));
    expect(await screen.findByText(/Archive or remove dependent products/i)).toBeInTheDocument();
  });

  it('preserves unrelated Product.collectionIds when adding or removing via API adapter', async () => {
    const patchCalls = [];
    const stubClient = {
      get: vi.fn(async (url) => {
        if (url === '/products?page=1&pageSize=1') {
          return {
            data: { items: [], facets: { collection: [{ value: 'signature', count: 3 }] } },
            meta: { totalItems: 3 },
          };
        }
        if (url === '/admin/products/demo-ring-01') {
          return {
            data: {
              product: {
                id: 'demo-ring-01',
                slug: 'aurelia-solitaire-ring',
                name: 'Aurelia Solitaire Ring',
                collections: ['signature', 'bridal'],
                images: [],
              },
            },
          };
        }
        return { data: { items: [] }, meta: { hasNextPage: false } };
      }),
      post: vi.fn(),
      patch: vi.fn(async (url, body) => {
        patchCalls.push({ url, body });
        return {
          data: {
            product: {
              id: 'demo-ring-01',
              slug: 'aurelia-solitaire-ring',
              name: 'Aurelia Solitaire Ring',
              collections: body.collections,
              images: [],
            },
          },
        };
      }),
    };

    const adapter = createCatalogueAdapter({ mode: 'api', isProduction: true, apiClient: stubClient });

    const counts = await adapter.getPublishedCollectionCounts();
    expect(counts.bySlug.get('signature')).toBe(3);

    await adapter.updateProductCollectionMembership('demo-ring-01', 'everyday-gold', {
      action: 'add',
    });
    expect(patchCalls[0]).toEqual({
      url: '/admin/products/demo-ring-01',
      body: { collections: ['signature', 'bridal', 'everyday-gold'] },
    });

    await adapter.updateProductCollectionMembership('demo-ring-01', 'signature', {
      action: 'remove',
    });
    expect(patchCalls[1]).toEqual({
      url: '/admin/products/demo-ring-01',
      body: { collections: ['bridal'] },
    });
  });
});
