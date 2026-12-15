import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import LocationPicker from '../components/address/LocationPicker.jsx';

function mapDouble() {
  let onMoveEnd = () => {};
  const api = {
    setView: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    destroy: vi.fn(),
  };
  const mapMount = vi.fn(async (_node, options) => {
    onMoveEnd = options.onMoveEnd;
    return api;
  });
  return {
    api,
    mapMount,
    move(latitude, longitude) {
      onMoveEnd(latitude, longitude);
    },
  };
}

function renderPicker({ services, map, onUseLocation = vi.fn(), moveDebounceMs = 0 }) {
  render(
    <LocationPicker
      services={services}
      mapMount={map.mapMount}
      onUseLocation={onUseLocation}
      confirmLabel="Confirm Location"
      moveDebounceMs={moveDebounceMs}
    />,
  );
  return onUseLocation;
}

describe('location picker lookups', () => {
  it('warns when the current location is inaccurate and still does not ask on load', async () => {
    const getCurrentPosition = vi.fn(async () => ({
      latitude: 18.52,
      longitude: 73.85,
      accuracy: 180,
    }));
    const reverseGeocode = vi.fn(async () => ({
      formattedAddress: 'FC Road, Pune',
      street: 'FC Road',
      city: 'Pune',
      state: 'Maharashtra',
      pinCode: '411001',
      latitude: 18.52,
      longitude: 73.85,
    }));
    const user = userEvent.setup();
    const map = mapDouble();
    renderPicker({
      services: { getCurrentPosition, searchLocations: vi.fn(), reverseGeocode },
      map,
    });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Use my current location' }));
    expect(await screen.findByTestId('location-accuracy')).toHaveTextContent('confirm the pin');
    expect(map.api.setView).toHaveBeenCalledWith(18.52, 73.85, 17);
    expect(await screen.findByTestId('location-preview')).toHaveTextContent('FC Road');
  });

  it('keeps the newest pin when an older lookup resolves later', async () => {
    let older;
    let newer;
    const reverseGeocode = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => {
        older = resolve;
      }))
      .mockImplementationOnce(() => new Promise((resolve) => {
        newer = resolve;
      }));
    const map = mapDouble();
    renderPicker({
      services: { getCurrentPosition: vi.fn(), searchLocations: vi.fn(), reverseGeocode },
      map,
    });
    await waitFor(() => expect(map.mapMount).toHaveBeenCalled());
    map.move(18.5, 73.8);
    await waitFor(() => expect(reverseGeocode).toHaveBeenCalledTimes(1));
    map.move(19.1, 72.8);
    await waitFor(() => expect(reverseGeocode).toHaveBeenCalledTimes(2));
    newer({
      formattedAddress: 'Marine Drive',
      street: 'Marine Drive',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400020',
      latitude: 19.1,
      longitude: 72.8,
    });
    older({
      formattedAddress: 'FC Road',
      street: 'FC Road',
      city: 'Pune',
      state: 'Maharashtra',
      pinCode: '411004',
      latitude: 18.5,
      longitude: 73.8,
    });
    expect(await screen.findByTestId('location-preview')).toHaveTextContent('Marine Drive');
    expect(screen.getByTestId('location-preview')).not.toHaveTextContent('FC Road');
  });

  it('confirms the lookup that is still in flight, not the previous pin', async () => {
    let release;
    const reverseGeocode = vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const map = mapDouble();
    const onUseLocation = renderPicker({
      services: { getCurrentPosition: vi.fn(), searchLocations: vi.fn(), reverseGeocode },
      map,
    });
    await waitFor(() => expect(map.mapMount).toHaveBeenCalled());
    map.move(18.52, 73.85);
    await waitFor(() => expect(typeof release).toBe('function'));
    const confirming = userEvent.setup().click(screen.getByRole('button', { name: 'Confirm Location' }));
    release({
      formattedAddress: 'Held Road, Pune — 411001',
      street: 'Held Road',
      city: 'Pune',
      state: 'Maharashtra',
      pinCode: '411001',
      house: '4',
      latitude: 18.52,
      longitude: 73.85,
    });
    await confirming;
    await waitFor(() => expect(onUseLocation).toHaveBeenCalled());
    expect(onUseLocation.mock.calls.at(-1)[0]).toMatchObject({
      street: 'Held Road',
      house: '4',
      city: 'Pune',
      pinCode: '411001',
    });
  });
});
