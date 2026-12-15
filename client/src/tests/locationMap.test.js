import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountLocationMap } from '../services/map/locationMap.js';

const { map } = vi.hoisted(() => ({
  map: {
    on: vi.fn(),
    off: vi.fn(),
    remove: vi.fn(),
    getCenter: vi.fn(() => ({ lat: 18.5, lng: 73.8 })),
    setView: vi.fn(),
    invalidateSize: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
  },
}));

vi.mock('leaflet', () => ({
  default: {
    map: vi.fn(() => map),
    tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
  },
}));

describe('location map', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('resizes with the window, ignores a search move, and reports a drag', async () => {
    const onMoveEnd = vi.fn();
    const node = document.createElement('div');
    const api = await mountLocationMap(node, {
      latitude: 18.5,
      longitude: 73.8,
      zoom: 16,
      onMoveEnd,
    });
    window.dispatchEvent(new Event('resize'));
    expect(map.invalidateSize).toHaveBeenCalled();

    const moveEnd = map.on.mock.calls.find(([event]) => event === 'moveend')[1];
    api.setView(12, 77, 16);
    moveEnd();
    expect(onMoveEnd).not.toHaveBeenCalled();

    const dragStart = map.on.mock.calls.find(([event]) => event === 'dragstart')[1];
    dragStart();
    moveEnd();
    expect(onMoveEnd).toHaveBeenCalledWith(18.5, 73.8);

    api.destroy();
    map.invalidateSize.mockClear();
    window.dispatchEvent(new Event('resize'));
    expect(map.invalidateSize).not.toHaveBeenCalled();
    expect(map.remove).toHaveBeenCalled();
  });
});
