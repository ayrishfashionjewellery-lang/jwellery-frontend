import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useAccountResource } from '../hooks/useAccountResource.js';

it.each(['success', 'failure'])(
  'does not overwrite a newer mutation with a late read %s',
  async (outcome) => {
    let finish;
    const load = vi.fn(
      () =>
        new Promise((resolve, reject) => {
          finish =
            outcome === 'success'
              ? () => resolve({ revision: 1, items: [] })
              : () => reject(new Error('Earlier read failed'));
        }),
    );
    const newer = { revision: 2, items: ['updated fixture'] };
    const { result } = renderHook(() => useAccountResource('fixture-owner', load));
    await act(async () => result.current.mutate(async () => newer));
    expect(result.current.data).toEqual(newer);
    await act(async () => finish());
    expect(result.current.status).toBe('ready');
    expect(result.current.data).toEqual(newer);
  },
);
