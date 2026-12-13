import { describe, expect, it, vi } from 'vitest';

import { createApiCatalogueAdapter } from '../services/adapters/apiCatalogueAdapter.js';

const photo = {
  url: 'https://res.cloudinary.com/example/image/upload/ring.webp',
  alt: 'Ring',
  role: 'alternate',
};
const primary = {
  url: 'https://res.cloudinary.com/example/image/upload/ring-primary.webp',
  alt: 'Primary ring',
  role: 'primary',
};
const product = { id: 'ring', name: 'Ring', status: 'active', images: [primary, photo] };
const page = (items) => ({
  data: { items },
  meta: { page: 1, pageSize: 48, totalItems: items.length, hasNextPage: false },
});

describe('production media catalogue compatibility', () => {
  it('browses through bounded ADM-02 media and editorial lists', async () => {
    const get = vi.fn(async (path) =>
      page(
        path.startsWith('/admin/media')
          ? [
              {
                productId: 'ring',
                productName: 'Ring',
                productStatus: 'active',
                images: [primary, photo],
              },
            ]
          : [],
      ),
    );
    const adapter = createApiCatalogueAdapter({ get });
    const { items, partial } = await adapter.listMedia({ role: 'alternate' });
    expect(get.mock.calls.map(([path]) => path)).toEqual([
      '/admin/media?page=1&pageSize=48',
      '/admin/categories?page=1&pageSize=48',
      '/admin/collections?page=1&pageSize=48',
    ]);
    expect(items).toEqual([
      expect.objectContaining({ ...photo, sourceId: 'ring', sourceType: 'product' }),
    ]);
    expect(partial).toBe(false);
  });

  it('surfaces an unavailable catalogue without providing empty fixture results', async () => {
    const adapter = createApiCatalogueAdapter({ get: vi.fn().mockResolvedValue({ data: {} }) });
    await expect(adapter.listMedia()).rejects.toThrow(/incomplete/i);
  });

  it('promotes an image without changing URLs or other images and skips an unchanged write', async () => {
    const get = vi.fn().mockResolvedValue({ data: { product } });
    const patch = vi.fn();
    const adapter = createApiCatalogueAdapter({ get, patch });
    const asset = { sourceType: 'product', productId: 'ring', ...photo };
    await adapter.updateMediaMetadata(asset, { alt: photo.alt, role: photo.role });
    expect(patch).not.toHaveBeenCalled();
    await adapter.setPrimaryMedia(asset);
    expect(patch).toHaveBeenCalledWith('/admin/products/ring', {
      images: [
        { ...primary, role: 'alternate' },
        { ...photo, role: 'primary' },
      ],
    });
  });

  it('refuses writes when the target reference is missing, ambiguous or archived', async () => {
    const get = vi.fn();
    const patch = vi.fn();
    const adapter = createApiCatalogueAdapter({ get, patch });
    const asset = { sourceType: 'product', productId: 'ring', ...photo };
    for (const record of [
      { ...product, images: [] },
      { ...product, images: [photo, photo] },
      { ...product, status: 'archived' },
    ]) {
      get.mockResolvedValue({ data: { product: record } });
      await expect(adapter.setPrimaryMedia(asset)).rejects.toThrow();
    }
    expect(patch).not.toHaveBeenCalled();
  });
});
