import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import DeliveryAddressEditor from '../components/address/DeliveryAddressEditor.jsx';
import { COUNTRY } from '../services/checkout';


const blank = {
  fullName: '',
  mobile: '',
  house: '',
  street: '',
  area: '',
  landmark: '',
  city: '',
  state: '',
  pinCode: '',
  country: COUNTRY.code,
  label: 'Home',
  isDefault: false,
  latitude: '',
  longitude: '',
  located: false,
};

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

function renderEditor(services, map, onSubmit = vi.fn()) {
  render(
    <DeliveryAddressEditor
      initial={blank}
      submitLabel="Save Address"
      onCancel={vi.fn()}
      onSubmit={onSubmit}
      mapMount={map.mapMount}
      services={services}
    />,
  );
  return onSubmit;
}

describe('delivery address map', () => {
  it('does not request the current location until the customer asks, and explains a denial', async () => {
    const getCurrentPosition = vi.fn(() => Promise.reject({ code: 'PERMISSION_DENIED', message: 'Location access was not allowed. You can still move the map or enter the address.' }));
    const user = userEvent.setup();
    const map = mapDouble();
    renderEditor(
      { getCurrentPosition, searchLocations: vi.fn(), reverseGeocode: vi.fn() },
      map,
    );
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Use my current location' }));
    expect(await screen.findByTestId('location-permission')).toHaveTextContent('not allowed');
  });

  it('searches, moves the pin, and does not overwrite a field the customer edited', async () => {
    const searchLocations = vi.fn(async () => [
      {
        formattedAddress: 'MG Road, Pune, Maharashtra — 411001',
        street: 'MG Road',
        city: 'Pune',
        state: 'Maharashtra',
        pinCode: '411001',
        house: '',
        area: 'Shivaji Nagar',
        landmark: '',
        latitude: 18.52,
        longitude: 73.85,
      },
    ]);
    const reverseGeocode = vi.fn(async () => ({
      formattedAddress: 'FC Road, Pune',
      street: 'FC Road',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '411004',
      house: '12',
      area: 'Deccan',
      landmark: 'College',
      latitude: 18.53,
      longitude: 73.84,
    }));
    const user = userEvent.setup();
    const map = mapDouble();
    renderEditor({ getCurrentPosition: vi.fn(), searchLocations, reverseGeocode }, map);
    await user.type(screen.getByRole('combobox', { name: /Search for a city/ }), 'Pune');
    await user.click(await screen.findByRole('option', { name: /MG Road/ }));
    expect(map.api.setView).toHaveBeenCalledWith(18.52, 73.85, 16);
    await user.click(screen.getByRole('button', { name: 'Use this location' }));
    expect(screen.getByRole('textbox', { name: /City/ })).toHaveValue('Pune');
    await user.clear(screen.getByRole('textbox', { name: /City/ }));
    await user.type(screen.getByRole('textbox', { name: /City/ }), 'Nashik');
    map.move(18.53, 73.84);
    await waitFor(() =>
      expect(screen.getByTestId('location-preview')).toHaveTextContent('FC Road'),
    );
    await user.click(screen.getByRole('button', { name: 'Use this location' }));
    expect(screen.getByRole('textbox', { name: /City/ })).toHaveValue('Nashik');
    expect(screen.getByRole('textbox', { name: /Street/ })).toHaveValue('FC Road');
  });

  it('keeps manual entry available when reverse geocoding fails and validates before saving', async () => {
    const reverseGeocode = vi.fn(async () => {
      throw new Error('offline');
    });
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const map = mapDouble();
    renderEditor(
      { getCurrentPosition: vi.fn(), searchLocations: vi.fn(async () => []), reverseGeocode },
      map,
      onSubmit,
    );
    await waitFor(() => expect(map.mapMount).toHaveBeenCalled());
    map.move(19.07, 72.87);
    expect(await screen.findByTestId('reverse-error')).toHaveTextContent('lookup failed');
    await user.click(screen.getByRole('button', { name: 'Save Address' }));
    expect(screen.getByTestId('error-summary')).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: /Full name/ }), 'A Customer');
    await user.type(screen.getByRole('textbox', { name: /Mobile/ }), '9876543210');
    await user.type(screen.getByRole('textbox', { name: /House/ }), '4 Sea Face');
    await user.type(screen.getByRole('textbox', { name: /City/ }), 'Mumbai');
    await user.selectOptions(screen.getByRole('combobox', { name: /^State/ }), 'Maharashtra');
    await user.type(screen.getByRole('textbox', { name: /PIN code/ }), '400001');
    await user.click(screen.getByRole('checkbox', { name: /confirm this is the delivery address/i }));
    await user.click(screen.getByRole('button', { name: 'Save Address' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      fullName: 'A Customer',
      line1: '4 Sea Face',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400001',
      country: 'IN',
      label: 'Home',
    });
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('latitude');
  });
});
