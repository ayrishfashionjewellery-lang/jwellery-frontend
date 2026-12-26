import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConfirmDialog } from '../components/ui/Modal.jsx';
import { isSafeRenderableImageUrl } from '../utils/formatters.js';

import { renderRoute } from './renderWithRouter.jsx';

describe('Phase 20C security, performance & accessibility hardening', () => {
  it('validates renderable image URLs and rejects unsafe scripts or credentials', () => {
    expect(isSafeRenderableImageUrl('https://cdn.ayra.test/ring.webp')).toBe(true);
    expect(isSafeRenderableImageUrl('/assets/local.webp')).toBe(true);

    expect(isSafeRenderableImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeRenderableImageUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeRenderableImageUrl('http://cdn.ayra.test/ring.webp')).toBe(false);
    expect(isSafeRenderableImageUrl('https://user:pass@cdn.ayra.test/ring.webp')).toBe(false);
    expect(isSafeRenderableImageUrl('//evil.example/ring.webp')).toBe(false);
    expect(isSafeRenderableImageUrl('/\\evil.example/ring.webp')).toBe(false);
  });

  it('submits username and password only and blocks backslash/protocol-relative return redirects', async () => {
    const user = userEvent.setup();
    const authAdapter = {
      mode: 'api',
      isPreviewCapable: false,
      getSession: vi.fn().mockResolvedValue({ customer: null }),
      signIn: vi.fn().mockResolvedValue({
        administrator: { id: 'adm-1', fullName: 'Sec Ops', username: 'ops-fixture' },
      }),
      logout: vi.fn().mockResolvedValue({ signedOut: true }),
    };

    const { router } = renderRoute(
      { pathname: '/login', state: { from: '/\\evil.example/steal' } },
      { initialSession: null, authAdapter },
    );

    expect(screen.queryByLabelText(/authenticator code/i)).not.toBeInTheDocument();
    await user.type(await screen.findByLabelText('Username'), '  OPS-FIXTURE  ');
    await user.type(screen.getByLabelText('Password'), 'passphrase-15chars-strong');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(authAdapter.signIn).toHaveBeenCalledWith({
      username: 'ops-fixture',
      password: 'passphrase-15chars-strong',
    });
  });

  it('skips unused listCategories fan-out on InventoryPage in API mode', async () => {
    const user = userEvent.setup();
    const listCategories = vi.fn().mockResolvedValue([]);
    const listInventory = vi.fn().mockResolvedValue({
      items: [
        {
          variantId: 'var-perf-01',
          sku: 'SKU-PERF-01',
          productId: 'prod-perf-01',
          initialized: true,
          availableStock: 9,
          reservedStock: 0,
          totalStock: 9,
          stockStatus: 'in_stock',
        },
      ],
      history: [],
    });

    renderRoute('/catalog/inventory', {
      catalogueAdapter: {
        mode: 'api',
        isPreview: false,
        listCategories,
        listInventory,
      },
    });

    expect(await screen.findByText('SKU SKU-PERF-01')).toBeInTheDocument();
    expect(listCategories).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'In stock', exact: true }));
    await waitFor(() => {
      expect(listInventory).toHaveBeenCalledWith(
        expect.objectContaining({ stock: 'in_stock' }),
        expect.any(Object),
      );
    });
    expect(listCategories).not.toHaveBeenCalled();
  });

  it('blocks unsafe image URLs cleanly in MediaLibraryPage', async () => {
    renderRoute('/media', {
      catalogueAdapter: {
        mode: 'api',
        isPreview: false,
        listMedia: vi.fn().mockResolvedValue([
          {
            id: 'unsafe-1',
            productId: 'p1',
            productName: 'Unsafe Item',
            filename: 'xss.svg',
            url: 'javascript:alert(1)',
            alt: 'Unsafe test',
            role: 'primary',
            provenance: 'external_ref',
            qualityStatus: 'external_origin',
            isPrimaryForProduct: true,
          },
          {
            id: 'safe-1',
            productId: 'p2',
            productName: 'Safe Item',
            filename: 'ring.webp',
            url: 'https://cdn.ayra.test/ring.webp',
            alt: 'Safe diamond-look ring',
            role: 'primary',
            provenance: 'external_ref',
            qualityStatus: 'external_origin',
            isPrimaryForProduct: true,
          },
        ]),
      },
    });

    expect(await screen.findByText('Unsafe Item')).toBeInTheDocument();
    // The bundled brand logos in the chrome are not catalogue media.
    const imgs = document.querySelectorAll('img:not([data-brand-logo])');
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toHaveAttribute('src', 'https://cdn.ayra.test/ring.webp');
  });

  it('retries failed ProductEditor load in-place rather than abandoning the route', async () => {
    const user = userEvent.setup();
    const getProduct = vi
      .fn()
      .mockRejectedValueOnce(new Error('Transient backend error'))
      .mockResolvedValueOnce({
        product: {
          publicId: 'prod-retry-1',
          slug: 'nova-ring',
          name: 'Nova Ring',
          description: 'Sculpted band.',
          categoryId: 'rings',
          images: [],
          collectionIds: [],
          status: 'draft',
        },
        variants: [],
      });

    renderRoute('/catalog/products/prod-retry-1', {
      catalogueAdapter: {
        mode: 'api',
        isPreview: false,
        listCategories: vi
          .fn()
          .mockResolvedValue([{ id: 'rings', slug: 'rings', name: 'Rings', parentId: null }]),
        listCollections: vi.fn().mockResolvedValue([]),
        getProduct,
      },
    });

    expect(await screen.findByText('Transient backend error')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByDisplayValue('Nova Ring')).toBeInTheDocument();
    expect(getProduct).toHaveBeenCalledTimes(2);
  });

  it('traps Tab focus inside Modal dialogs cleanly', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <>
        <button type="button">Outside Trigger</button>
        <ConfirmDialog
          open
          title="Confirm Action"
          message="Proceed with action?"
          confirmLabel="Confirm"
          cancelLabel="Cancel"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </>,
    );

    const closeBtn = screen.getByRole('button', { name: 'Close dialog' });
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    const confirmBtn = screen.getByRole('button', { name: 'Confirm' });

    await waitFor(() => {
      expect(closeBtn).toHaveFocus();
    });

    await user.tab();
    expect(cancelBtn).toHaveFocus();
    await user.tab();
    expect(confirmBtn).toHaveFocus();
    await user.tab();
    expect(closeBtn).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirmBtn).toHaveFocus();
  });
});
