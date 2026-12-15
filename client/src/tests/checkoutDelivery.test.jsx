import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fail, installMockApi, ok, SAMPLE_CUSTOMER } from './mockApi.js';
import { renderRoute } from './renderWithRouter.jsx';

const { mapState } = vi.hoisted(() => ({
  mapState: {
    onMoveEnd: () => {},
    api: {
      setView: vi.fn(),
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      destroy: vi.fn(),
    },
  },
}));

vi.mock('../services/map/locationMap.js', () => ({
  mountLocationMap: vi.fn(async (_node, options) => {
    mapState.onMoveEnd = options.onMoveEnd;
    return mapState.api;
  }),
}));

const LINE = {
  productId: 'demo-ring-01',
  variantId: 'demo-ring-01--yellow-gold--12',
  quantity: 1,
  status: 'available',
  unitPricePaise: 18500000,
  availableQuantity: 4,
  display: { name: 'Aurelia Solitaire Ring', slug: 'demo-ring-01', image: null },
  variantDescription: 'Yellow Gold · Ring size 12',
};

function cart() {
  return {
    revision: 1,
    valid: true,
    currency: 'INR',
    merchandiseSubtotalPaise: 18500000,
    lines: [LINE],
  };
}

const QUOTE = ok({
  quote: {
    status: 'incomplete',
    lines: [LINE],
    valid: false,
    blockers: ['PAYMENT_PROVIDER_UNAVAILABLE'],
    totals: {
      merchandiseSubtotalPaise: null,
      shippingPaise: null,
      taxPaise: null,
      discountPaise: null,
      payablePaise: null,
      currency: 'INR',
    },
  },
});

const SAVED = {
  id: 'addr-home',
  fullName: 'Asha Rao',
  mobile: '9876543210',
  line1: '3 Synthetic Road',
  line2: '',
  street: 'MG Road',
  area: 'Shivaji Nagar',
  landmark: 'Near the park',
  city: 'Pune',
  state: 'Maharashtra',
  pinCode: '411001',
  country: 'IN',
  label: 'Home',
  isDefault: true,
  latitude: 18.52,
  longitude: 73.85,
};

function place(query) {
  const street = String(query).includes('FC') ? 'FC Road' : 'MG Road';
  return {
    formattedAddress: `${street}, Pune, Maharashtra — 411001`,
    street,
    city: 'Pune',
    state: 'Maharashtra',
    pinCode: '411001',
    house: '99',
    area: 'Shivaji Nagar',
    landmark: 'College',
    latitude: 18.52,
    longitude: 73.85,
  };
}

function openCheckout(routes) {
  return installMockApi({
    'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
    'GET /me/cart': ok({ cart: cart() }),
    'GET /me/addresses': ok({ addresses: [], revision: 0 }),
    'POST /geocode/search': ({ body }) => ok({ results: [place(body.query)] }),
    'POST /geocode/reverse': fail(503, 'SERVICE_UNAVAILABLE'),
    'POST /checkout/quote': QUOTE,
    ...routes,
  });
}

describe('checkout delivery map', () => {
  let geo;

  beforeEach(() => {
    geo = vi.fn((_success, failure) => {
      failure({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3, POSITION_UNAVAILABLE: 2 });
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: geo },
    });
  });

  it('confirms a searched pin without clobbering manual fields, and does not save it', async () => {
    const api = openCheckout();
    const user = userEvent.setup();
    renderRoute('/checkout');

    expect(await screen.findByTestId('delivery-map')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'OpenStreetMap' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
    expect(geo).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: /Full name/ })).toHaveValue('Test Customer');
    expect(screen.getByRole('textbox', { name: /Email/ })).toHaveValue('test@example.com');

    await user.click(screen.getByRole('button', { name: 'Use my current location' }));
    expect(geo).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('location-permission')).toHaveTextContent('not allowed');

    await user.type(screen.getByRole('textbox', { name: /Landmark/ }), 'Park');
    await user.type(screen.getByRole('combobox', { name: /Search for a city/ }), 'Pune');
    await user.click(await screen.findByRole('option', { name: /MG Road/ }));
    expect(screen.getByRole('textbox', { name: /City/ })).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Confirm Location' }));
    expect(screen.getByRole('textbox', { name: /City/ })).toHaveValue('Pune');
    expect(screen.getByRole('textbox', { name: /Street/ })).toHaveValue('MG Road');
    expect(screen.getByRole('textbox', { name: /House/ })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /Landmark/ })).toHaveValue('Park');

    await user.clear(screen.getByRole('textbox', { name: /City/ }));
    await user.type(screen.getByRole('textbox', { name: /City/ }), 'Nashik');
    await user.clear(screen.getByRole('combobox', { name: /Search for a city/ }));
    await user.type(screen.getByRole('combobox', { name: /Search for a city/ }), 'FC');
    await user.click(await screen.findByRole('option', { name: /FC Road/ }));
    await user.click(screen.getByRole('button', { name: 'Confirm Location' }));
    expect(screen.getByRole('textbox', { name: /City/ })).toHaveValue('Nashik');
    expect(screen.getByRole('textbox', { name: /Street/ })).toHaveValue('FC Road');
    expect(screen.getByRole('textbox', { name: /House/ })).toHaveValue('');

    mapState.onMoveEnd(18.53, 73.84);
    expect(await screen.findByTestId('reverse-error')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /House/ }), '18 Residency');
    await user.selectOptions(screen.getByRole('combobox', { name: /State/ }), 'Maharashtra');
    await user.type(screen.getByRole('textbox', { name: /Mobile number/ }), '9876543210');
    expect(screen.getByRole('textbox', { name: /PIN code/ })).toHaveValue('411001');
    expect(screen.getByRole('checkbox', { name: /Save this address/ })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Continue to Delivery Options' }));
    expect(await screen.findByTestId('delivery-pending')).toHaveTextContent('411001');
    expect(api.callsTo('POST /me/addresses')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('textbox', { name: /House/ })).toHaveValue('18 Residency');
    expect(screen.getByRole('textbox', { name: /City/ })).toHaveValue('Nashik');
    await user.click(screen.getByRole('button', { name: 'Continue to Delivery Options' }));
    await user.click(screen.getByRole('button', { name: 'Continue to Payment' }));
    await user.click(screen.getByRole('button', { name: 'Continue to Review' }));
    expect(screen.getByRole('button', { name: 'Place Order' })).toBeDisabled();
    const quote = api.callsTo('POST /checkout/quote').at(-1).body.deliveryAddress;
    expect(quote).toMatchObject({
      line1: '18 Residency',
      street: 'FC Road',
      city: 'Nashik',
      latitude: 18.52,
      longitude: 73.85,
    });
    expect(quote).not.toHaveProperty('house');
  });

  it('selects the default saved address and saves a new one only when asked', async () => {
    const api = openCheckout({
      'GET /me/addresses': ok({ addresses: [SAVED], revision: 1 }),
      'POST /me/addresses': ok({
        addresses: [{ ...SAVED, id: 'addr-new', line1: '18 Residency', isDefault: false }],
        revision: 2,
      }),
    });
    const user = userEvent.setup();
    renderRoute('/checkout');

    const card = await screen.findByRole('button', { name: /Asha Rao/ });
    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Default address')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /House/ })).toHaveValue('3 Synthetic Road');
    expect(screen.getByRole('textbox', { name: /Email/ })).toHaveValue('test@example.com');
    expect(screen.queryByRole('checkbox', { name: /Save this address/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit address: 3 Synthetic Road' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /House/ })).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Add New Address' }));
    expect(screen.getByRole('textbox', { name: /House/ })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /Email/ })).toHaveValue('test@example.com');
    const save = screen.getByRole('checkbox', { name: /Save this address/ });
    expect(save).not.toBeChecked();

    await user.type(screen.getByRole('textbox', { name: /House/ }), '18 Residency');
    await user.type(screen.getByRole('textbox', { name: /City/ }), 'Pune');
    await user.selectOptions(screen.getByRole('combobox', { name: /State/ }), 'Maharashtra');
    await user.type(screen.getByRole('textbox', { name: /PIN code/ }), '411001');
    await user.click(screen.getByRole('button', { name: 'Continue to Delivery Options' }));
    expect(await screen.findByTestId('delivery-pending')).toBeInTheDocument();
    expect(api.callsTo('POST /me/addresses')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(await screen.findByRole('checkbox', { name: /Save this address/ }));
    await user.click(screen.getByRole('button', { name: 'Continue to Delivery Options' }));
    await screen.findByTestId('delivery-pending');
    expect(api.callsTo('POST /me/addresses')).toHaveLength(1);
    const body = api.callsTo('POST /me/addresses')[0].body;
    expect(body).toMatchObject({ line1: '18 Residency', city: 'Pune', pinCode: '411001' });
    expect(body).not.toHaveProperty('email');
    expect(body).not.toHaveProperty('latitude');
    expect(api.calls.map((call) => call.path)).not.toContain('/me/profile');
  });
});
