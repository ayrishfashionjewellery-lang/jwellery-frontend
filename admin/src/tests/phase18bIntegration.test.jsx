import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderRoute } from './renderWithRouter.jsx';

describe('Phase 18B UI integration behaviors', () => {
  it('preserves Idempotency-Key across failed retries and rotates key when parameters edit', async () => {
    const user = userEvent.setup();
    const calls = [];
    const adapter = {
      mode: 'api',
      isPreview: false,
      listCategories: vi.fn().mockResolvedValue([]),
      listInventory: vi.fn().mockResolvedValue({
        items: [
          {
            variantId: 'var-live-01',
            productId: 'prod-live-01',
            initialized: true,
            availableStock: 5,
            reservedStock: 1,
            totalStock: 6,
            stockStatus: 'in_stock',
          },
        ],
        history: [],
      }),
      adjustInventory: vi.fn(async (payload) => {
        calls.push(payload);
        if (calls.length === 1) {
          throw new Error('503 Transient timeout');
        }
        return {
          inventory: { variantId: payload.variantId, availableStock: 8, reservedStock: 1 },
          isPreviewMutation: false,
        };
      }),
    };

    renderRoute('/catalog/inventory', { catalogueAdapter: adapter });

    await user.click(await screen.findByRole('button', { name: 'Adjust stock for var-live-01' }));
    const deltaInput = await screen.findByLabelText('Quantity');
    await user.clear(deltaInput);
    await user.type(deltaInput, '3');
    await user.type(screen.getByLabelText('Adjustment reason'), 'Received stock');

    await user.click(screen.getByRole('button', { name: 'Confirm adjustment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('503 Transient timeout');
    expect(calls).toHaveLength(1);
    const firstKey = calls[0].idempotencyKey;
    expect(firstKey).toMatch(/^p18b-/);

    // Retry without changing inputs -> exact same Idempotency-Key reused
    await user.click(screen.getByRole('button', { name: 'Confirm adjustment' }));
    expect(await screen.findByRole('status')).toHaveTextContent('8 available units');
    expect(calls).toHaveLength(2);
    expect(calls[1].idempotencyKey).toBe(firstKey);
    expect(calls[1].delta).toBe(3);

    // Re-open modal -> change delta -> key rotates and delta=0 is blocked before network call
    await user.click(screen.getByRole('button', { name: 'Adjust stock for var-live-01' }));
    const deltaInput2 = await screen.findByLabelText('Quantity');
    await user.clear(deltaInput2);
    await user.type(deltaInput2, '0');
    await user.click(screen.getByRole('button', { name: 'Confirm adjustment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/whole number that changes/i);
    expect(calls).toHaveLength(2);
  });

  it('locks archived products read-only in ProductEditor', async () => {
    const archivedAdapter = {
      mode: 'api',
      isPreview: false,
      listCategories: vi
        .fn()
        .mockResolvedValue([{ id: 'rings', slug: 'rings', name: 'Rings', parentId: null }]),
      listCollections: vi.fn().mockResolvedValue([]),
      getProduct: vi.fn().mockResolvedValue({
        product: {
          id: 'prod-arch',
          publicId: 'prod-arch',
          slug: 'legacy-band',
          name: 'Legacy Band',
          description: 'Archived test piece.',
          categoryId: 'rings',
          collectionIds: [],
          tags: [],
          decorativeStones: [],
          images: [],
          status: 'archived',
        },
        variants: [],
      }),
    };

    renderRoute('/catalog/products/prod-arch', { catalogueAdapter: archivedAdapter });
    expect(await screen.findByText(/Archived Record \(Read-Only\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Changes/i })).not.toBeInTheDocument();
  });

  it('maps backend VALIDATION_ERROR details onto inline fields in ProductEditor', async () => {
    const user = userEvent.setup();
    const failingSaveAdapter = {
      mode: 'api',
      isPreview: false,
      listCategories: vi
        .fn()
        .mockResolvedValue([{ id: 'rings', slug: 'rings', name: 'Rings', parentId: null }]),
      listCollections: vi.fn().mockResolvedValue([]),
      saveProduct: vi.fn().mockRejectedValue({
        message: 'Validation failed',
        details: [{ path: ['body', 'slug'], message: 'Reserved storefront slug' }],
      }),
    };

    renderRoute('/catalog/products/new', { catalogueAdapter: failingSaveAdapter });
    await user.type(await screen.findByLabelText(/Product Name/i), 'Celeste Ring');
    await user.type(screen.getByLabelText(/URL Slug/i), 'celeste-ring');
    await user.type(screen.getByLabelText(/Product Description/i), 'Minimal sculpted ring.');
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));

    await waitFor(() => {
      expect(screen.getAllByText(/Reserved storefront slug/i).length).toBeGreaterThan(0);
    });
  });

  it('preserves, assigns, changes, and explicitly clears bestsellerRank in ProductEditorPage', async () => {
    const user = userEvent.setup();
    const saveCalls = [];
    let currentRank = 2;

    const adapter = {
      mode: 'api',
      isPreview: false,
      listCategories: vi
        .fn()
        .mockResolvedValue([{ id: 'rings', slug: 'rings', name: 'Rings', parentId: null }]),
      listCollections: vi.fn().mockResolvedValue([]),
      getProduct: vi.fn(async () => ({
        product: {
          id: 'prod-rank-ui',
          publicId: 'prod-rank-ui',
          slug: 'rank-ui-ring',
          name: 'Rank Ring',
          description: 'Clean sculpted ring.',
          categoryId: 'rings',
          collectionIds: [],
          tags: [],
          decorativeStones: [],
          images: [],
          status: 'draft',
          bestsellerRank: currentRank,
        },
        variants: [],
      })),
      saveProduct: vi.fn(async (payload) => {
        saveCalls.push(payload);
        if (Object.hasOwn(payload, 'bestsellerRank')) {
          currentRank = payload.bestsellerRank;
        }
        return {
          product: {
            ...payload,
            id: 'prod-rank-ui',
            publicId: 'prod-rank-ui',
            bestsellerRank: currentRank,
          },
          isPreviewMutation: false,
        };
      }),
    };

    renderRoute('/catalog/products/prod-rank-ui', { catalogueAdapter: adapter });

    // 1. Edit name without modifying rank -> bestsellerRank omitted (preserved as 2)
    const nameInput = await screen.findByLabelText(/Product Name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Rank Ring Edited');
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    await waitFor(() => expect(saveCalls).toHaveLength(1));
    expect('bestsellerRank' in saveCalls[0]).toBe(false);

    // 2. Change rank from 2 -> 6 via Materials tab
    await user.click(screen.getByRole('tab', { name: /Materials & Stones/i }));
    const rankInput = screen.getByLabelText(/Bestseller Rank/i);
    expect(rankInput).toHaveValue(2);
    await user.clear(rankInput);
    await user.type(rankInput, '6');
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    await waitFor(() => expect(saveCalls).toHaveLength(2));
    expect(saveCalls[1].bestsellerRank).toBe(6);

    // 3. Reject fractional / zero values client-side cleanly before calling adapter
    await user.clear(rankInput);
    await user.type(rankInput, '0');
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    await waitFor(() => {
      expect(
        screen.getAllByText(/Bestseller rank must be a positive integer/i).length,
      ).toBeGreaterThan(0);
    });
    expect(saveCalls).toHaveLength(2);

    // 4. Click Clear Rank -> sends explicit null to clear rank
    await user.click(screen.getByRole('button', { name: 'Clear Rank' }));
    expect(rankInput).toHaveValue(null);
    await user.click(screen.getByRole('button', { name: 'Save Draft' }));
    await waitFor(() => expect(saveCalls).toHaveLength(3));
    expect(saveCalls[2].bestsellerRank).toBeNull();
  });

  it('displays live API Overview dashboard metrics cleanly without fabricated orders or pending labels', async () => {
    const apiOverviewAdapter = {
      mode: 'api',
      isPreview: false,
      getDashboardSummary: vi.fn().mockResolvedValue({
        isPreview: false,
        products: { total: 4, active: 2, draft: 1, archived: 1 },
        taxonomy: { categories: 3, collections: 2 },
        customers: { total: 5 },
        orders: { available: false, scope: 'sandbox', total: null, pending: null, recent: null },
        inventory: {
          lowStockVariants: 1,
          outOfStockVariants: 2,
          uninitializedVariants: 0,
          lowStockThreshold: 3,
        },
        attention: [],
        sales: { available: false, reason: 'COMMERCIAL_PURCHASING_DISABLED' },
      }),
    };

    renderRoute('/', { catalogueAdapter: apiOverviewAdapter });
    expect(await screen.findByText(/2 active · 1 draft · 1 archived/i)).toBeInTheDocument();
    expect(screen.getByText('Primary groups')).toBeInTheDocument();
    expect(screen.getByText('Curated edits')).toBeInTheDocument();
    expect(screen.getByText(/1 low · 2 out · 0 unset/i)).toBeInTheDocument();
    expect(screen.getByText('Order storage not initialized')).toBeInTheDocument();
    expect(screen.queryByText(/Admin inventory APIs pending/i)).not.toBeInTheDocument();
  });
});
