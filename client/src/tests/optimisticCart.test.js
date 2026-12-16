import { describe, expect, it } from 'vitest';

import {
  projectAddLine,
  projectRemoveLine,
  projectSetQuantity,
  reconcileWithDesires,
} from '../state/optimisticCart.js';

const base = {
  revision: 2,
  valid: true,
  merchandiseSubtotalPaise: 18500000,
  currency: 'INR',
  limits: { lineQuantity: 10, lineCount: 50 },
  lines: [
    {
      productId: 'demo-ring-01',
      variantId: 'demo-ring-01--yellow-gold--12',
      quantity: 1,
      status: 'available',
      unitPricePaise: 18500000,
      availableQuantity: 10,
      display: { name: 'Aurelia Solitaire Ring', slug: 'demo-ring-01', image: null },
    },
  ],
};

describe('optimisticCart projections', () => {
  it('adds a new line and recalculates the subtotal from preview pricing', () => {
    const { cart, status } = projectAddLine(
      { ...base, lines: [], merchandiseSubtotalPaise: 0 },
      { productId: 'demo-ring-01', variantId: 'demo-ring-01--yellow-gold--12', quantity: 1 },
      { unitPricePaise: 18500000 },
    );
    expect(status).toBe('added');
    expect(cart.lines).toHaveLength(1);
    expect(cart.merchandiseSubtotalPaise).toBe(18500000);
    expect(cart.revision).toBe(2);
  });

  it('increments an existing line without duplicating the variant', () => {
    const { cart, status } = projectAddLine(base, {
      productId: 'demo-ring-01',
      variantId: 'demo-ring-01--yellow-gold--12',
      quantity: 2,
    });
    expect(status).toBe('incremented');
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0].quantity).toBe(3);
    expect(cart.merchandiseSubtotalPaise).toBe(55500000);
  });

  it('updates and removes quantities locally', () => {
    const updated = projectSetQuantity(base, 'demo-ring-01--yellow-gold--12', 4);
    expect(updated.lines[0].quantity).toBe(4);
    expect(updated.merchandiseSubtotalPaise).toBe(74000000);

    const removed = projectRemoveLine(updated, 'demo-ring-01--yellow-gold--12');
    expect(removed.lines).toEqual([]);
    expect(removed.merchandiseSubtotalPaise).toBe(0);
  });

  it('keeps a newer desired quantity when a slower server response arrives', () => {
    const server = projectSetQuantity(base, 'demo-ring-01--yellow-gold--12', 2);
    const desires = new Map([['demo-ring-01--yellow-gold--12', { quantity: 5 }]]);
    const reconciled = reconcileWithDesires(server, desires);
    expect(reconciled.lines[0].quantity).toBe(5);
    expect(reconciled.merchandiseSubtotalPaise).toBe(92500000);
  });

  it('keeps a pending removal over a stale server line', () => {
    const desires = new Map([['demo-ring-01--yellow-gold--12', { quantity: 0 }]]);
    const reconciled = reconcileWithDesires(base, desires);
    expect(reconciled.lines).toEqual([]);
    expect(reconciled.merchandiseSubtotalPaise).toBe(0);
  });

  it('keeps an optimistic add that raced ahead of the first cart GET', () => {
    const empty = { ...base, lines: [], merchandiseSubtotalPaise: 0, revision: 4 };
    const line = {
      productId: 'demo-ring-01',
      variantId: 'demo-ring-01--yellow-gold--12',
      quantity: 1,
      status: 'available',
      unitPricePaise: 18500000,
      availableQuantity: 10,
    };
    const desires = new Map([[line.variantId, { quantity: 1, line }]]);
    const reconciled = reconcileWithDesires(empty, desires);
    expect(reconciled.lines).toHaveLength(1);
    expect(reconciled.merchandiseSubtotalPaise).toBe(18500000);
  });
});
