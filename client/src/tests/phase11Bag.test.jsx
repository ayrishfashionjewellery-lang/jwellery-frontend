import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { checkAddable, quickAddVariant, resolveBag, resolveBagLine } from '../services/bag';
import { BagProvider } from '../state/BagContext.jsx';
import {
  addLine,
  BAG_STORAGE_KEY,
  countItems,
  isValidIdentity,
  LEGACY_BAG_STORAGE_KEY,
  MAX_LINE_QUANTITY,
  MAX_LINES,
  parseStoredBag,
  removeLine,
  serializeBag,
  setLineQuantity,
  useBag,
} from '../state/bagStore.js';
import { WishlistProvider } from '../state/WishlistContext.jsx';
import {
  LEGACY_WISHLIST_STORAGE_KEY,
  parseStoredWishlist,
  useWishlist,
  WISHLIST_STORAGE_KEY,
} from '../state/wishlistStore.js';

import { renderRoute } from './renderWithRouter.jsx';

const RING_12 = {
  productId: 'demo-ring-01',
  variantId: 'demo-ring-01--yellow-gold--12',
  options: { metal: 'yellow-gold', size: '12' },
};
const RING_13 = { ...RING_12, variantId: 'demo-ring-01--yellow-gold--13' };
const STUDS = {
  productId: 'demo-earrings-01',
  variantId: 'demo-earrings-01--white-gold',
  options: { metal: 'white-gold' },
};

function storeBag(lines) {
  window.localStorage.setItem(BAG_STORAGE_KEY, serializeBag(lines));
}

describe('bag store: identity and quantity policy', () => {
  it('keys lines by variant: repeats increment, different variants stay separate', () => {
    let { lines, result } = addLine([], RING_12);
    expect(result.status).toBe('added');
    ({ lines, result } = addLine(lines, RING_12));
    expect(result.status).toBe('incremented');
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(2);
    ({ lines } = addLine(lines, RING_13));
    ({ lines } = addLine(lines, STUDS));
    expect(lines.map((line) => line.variantId)).toEqual([
      RING_12.variantId,
      RING_13.variantId,
      STUDS.variantId,
    ]);
    expect(countItems(lines)).toBe(4);
  });

  it('rejects invalid identities and quantities', () => {
    expect(isValidIdentity('demo-ring-01', 'demo-ring-01--yellow-gold--12')).toBe(true);
    expect(isValidIdentity('Demo Ring', 'Demo Ring--x')).toBe(false);
    expect(isValidIdentity('demo-ring-01', '')).toBe(false);
    expect(isValidIdentity('demo-ring-01', 'a'.repeat(161))).toBe(false);
    expect(isValidIdentity('demo-ring-01', '-leading')).toBe(false);
    for (const quantity of [0, -1, 1.5, Number.NaN, '2', Number.MAX_SAFE_INTEGER + 1]) {
      expect(addLine([], { ...RING_12, quantity }).result.status).toBe('invalid');
    }
    expect(addLine([], { productId: 'demo-ring-01' }).result.status).toBe('invalid');
  });

  it('caps a line at the maximum and the bag at the line limit', () => {
    let lines = setLineQuantity(addLine([], RING_12).lines, RING_12.variantId, 999);
    expect(lines[0].quantity).toBe(MAX_LINE_QUANTITY);
    const capped = addLine(lines, RING_12);
    expect(capped.result.status).toBe('limit');
    expect(capped.lines).toBe(lines);

    lines = [];
    for (let i = 0; i < MAX_LINES; i += 1) {
      lines = addLine(lines, { ...RING_12, variantId: `demo-ring-01--v${i}` }).lines;
    }
    expect(addLine(lines, STUDS).result.status).toBe('limit');
  });

  it('never removes a line through quantity changes; removal is explicit', () => {
    const lines = addLine([], RING_12).lines;
    for (const quantity of [0, -3, 2.5, Number.NaN, null]) {
      expect(setLineQuantity(lines, RING_12.variantId, quantity)).toBe(lines);
    }
    expect(setLineQuantity(lines, RING_12.variantId, 3)[0].quantity).toBe(3);
    expect(removeLine(lines, RING_12.variantId)).toEqual([]);
    expect(removeLine(lines, 'demo-ring-01--missing')).toBe(lines);
  });
});

describe('bag store: persistence contract', () => {
  it('serializes identity and quantity only, in a versioned envelope', () => {
    const stored = JSON.parse(serializeBag(addLine([], { ...RING_12, quantity: 2 }, 5).lines));
    expect(stored).toEqual({
      version: 2,
      lines: [{ ...RING_12, quantity: 2, addedAt: 5 }],
    });
    expect(JSON.stringify(stored)).not.toMatch(/price|name|email/i);
  });

  it('parses defensively: corrupted JSON, wrong types, unsupported versions', () => {
    expect(parseStoredBag('{broken')).toEqual([]);
    expect(parseStoredBag('{"version":3,"lines":[]}')).toEqual([]);
    expect(parseStoredBag('{"version":2,"lines":"nope"}')).toEqual([]);
    expect(parseStoredBag('42')).toEqual([]);
    const parsed = parseStoredBag(
      JSON.stringify({
        version: 2,
        lines: [
          { ...RING_12, quantity: 2 },
          { ...RING_12, quantity: 3 },
          { ...RING_13, quantity: 0 },
          { ...RING_13, quantity: 1.5 },
          { ...RING_13, quantity: 999 },
          { ...STUDS, options: null, quantity: 1 },
          { productId: 1, variantId: 'x', options: {}, quantity: 1 },
          null,
        ],
      }),
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ variantId: RING_12.variantId, quantity: 5 });
  });

  it('restores from localStorage, migrates the Phase 10 session bag once, survives corruption', () => {
    window.sessionStorage.setItem(
      LEGACY_BAG_STORAGE_KEY,
      JSON.stringify([{ ...RING_12, quantity: 2, addedAt: 1 }]),
    );
    const first = renderHook(() => useBag(), { wrapper: BagProvider });
    expect(first.result.current.count).toBe(2);
    expect(window.sessionStorage.getItem(LEGACY_BAG_STORAGE_KEY)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(BAG_STORAGE_KEY)).lines).toHaveLength(1);
    first.unmount();

    window.localStorage.setItem(BAG_STORAGE_KEY, 'not json');
    const second = renderHook(() => useBag(), { wrapper: BagProvider });
    expect(second.result.current.count).toBe(0);
  });

  it('follows other tabs through the storage event', () => {
    const { result } = renderHook(() => useBag(), { wrapper: BagProvider });
    const value = serializeBag(addLine([], { ...STUDS, quantity: 3 }).lines);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: BAG_STORAGE_KEY, newValue: value }));
    });
    expect(result.current.count).toBe(3);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }));
    });
    expect(result.current.count).toBe(0);
  });

  it('keeps working in memory when storage throws', () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    try {
      const { result } = renderHook(() => useBag(), { wrapper: BagProvider });
      act(() => {
        result.current.addItem(RING_12);
      });
      expect(result.current.count).toBe(1);
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});

describe('bag resolution and subtotals (integer paise)', () => {
  it('resolves names, variant summaries and current prices from the catalogue', () => {
    const item = resolveBagLine({ ...RING_12, quantity: 2, addedAt: 0 });
    expect(item).toMatchObject({
      status: 'available',
      name: 'Aurelia Solitaire Ring',
      summary: 'Yellow Gold · Ring size 12',
      unitPrice: 18500000,
      lineTotal: 37000000,
    });
    expect(item.href).toBe('/products/demo-ring-01?variant=demo-ring-01--yellow-gold--12');
  });

  it('sums available lines only and blocks checkout on unavailable or removed pieces', () => {
    const lines = [
      { ...RING_12, quantity: 2, addedAt: 0 },
      {
        productId: 'demo-ring-01',
        variantId: 'demo-ring-01--white-gold--12',
        options: {},
        quantity: 1,
        addedAt: 0,
      },
    ];
    const ok = resolveBag(lines);
    expect(ok.subtotal).toBe(37000000 + 18900000);
    expect(Number.isInteger(ok.subtotal)).toBe(true);
    expect(ok.checkoutReady).toBe(true);

    const blocked = resolveBag([
      ...lines,
      {
        productId: 'demo-ring-01',
        variantId: 'demo-ring-01--rose-gold--17',
        options: {},
        quantity: 1,
        addedAt: 0,
      },
      {
        productId: 'demo-ring-99',
        variantId: 'demo-ring-99--standard',
        options: {},
        quantity: 4,
        addedAt: 0,
      },
    ]);
    expect(blocked.items.map((item) => item.status)).toEqual([
      'available',
      'available',
      'unavailable',
      'removed',
    ]);
    expect(blocked.subtotal).toBe(ok.subtotal);
    expect(blocked.blockedCount).toBe(2);
    expect(blocked.checkoutReady).toBe(false);
    expect(resolveBag([]).checkoutReady).toBe(false);
  });

  it('checks availability before any add and finds safe quick-add variants', () => {
    expect(checkAddable('demo-ring-01', 'demo-ring-01--yellow-gold--12').ok).toBe(true);
    expect(checkAddable('demo-ring-01', 'demo-ring-01--rose-gold--17')).toMatchObject({
      ok: false,
      reason: 'unavailable',
    });
    expect(checkAddable('demo-bracelet-01', 'demo-bracelet-01--standard').ok).toBe(false);
    expect(checkAddable('demo-ring-01', 'demo-ring-01--nope').reason).toBe('missing');
    // Rings need a size: never chosen automatically.
    expect(quickAddVariant('demo-ring-01').status).toBe('needs-options');
    expect(quickAddVariant('demo-earrings-01')).toMatchObject({
      status: 'ready',
      summary: 'White Gold',
    });
    expect(quickAddVariant('demo-bracelet-01').status).toBe('unavailable');
  });
});

describe('wishlist store', () => {
  it('parses the v2 envelope and the legacy array, rejecting junk', () => {
    expect(parseStoredWishlist('{"version":2,"ids":["demo-ring-01","demo-ring-01",4]}')).toEqual([
      'demo-ring-01',
    ]);
    expect(parseStoredWishlist('["demo-ring-02"]')).toEqual(['demo-ring-02']);
    expect(parseStoredWishlist('{"version":9,"ids":["demo-ring-01"]}')).toEqual([]);
    expect(parseStoredWishlist('nope')).toEqual([]);
  });

  it('migrates the session wishlist, persists to localStorage, reports save results', () => {
    window.sessionStorage.setItem(LEGACY_WISHLIST_STORAGE_KEY, '["demo-ring-02"]');
    const { result } = renderHook(() => useWishlist(), { wrapper: WishlistProvider });
    expect(result.current.isWishlisted('demo-ring-02')).toBe(true);
    let saved;
    act(() => {
      saved = result.current.saveToWishlist('demo-ring-01');
    });
    expect(saved).toBe(true);
    act(() => {
      saved = result.current.saveToWishlist('demo-ring-01');
    });
    expect(saved).toBe(true);
    expect(result.current.count).toBe(2);
    act(() => {
      saved = result.current.saveToWishlist('Not An Id');
    });
    expect(saved).toBe(false);
    expect(JSON.parse(window.localStorage.getItem(WISHLIST_STORAGE_KEY)).ids).toEqual([
      'demo-ring-02',
      'demo-ring-01',
    ]);
  });
});

describe('bag drawer and pages', () => {
  it('opens the drawer from the header, shows lines and totals, restores focus on close', async () => {
    const user = userEvent.setup();
    storeBag(addLine([], { ...RING_12, quantity: 2 }).lines);
    renderRoute('/');
    const trigger = screen.getAllByRole('button', { name: 'Bag, 2 items' })[0];
    await user.click(trigger);
    const drawer = await screen.findByRole('dialog', { name: 'Your Bag' });
    expect(within(drawer).getByText('Aurelia Solitaire Ring')).toBeInTheDocument();
    expect(within(drawer).getByText('Yellow Gold · Ring size 12')).toBeInTheDocument();
    expect(within(drawer).getByTestId('bag-subtotal')).toHaveTextContent('₹3,70,000');
    expect(within(drawer).getByTestId('bag-line-total')).toHaveTextContent('₹3,70,000');
    expect(
      within(drawer).queryByRole('link', { name: 'Proceed to Checkout' }),
    ).not.toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Proceed to Checkout' }));
    expect(await screen.findByRole('alertdialog', { name: 'Sign in to continue' })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Your Bag' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('bag page: steppers, explicit remove, move to wishlist and the empty state', async () => {
    const user = userEvent.setup();
    storeBag([...addLine([], RING_12).lines, ...addLine([], STUDS).lines]);
    renderRoute('/bag');
    expect(await screen.findByRole('heading', { level: 1, name: 'Shopping Bag' })).toBeVisible();
    const decrease = screen.getByRole('button', {
      name: 'Decrease quantity of Aurelia Solitaire Ring',
    });
    expect(decrease).toBeDisabled();
    await user.click(
      screen.getByRole('button', { name: 'Increase quantity of Aurelia Solitaire Ring' }),
    );
    expect(screen.getByTestId('bag-subtotal')).toHaveTextContent('₹4,34,250');
    expect(screen.getAllByRole('button', { name: 'Bag, 3 items' }).length).toBeGreaterThan(0);

    await user.click(
      screen.getByRole('button', { name: 'Move to Wishlist: Lumière Drop Earrings' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Moved Lumière Drop Earrings');
    expect(JSON.parse(window.localStorage.getItem(WISHLIST_STORAGE_KEY)).ids).toEqual([
      'demo-earrings-01',
    ]);
    expect(screen.getAllByTestId('bag-line')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Remove: Aurelia Solitaire Ring' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your Bag Awaits.' }),
    ).toBeVisible();
  });

  it('bag page blocks checkout while an unavailable piece is in the bag', async () => {
    storeBag(
      addLine([], {
        productId: 'demo-ring-01',
        variantId: 'demo-ring-01--rose-gold--17',
        options: {},
      }).lines,
    );
    renderRoute('/bag');
    expect(await screen.findByTestId('bag-line-note')).toHaveTextContent('Currently unavailable');
    expect(screen.getByRole('button', { name: 'Proceed to Checkout' })).toBeDisabled();
    expect(screen.getByTestId('bag-blocked-note')).toBeInTheDocument();
  });

  it('wishlist page: add a ready piece, select options for sized pieces, remove, empty', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      WISHLIST_STORAGE_KEY,
      JSON.stringify({ version: 2, ids: ['demo-earrings-01', 'demo-ring-01', 'gone-piece'] }),
    );
    renderRoute('/wishlist');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Pieces You Love.' }),
    ).toBeVisible();
    expect(screen.getByText('2 saved pieces')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Select Options: Aurelia Solitaire Ring' }),
    ).toHaveAttribute('href', '/products/demo-ring-01');
    await user.click(
      screen.getByRole('button', { name: 'Add to Bag: Lumière Drop Earrings, White Gold' }),
    );
    expect(screen.getByTestId('wishlist-added')).toHaveTextContent(
      'Added Lumière Drop Earrings (White Gold) to your bag.',
    );
    expect(JSON.parse(window.localStorage.getItem(BAG_STORAGE_KEY)).lines[0].variantId).toBe(
      'demo-earrings-01--white-gold',
    );
    // Adding keeps the piece saved.
    expect(screen.getByText('2 saved pieces')).toBeInTheDocument();

    for (const name of ['Lumière Drop Earrings', 'Aurelia Solitaire Ring']) {
      await user.click(
        screen.getByRole('button', {
          name: new RegExp(`wishlist.*${name}|${name}.*wishlist`, 'i'),
        }),
      );
    }
    expect(await screen.findByRole('heading', { level: 1, name: 'Make It Yours.' })).toBeVisible();
  });
});

describe('Phase 19A — opaque catalogue identifiers', () => {
  it('accepts variant ids that are not prefixed with their product id', () => {
    // Backend publicIds are opaque: a variant id need not contain its product id.
    expect(isValidIdentity('p7f3k2', 'v91x0q')).toBe(true);
    expect(isValidIdentity('demo-ring-01', 'v1')).toBe(true);
    expect(
      addLine([], { productId: 'p7f3k2', variantId: 'v91x0q', quantity: 1 }).result.status,
    ).toBe('added');
  });

  it('checks the product–variant relationship against the catalogue, not the id text', () => {
    // Well-formed ids whose variant belongs to a different product are not addable…
    expect(isValidIdentity('demo-ring-01', 'demo-ring-02--yellow-gold--12')).toBe(true);
    expect(checkAddable('demo-ring-01', 'demo-ring-02--yellow-gold--12').ok).toBe(false);
    // …and an unknown pairing in a stored bag resolves as removed, never priced.
    const item = resolveBagLine({
      productId: 'p7f3k2',
      variantId: 'v91x0q',
      quantity: 1,
      addedAt: 0,
    });
    expect(item.status).toBe('removed');
    expect(item.lineTotal).toBeNull();
  });
});
