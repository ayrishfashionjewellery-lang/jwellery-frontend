import { describe, expect, it } from 'vitest';

import { primaryFulfilmentAction, resolveOrderTracking } from '../commerce/orderJourney.js';

describe('resolveOrderTracking', () => {
  it('prefers server tracking payload', () => {
    const tracking = resolveOrderTracking({
      tracking: {
        stages: [{ id: 'confirmed', label: 'Order Confirmed', state: 'current', at: null }],
        currentStageId: 'confirmed',
        statusMessage: 'Your order has been successfully placed.',
        cancelled: null,
      },
    });
    expect(tracking.currentStageId).toBe('confirmed');
    expect(tracking.stages).toHaveLength(1);
  });

  it('derives shipped as current from fulfilment state', () => {
    const tracking = resolveOrderTracking({
      orderState: 'confirmed',
      fulfilmentState: 'shipped',
      placedAt: '2026-12-16T10:00:00.000Z',
      shipment: {
        preparedAt: '2026-12-16T11:00:00.000Z',
        packedAt: '2026-12-16T12:00:00.000Z',
        shippedAt: '2026-12-16T13:00:00.000Z',
      },
    });
    expect(tracking.currentStageId).toBe('shipped');
    expect(tracking.stages.find((stage) => stage.id === 'packed').state).toBe('completed');
  });
});

describe('primaryFulfilmentAction', () => {
  it('maps confirmed unfulfilled to Start Processing', () => {
    expect(
      primaryFulfilmentAction({ orderState: 'confirmed', fulfilmentState: 'unfulfilled' }),
    ).toEqual({ action: 'prepare', label: 'Start Processing', disabled: false });
  });

  it('disables actions for cancelled orders', () => {
    expect(primaryFulfilmentAction({ orderState: 'cancelled', fulfilmentState: 'processing' })).toEqual(
      { action: null, label: 'Order Cancelled', disabled: true },
    );
  });
});
