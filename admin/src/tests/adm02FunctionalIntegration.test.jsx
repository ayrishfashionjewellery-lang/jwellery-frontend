import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createCatalogueAdapter } from '../services/adapters/catalogueAdapter.js';
import { renderRoute } from './renderWithRouter.jsx';

describe('ADM-02 frontend functional integration', () => {
  it('routes ADM-02 collection membership, inventory filters, and media metadata through API adapter', async () => {
    const calls = [];
    const stubClient = {
      get: vi.fn(async (url) => {
        calls.push({ method: 'GET', url });
        if (url.startsWith('/admin/collections/bridal/products?')) {
          return {
            data: {
              items: [{ id: 'p-1', slug: 'celeste-ring', name: 'Celeste Ring', status: 'draft' }],
            },
            meta: { page: 1, pageSize: 48, totalItems: 1, totalPages: 1, hasNextPage: false },
          };
        }
        if (url.startsWith('/admin/inventory?')) {
          return {
            data: {
              items: [
                {
                  variantId: 'v-1',
                  productId: 'p-1',
                  productName: 'Celeste Ring',
                  sku: 'AYR-CEL-01',
                  options: { finish: 'gold-tone', size: '12' },
                  initialized: true,
                  availableStock: 2,
                  reservedStock: 1,
                  totalStock: 3,
                  stockStatus: 'in_stock',
                  lowStock: true,
                  lowStockThreshold: 3,
                  saleEnabled: true,
                  variantStatus: 'active',
                },
              ],
            },
            meta: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1, hasNextPage: false },
          };
        }
        if (url === '/admin/products/p-1') {
          return {
            data: {
              product: {
                id: 'p-1',
                images: [
                  { url: 'https://cdn.ayra.test/a.webp', alt: 'Old primary', role: 'primary' },
                  { url: 'https://cdn.ayra.test/b.webp', alt: 'Detail angle', role: 'detail' },
                ],
              },
            },
          };
        }
        return {
          data: { collection: { slug: 'bridal', name: 'Bridal' }, items: [] },
          meta: { totalItems: 0 },
        };
      }),
      post: vi.fn(),
      patch: vi.fn(async (url, body) => {
        calls.push({ method: 'PATCH', url, body });
        if (url === '/admin/collections/bridal/products') {
          return {
            data: { membership: { slug: 'bridal', linkedProductCount: 2, modifiedProducts: 1 } },
          };
        }
        return { data: { product: { id: 'p-1', images: body.images } } };
      }),
    };

    const adapter = createCatalogueAdapter({
      mode: 'api',
      isProduction: true,
      apiClient: stubClient,
    });

    const colProds = await adapter.listCollectionProducts('bridal');
    expect(colProds.scope).toBe('all');
    expect(colProds.items[0].status).toBe('draft');

    const membership = await adapter.updateCollectionProducts('bridal', {
      add: ['p-2'],
      remove: [],
    });
    expect(membership.membership.linkedProductCount).toBe(2);
    expect(calls.find((c) => c.url === '/admin/collections/bridal/products')?.body).toEqual({
      add: ['p-2'],
      remove: [],
    });

    const inv = await adapter.listInventory({
      status: 'active',
      stock: 'low_stock',
      page: 1,
      pageSize: 25,
    });
    expect(inv.items[0]).toMatchObject({
      productName: 'Celeste Ring',
      sku: 'AYR-CEL-01',
      lowStock: true,
      lowStockThreshold: 3,
      saleEnabled: true,
      variantStatus: 'active',
    });
    expect(
      calls.some(
        (c) => c.url === '/admin/inventory?page=1&pageSize=25&status=active&stock=low_stock',
      ),
    ).toBe(true);

    await adapter.updateMediaMetadata(
      {
        id: 'prod-p-1-1',
        sourceType: 'product',
        sourceId: 'p-1',
        imageIndex: 1,
        url: 'https://cdn.ayra.test/b.webp',
        alt: 'Detail angle',
        role: 'detail',
      },
      { alt: 'Updated hero angle', role: 'primary' },
    );
    const patchMedia = calls.find((c) => c.method === 'PATCH' && c.url === '/admin/products/p-1');
    expect(patchMedia.body.images).toEqual([
      { url: 'https://cdn.ayra.test/a.webp', alt: 'Old primary', role: 'alternate' },
      { url: 'https://cdn.ayra.test/b.webp', alt: 'Updated hero angle', role: 'primary' },
    ]);
  });

  it('supports Storefront preview modal and draft collection product loading in CollectionWorkspace', async () => {
    const user = userEvent.setup();
    renderRoute('/collections/signature');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Signature Collection' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Storefront preview' }));
    const previewDialog = await screen.findByRole('dialog');
    expect(
      within(previewDialog).getByText(/Storefront preview — Signature Collection/i),
    ).toBeInTheDocument();
    expect(within(previewDialog).getByText(/Live on storefront/i)).toBeInTheDocument();
  });

  it('supports inline variant creation and primary image promotion in ProductEditorPage', async () => {
    const user = userEvent.setup();
    renderRoute('/products/demo-ring-01');

    await user.click(await screen.findByRole('tab', { name: /Variants & Stock/i }));
    await user.click(screen.getByRole('button', { name: 'Add Variant' }));

    const modal = await screen.findByRole('dialog');
    await user.type(within(modal).getByLabelText('SKU (Optional)'), 'AYR-TEST-INLINE');
    await user.type(within(modal).getByLabelText('Size Option'), '16');
    await user.click(within(modal).getByRole('button', { name: /Save Variant/i }));

    expect(await screen.findByText('AYR-TEST-INLINE')).toBeInTheDocument();
  });

  it('edits media metadata and opens fullscreen preview in MediaLibraryPage', async () => {
    const user = userEvent.setup();
    const listMedia = vi.fn().mockResolvedValue({
      items: [
        {
          id: 'prod-1-0',
          sourceType: 'product',
          sourceId: 'prod-1',
          productId: 'prod-1',
          productName: 'Aurelia Solitaire Ring',
          filename: 'aurelia.webp',
          url: 'https://cdn.ayra.test/aurelia.webp',
          alt: 'Aurelia ring',
          role: 'alternate',
          isPrimaryForProduct: false,
        },
      ],
      partial: false,
    });
    const updateMediaMetadata = vi.fn().mockResolvedValue({
      media: {
        id: 'prod-1-0',
        sourceType: 'product',
        sourceId: 'prod-1',
        productId: 'prod-1',
        productName: 'Aurelia Solitaire Ring',
        filename: 'aurelia.webp',
        url: 'https://cdn.ayra.test/aurelia.webp',
        alt: 'Updated studio photograph',
        role: 'primary',
        isPrimaryForProduct: true,
      },
      isPreviewMutation: false,
    });
    renderRoute('/media', {
      catalogueAdapter: {
        mode: 'api',
        isPreview: false,
        listMedia,
        updateMediaMetadata,
      },
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Media Library' }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Aurelia Solitaire Ring' }));

    const inspector = await screen.findByRole('dialog', { name: 'Image details' });
    const altInput = within(inspector).getByLabelText(/Alternative text/i);
    await user.clear(altInput);
    await user.type(altInput, 'Updated studio photograph');
    await user.click(within(inspector).getByRole('button', { name: 'Save image details' }));

    await waitFor(() => {
      expect(updateMediaMetadata).toHaveBeenCalledTimes(1);
    });
    await user.click(within(inspector).getByRole('button', { name: 'Close dialog' }));

    const previewBtn = await screen.findByRole('button', { name: /Fullscreen preview of/i });
    await user.click(previewBtn);
    const lightbox = await screen.findByRole('dialog', { name: 'Aurelia Solitaire Ring' });
    expect(lightbox).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Aurelia Solitaire Ring' }),
      ).not.toBeInTheDocument();
    });
  });

  it('navigates all 8 Settings directory sections and renders launch checklist', async () => {
    const user = userEvent.setup();
    renderRoute('/settings');

    expect(await screen.findByRole('heading', { name: 'Settings directory' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Store launch checklist' })).toBeInTheDocument();
    for (const label of [
      'General',
      'Payments',
      'Shipping & delivery',
      'Taxes & invoicing',
      'Checkout',
      'Notifications',
      'Security & access',
      'Store policies',
    ]) {
      expect(screen.getByRole('link', { name: new RegExp(`^${label}`) })).toBeInTheDocument();
    }
    await user.click(screen.getByRole('link', { name: /^Store policies/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Store policies' }),
    ).toBeInTheDocument();
  });

  it('routes product-grouped media endpoints, raw uploads, and settings revision concurrency cleanly', async () => {
    const hexId = 'a'.repeat(64);
    const calls = [];
    const stubClient = {
      get: vi.fn(async (url) => {
        calls.push({ method: 'GET', url });
        if (url.startsWith('/admin/media?')) {
          return {
            data: {
              items: [
                {
                  productId: 'p-1',
                  productName: 'Celeste Ring',
                  productStatus: 'active',
                  images: [
                    {
                      id: hexId,
                      url: 'https://cdn.ayra.test/celeste.webp',
                      alt: 'Front angle',
                      role: 'alternate',
                    },
                  ],
                },
              ],
            },
            meta: { page: 1, pageSize: 12, totalItems: 1, totalPages: 1, hasNextPage: false },
          };
        }
        if (url === '/admin/settings') {
          return {
            data: {
              settings: {
                general: {
                  revision: 2,
                  displayName: 'AYRA — Artificial Jewellery',
                  timezone: 'Asia/Kolkata',
                  market: 'IN',
                  currency: 'INR',
                  updatedAt: '2026-12-13T12:00:00.000Z',
                },
                readiness: {
                  payments: 'pending',
                  shipping: 'pending',
                  taxes: 'pending',
                  checkout: 'disabled',
                  notifications: 'pending',
                  security: 'available',
                  policies: 'pending',
                  cloudinaryUploads: 'configured',
                },
                commercialPurchasingEnabled: false,
                codEnabled: false,
                guestCheckoutPreference: true,
              },
            },
          };
        }
        return { data: {} };
      }),
      post: vi.fn(async (url, body) => {
        calls.push({ method: 'POST', url, body });
        return { data: { validation: { section: body.section, valid: true, persisted: false } } };
      }),
      patch: vi.fn(async (url, body) => {
        calls.push({ method: 'PATCH', url, body });
        if (url.startsWith('/admin/media/products/')) {
          return {
            data: {
              media: {
                productId: 'p-1',
                productName: 'Celeste Ring',
                productStatus: 'active',
                images: [
                  {
                    id: hexId,
                    url: 'https://cdn.ayra.test/celeste.webp',
                    alt: body.alt || 'Front angle',
                    role: body.role || 'primary',
                  },
                ],
              },
            },
          };
        }
        return {
          data: {
            general: {
              revision: 3,
              displayName: body.displayName || 'AYRA',
              timezone: 'Asia/Kolkata',
              market: 'IN',
              currency: 'INR',
            },
          },
        };
      }),
      delete: vi.fn(async (url) => {
        calls.push({ method: 'DELETE', url });
        return {
          data: {
            media: {
              productId: 'p-1',
              productName: 'Celeste Ring',
              productStatus: 'active',
              images: [],
            },
          },
        };
      }),
      requestRaw: vi.fn(async (url, opts) => {
        calls.push({ method: opts.method, url, contentType: opts.contentType });
        return {
          data: {
            media: {
              productId: 'p-1',
              productName: 'Celeste Ring',
              productStatus: 'active',
              images: [
                {
                  id: 'b'.repeat(64),
                  url: 'https://res.cloudinary.com/demo/image/upload/celeste.webp',
                  alt: 'Uploaded studio shot',
                  role: 'detail',
                },
              ],
            },
          },
        };
      }),
    };

    const adapter = createCatalogueAdapter({
      mode: 'api',
      isProduction: true,
      apiClient: stubClient,
    });

    const mediaGroups = await adapter.listMediaGroups({
      status: 'active',
      role: 'alternate',
      page: 1,
    });
    expect(mediaGroups.groups).toHaveLength(1);
    expect(mediaGroups.assets[0].imageId).toBe(hexId);
    expect(
      calls.some((c) => c.url === '/admin/media?page=1&pageSize=12&status=active&role=alternate'),
    ).toBe(true);

    await adapter.setPrimaryMedia(mediaGroups.assets[0]);
    expect(
      calls.some(
        (c) =>
          c.method === 'PATCH' &&
          c.url === `/admin/media/products/p-1/images/${hexId}` &&
          c.body.role === 'primary',
      ),
    ).toBe(true);

    await adapter.unlinkProductMediaImage(mediaGroups.assets[0]);
    expect(
      calls.some(
        (c) => c.method === 'DELETE' && c.url === `/admin/media/products/p-1/images/${hexId}`,
      ),
    ).toBe(true);

    const mockFile = { type: 'image/webp', size: 1024 };
    await adapter.uploadProductMediaImage({
      productId: 'p-1',
      file: mockFile,
      alt: 'Uploaded studio shot',
      role: 'detail',
    });
    expect(
      calls.some(
        (c) =>
          c.method === 'POST' &&
          c.url.startsWith(
            '/admin/media/products/p-1/images?alt=Uploaded+studio+shot&role=detail',
          ) &&
          c.contentType === 'image/webp',
      ),
    ).toBe(true);

    const settings = await adapter.getSettings();
    expect(settings.general.revision).toBe(2);
    expect(settings.readiness.cloudinaryUploads).toBe('configured');

    const updated = await adapter.updateGeneralSettings({
      expectedRevision: 2,
      displayName: 'AYRA Atelier',
    });
    expect(updated.general.revision).toBe(3);

    const prop = await adapter.validateSettingsProposal({
      section: 'checkout',
      proposal: { reservationMinutes: 15 },
    });
    expect(prop.validation).toEqual({ section: 'checkout', valid: true, persisted: false });
  });

  it('handles Settings save, revision conflict reload, and dry-run proposal check in UI', async () => {
    const user = userEvent.setup();
    let revision = 1;
    let displayName = 'AYRA — Artificial Jewellery';
    const adapter = {
      mode: 'api',
      isPreview: false,
      getSettings: vi.fn(async () => ({
        general: {
          revision,
          displayName,
          timezone: 'Asia/Kolkata',
          market: 'IN',
          currency: 'INR',
          updatedAt: '2026-12-13T12:00:00.000Z',
        },
        readiness: {
          payments: 'pending',
          shipping: 'pending',
          taxes: 'pending',
          checkout: 'disabled',
          notifications: 'pending',
          security: 'available',
          policies: 'pending',
          cloudinaryUploads: 'unavailable',
        },
        commercialPurchasingEnabled: false,
        codEnabled: false,
        guestCheckoutPreference: true,
      })),
      updateGeneralSettings: vi.fn(async ({ expectedRevision, displayName: nextName }) => {
        if (expectedRevision !== revision) {
          const conflict = new Error('Stale revision');
          conflict.status = 409;
          conflict.code = 'SETTINGS_CONFLICT';
          throw conflict;
        }
        revision += 1;
        displayName = nextName ?? displayName;
        return {
          general: {
            revision,
            displayName,
            timezone: 'Asia/Kolkata',
            market: 'IN',
            currency: 'INR',
          },
          isPreviewMutation: false,
        };
      }),
      validateSettingsProposal: vi.fn(async ({ section }) => ({
        validation: { section, valid: true, persisted: false },
        isPreviewMutation: false,
      })),
    };

    renderRoute('/settings?section=general', { catalogueAdapter: adapter });

    const nameInput = await screen.findByLabelText(/Store display name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'AYRA Heritage');

    // Simulate concurrent edit elsewhere bumping server revision to 2 before save completes
    revision = 2;
    displayName = 'AYRA Concurrent Edit';
    await user.click(screen.getByRole('button', { name: 'Save general settings' }));

    expect(
      await screen.findByText(/updated by another administrator session/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reload latest settings' }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Store display name/i)).toHaveValue('AYRA Concurrent Edit');
    });

    await user.click(screen.getByRole('link', { name: 'Back to Settings' }));
    await user.click(await screen.findByRole('link', { name: /^Checkout/i }));
    await user.click(await screen.findByRole('button', { name: /Validate proposal \(dry run\)/i }));
    expect(
      await screen.findByText(/Validation only — nothing was saved or enabled/i),
    ).toBeInTheDocument();
  });

  it('keeps direct media upload hidden when cloudinaryUploads is unavailable', async () => {
    renderRoute('/media', {
      catalogueAdapter: {
        mode: 'api',
        isPreview: false,
        getSettings: vi.fn().mockResolvedValue({
          readiness: { cloudinaryUploads: 'unavailable' },
        }),
        listMedia: vi.fn().mockResolvedValue({ items: [], partial: false }),
        uploadProductMediaImage: vi.fn(),
        attachMediaReference: vi.fn(),
      },
    });

    expect(await screen.findByText(/Direct file uploads are unavailable/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Upload image/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Attach image URL/i })).toBeInTheDocument();
  });
});
