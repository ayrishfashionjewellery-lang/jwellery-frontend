import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/map/locationMap.js', () => ({
  mountLocationMap: vi.fn(async () => ({
    setView: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    destroy: vi.fn(),
  })),
}));

import { CheckoutQuote } from '../components/checkout';
import { commerceApi, normalizeCart, normalizeQuote } from '../services/commerce/commerceApi.js';
import {
  applyBagAcknowledgements,
  applyWishlistAcknowledgements,
  describeMerge,
  MERGE_RECORD_KEY,
} from '../services/commerce/guestMerge.js';
import { createHttpClient } from '../services/http';
import { BAG_STORAGE_KEY, parseStoredBag, serializeBag } from '../state/bagStore.js';
import { formatPrice } from '../utils/formatPrice.js';

import { EMPTY_CART, fail, installMockApi, ok, SAMPLE_CUSTOMER } from './mockApi.js';
import { renderRoute } from './renderWithRouter.jsx';

/**
 * Phase 19C customer commerce — MOCKED API (unit tests only). Live backend verification is in
 * `e2e-live/commerce.live.spec.js`.
 */
const RING = { productId: 'demo-ring-01', variantId: 'demo-ring-01--yellow-gold--12' };
const STUDS = { productId: 'demo-earrings-01', variantId: 'demo-earrings-01--white-gold' };

const serverLine = (line, overrides = {}) => ({
  ...line,
  quantity: 1,
  status: 'available',
  unitPricePaise: 123450,
  availableQuantity: 10,
  ...overrides,
});
const cart = (lines, overrides = {}) => ({
  ...EMPTY_CART,
  revision: 3,
  lines,
  merchandiseSubtotalPaise: lines
    .filter((line) => line.status === 'available')
    .reduce((sum, line) => sum + line.unitPricePaise * line.quantity, 0),
  ...overrides,
});
const storeGuestBag = (lines) =>
  window.localStorage.setItem(
    BAG_STORAGE_KEY,
    serializeBag(lines.map((line) => ({ options: {}, addedAt: 1, quantity: 1, ...line }))),
  );

describe('money and contract normalisation', () => {
  it('formats exact paise without rounding and whole rupees without decimals', () => {
    expect(formatPrice(220000)).toBe('₹2,200');
    expect(formatPrice(129950)).toBe('₹1,299.50');
  });

  it('keeps unknown totals null (never zero) and never treats a quote as payable', () => {
    const quote = normalizeQuote({
      status: 'incomplete',
      lines: [serverLine(RING)],
      valid: true,
      blockers: ['SHIPPING_POLICY_PENDING', 'TAX_POLICY_PENDING'],
      totals: {
        merchandiseSubtotalPaise: 123450,
        shippingPaise: null,
        taxPaise: null,
        discountPaise: null,
        payablePaise: null,
        currency: 'INR',
      },
    });
    expect(quote.totals.shippingPaise).toBeNull();
    expect(quote.totals.payablePaise).toBeNull();
    expect(quote.payable).toBe(false);
  });

  it('drops malformed cart lines and marks the cart invalid', () => {
    const data = normalizeCart(cart([serverLine(RING), { productId: '../x', quantity: 1 }]));
    expect(data.lines).toHaveLength(1);
    expect(data.valid).toBe(false);
  });

  it('only forwards the allow-listed Idempotency-Key header', async () => {
    const api = installMockApi({ 'GET /x': ok({}) });
    const client = createHttpClient({ baseUrl: '/api/v1' });
    await client.get('/x', {
      headers: { 'Idempotency-Key': 'key-12345', Authorization: 'Bearer t', Cookie: 'a=b' },
    });
    expect(api.calls[0].headers).toMatchObject({ 'Idempotency-Key': 'key-12345' });
    expect(api.calls[0].headers).not.toHaveProperty('Authorization');
    expect(api.calls[0].headers).not.toHaveProperty('Cookie');
  });

  it('sends identity and quantity only, PUT for saves and the merge key as a header', async () => {
    const api = installMockApi({
      'POST /me/cart/merge': ok({ cart: { ...cart([]), acknowledgements: [] } }),
      'PUT /me/wishlist/items/demo-ring-01': ok({ wishlist: { revision: 1, items: [] } }),
    });
    await commerceApi.mergeCart(
      [{ ...RING, quantity: 2, options: { metal: 'x' }, addedAt: 5, unitPrice: 1 }],
      'bag:abc-12345',
    );
    await commerceApi.saveProduct('demo-ring-01');
    const merge = api.callsTo('POST /me/cart/merge')[0];
    expect(merge.body).toEqual({ lines: [{ ...RING, quantity: 2 }] });
    expect(merge.headers['Idempotency-Key']).toBe('bag:abc-12345');
    expect(api.callsTo('PUT /me/wishlist/items/demo-ring-01')).toHaveLength(1);
  });
});

describe('guest merge acknowledgements', () => {
  const guest = [
    { ...RING, quantity: 3, options: {}, addedAt: 1 },
    { ...STUDS, quantity: 1, options: {}, addedAt: 1 },
  ];
  const sent = guest.map(({ productId, variantId, quantity }) => ({
    productId,
    variantId,
    quantity,
  }));

  it('subtracts only accepted quantity and keeps rejected lines', () => {
    const { remaining, outcomes } = applyBagAcknowledgements(guest, sent, [
      {
        ...RING,
        requestedQuantity: 3,
        acceptedQuantity: 2,
        status: 'adjusted',
        reason: 'stock-limit',
      },
      {
        ...STUDS,
        requestedQuantity: 1,
        acceptedQuantity: 0,
        status: 'rejected',
        reason: 'unavailable',
      },
    ]);
    expect(remaining).toEqual([{ ...guest[0], quantity: 1 }, guest[1]]);
    expect(describeMerge({ bagOutcomes: outcomes })).toMatch(/could not be added/);
  });

  it('keeps a guest line that changed while the merge was in flight', () => {
    const changed = [{ ...guest[0], quantity: 5 }, guest[1]];
    const { remaining } = applyBagAcknowledgements(changed, sent, [
      { ...RING, acceptedQuantity: 3, status: 'accepted' },
      { ...STUDS, acceptedQuantity: 1, status: 'accepted' },
    ]);
    expect(remaining).toEqual([{ ...guest[0], quantity: 5 }]);
  });

  it('removes confirmed wishlist saves and keeps rejected ones', () => {
    const { remaining, rejected } = applyWishlistAcknowledgements(
      ['a1', 'b2', 'c3'],
      ['a1', 'b2', 'c3'],
      [
        { productId: 'a1', status: 'accepted' },
        { productId: 'b2', status: 'already-present' },
        { productId: 'c3', status: 'rejected', reason: 'archived' },
      ],
    );
    expect(remaining).toEqual(['c3']);
    expect(rejected).toHaveLength(1);
  });
});

describe('account bag (MOCKED api)', () => {
  it('shows the server bag and server prices, never the device bag', async () => {
    storeGuestBag([STUDS]);
    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/cart': ok({ cart: cart([serverLine(RING, { quantity: 2 })]) }),
    });
    renderRoute('/bag');
    const lines = await screen.findAllByTestId('bag-line');
    expect(lines).toHaveLength(1);
    expect(screen.getByTestId('bag-subtotal')).toHaveTextContent('₹2,469');
    expect(screen.getByText(/Prices checked with your account bag/)).toBeInTheDocument();
    // The device bag is untouched while signed in.
    expect(parseStoredBag(window.localStorage.getItem(BAG_STORAGE_KEY))).toHaveLength(1);
  });

  it('shows an outage as an error with retry, never as an empty bag', async () => {
    const api = installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/cart': fail(503, 'SERVICE_UNAVAILABLE'),
    });
    const user = userEvent.setup();
    renderRoute('/bag');
    expect(await screen.findByTestId('account-bag-error')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-bag')).not.toBeInTheDocument();
    api.set('GET /me/cart', ok({ cart: cart([serverLine(RING)]) }));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByTestId('bag-line')).toHaveLength(1);
  });

  it('changes quantity only after the server acknowledges it', async () => {
    const api = installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/cart': ok({ cart: cart([serverLine(RING)]) }),
      [`PATCH /me/cart/items/${RING.variantId}`]: fail(409, 'COMMERCE_CONFLICT'),
    });
    const user = userEvent.setup();
    renderRoute('/bag');
    await screen.findAllByTestId('bag-line');
    await user.click(screen.getByRole('button', { name: /Increase quantity/ }));
    await waitFor(() =>
      expect(api.callsTo(`PATCH /me/cart/items/${RING.variantId}`)).toHaveLength(1),
    );
    expect(api.callsTo(`PATCH /me/cart/items/${RING.variantId}`)[0].body).toEqual({ quantity: 2 });
    expect(await screen.findByText(/no longer available/)).toBeInTheDocument();
    expect(screen.getByTestId('bag-subtotal')).toHaveTextContent('₹1,234.50');
  });

  it('labels a quantity the server can no longer supply', async () => {
    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/cart': ok({
        cart: cart(
          [serverLine(RING, { quantity: 4, status: 'quantity-unavailable', availableQuantity: 2 })],
          {
            valid: false,
          },
        ),
      }),
    });
    renderRoute('/bag');
    expect(await screen.findByTestId('bag-line-stock')).toHaveTextContent('Only 2 available');
    expect(screen.getByRole('button', { name: 'Reduce to 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Proceed to Checkout' })).toBeDisabled();
  });
});

describe('retry-safe merge after sign-in (MOCKED api)', () => {
  async function signIn(user) {
    await user.type(await screen.findByRole('textbox', { name: /Email/ }), 'test@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'any-existing-password');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
  }

  it('retries an ambiguous failure with the same key and clears only acknowledged lines', async () => {
    storeGuestBag([{ ...RING, quantity: 2 }, STUDS]);
    let attempts = 0;
    const api = installMockApi({
      'POST /auth/login': ok({ customer: SAMPLE_CUSTOMER }),
      'POST /me/cart/merge': () => {
        attempts += 1;
        if (attempts === 1) throw new TypeError('network down');
        return ok({
          cart: {
            ...cart([serverLine(RING, { quantity: 2 })]),
            acknowledgements: [
              {
                ...RING,
                requestedQuantity: 2,
                acceptedQuantity: 2,
                status: 'accepted',
                reason: null,
              },
              {
                ...STUDS,
                requestedQuantity: 1,
                acceptedQuantity: 0,
                status: 'rejected',
                reason: 'unavailable',
              },
            ],
          },
        });
      },
    });
    const user = userEvent.setup();
    renderRoute('/account/sign-in');
    await signIn(user);
    await waitFor(() => expect(api.callsTo('POST /me/cart/merge')).toHaveLength(2), {
      timeout: 3000,
    });
    const [first, second] = api.callsTo('POST /me/cart/merge');
    expect(second.headers['Idempotency-Key']).toBe(first.headers['Idempotency-Key']);
    expect(second.body).toEqual(first.body);
    await waitFor(() =>
      expect(parseStoredBag(window.localStorage.getItem(BAG_STORAGE_KEY))).toEqual([
        expect.objectContaining({ variantId: STUDS.variantId, quantity: 1 }),
      ]),
    );
    expect(window.sessionStorage.getItem(MERGE_RECORD_KEY)).toBeNull();
  });

  it('keeps the device bag untouched when the merge is refused', async () => {
    storeGuestBag([RING]);
    const api = installMockApi({
      'POST /auth/login': ok({ customer: SAMPLE_CUSTOMER }),
      'POST /me/cart/merge': fail(409, 'COMMERCE_CONFLICT'),
    });
    const user = userEvent.setup();
    renderRoute('/account/sign-in');
    await signIn(user);
    await waitFor(() => expect(api.callsTo('POST /me/cart/merge')).toHaveLength(1));
    expect(parseStoredBag(window.localStorage.getItem(BAG_STORAGE_KEY))).toHaveLength(1);
  });

  it('never merges on a plain session restore', async () => {
    storeGuestBag([RING]);
    const api = installMockApi({ 'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }) });
    renderRoute('/bag');
    await screen.findByTestId('bag-page');
    await waitFor(() => expect(api.callsTo('GET /me/cart')).toHaveLength(1));
    expect(api.callsTo('POST /me/cart/merge')).toHaveLength(0);
  });
});

describe('checkout validation display', () => {
  const ready = (quote) => ({ status: 'ready', quote: normalizeQuote(quote), retry: () => {} });
  const items = [{ key: RING.variantId, name: 'Ring', summary: '', unitPrice: 100000 }];

  it('shows unknown amounts as not calculated, price changes and blockers', () => {
    render(
      <CheckoutQuote
        items={items}
        state={ready({
          status: 'incomplete',
          lines: [serverLine(RING)],
          valid: true,
          blockers: [
            'SHIPPING_POLICY_PENDING',
            'TAX_POLICY_PENDING',
            'PAYMENT_PROVIDER_UNAVAILABLE',
          ],
          totals: {
            merchandiseSubtotalPaise: 123450,
            shippingPaise: null,
            taxPaise: null,
            discountPaise: null,
            payablePaise: null,
            currency: 'INR',
          },
        })}
      />,
    );
    expect(screen.getByTestId('quote-subtotal')).toHaveTextContent('₹1,234.50');
    for (const id of ['quote-shipping', 'quote-tax', 'quote-payable']) {
      expect(screen.getByTestId(id)).toHaveTextContent('Not yet calculated');
    }
    expect(screen.getByTestId('quote-price-changes')).toHaveTextContent(
      'price changed from ₹1,000 to ₹1,234.50',
    );
    expect(within(screen.getByTestId('quote-blockers')).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByText(/₹0/)).not.toBeInTheDocument();
  });

  it('shows a failed check as an error with retry', () => {
    render(
      <CheckoutQuote
        items={items}
        state={{ status: 'error', error: new Error('x'), retry: () => {} }}
      />,
    );
    expect(screen.getByTestId('quote-error')).toBeInTheDocument();
  });
});

describe('saved addresses (MOCKED api)', () => {
  const address = {
    id: '6f9619ff-8b86-4d01-b42d-00cf4fc964ff',
    fullName: 'Test Customer',
    mobile: '+919876543210',
    line1: '1 Test Street',
    line2: null,
    city: 'Bengaluru',
    state: 'Karnataka',
    pinCode: '560001',
    country: 'IN',
    isDefault: true,
  };

  it('lists, adds and keeps addresses out of browser storage', async () => {
    const api = installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/addresses': ok({ addresses: [], revision: 0 }),
      'POST /me/addresses': ok({ addresses: [address], revision: 1 }, 201),
    });
    const user = userEvent.setup();
    renderRoute('/account/addresses');
    expect(await screen.findByTestId('addresses-empty')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add an Address' }));
    const name = screen.getByRole('textbox', { name: /Full name/ });
    await user.clear(name);
    await user.type(name, 'Test Customer');
    await user.type(screen.getByRole('textbox', { name: /Mobile/ }), '98765 43210');
    await user.type(screen.getByRole('textbox', { name: /House \/ Flat \/ Building/ }), '1 Test Street');
    await user.type(screen.getByRole('textbox', { name: /City/ }), 'Bengaluru');
    await user.selectOptions(screen.getByRole('combobox', { name: /^State/ }), 'Karnataka');
    await user.type(screen.getByRole('textbox', { name: /PIN code/ }), '560001');
    await user.click(screen.getByRole('checkbox', { name: /confirm this is the delivery address/i }));
    await user.click(screen.getByRole('button', { name: 'Save Address' }));
    expect(await screen.findByTestId('address-card')).toHaveTextContent('Default address');
    expect(api.callsTo('POST /me/addresses')[0].body).toEqual({
      fullName: 'Test Customer',
      mobile: '9876543210',
      line1: '1 Test Street',
      line2: null,
      street: null,
      area: null,
      landmark: null,
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560001',
      country: 'IN',
      label: 'Home',
    });
    const stored = JSON.stringify({ ...window.localStorage, ...window.sessionStorage });
    expect(stored).not.toMatch(/Test Street|560001/);
  });

  it('shows a failed read as an error, not as no addresses', async () => {
    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/addresses': fail(503, 'SERVICE_UNAVAILABLE'),
    });
    renderRoute('/account/addresses');
    expect(await screen.findByTestId('addresses-error')).toBeInTheDocument();
    expect(screen.queryByTestId('addresses-empty')).not.toBeInTheDocument();
  });
});

describe('session restore', () => {
  it('shows the bag as loading, not empty, until the session is known', async () => {
    let release;
    const session = new Promise((resolve) => {
      release = resolve;
    });
    installMockApi({
      'GET /auth/session': async () => {
        await session;
        return ok({ customer: SAMPLE_CUSTOMER });
      },
      'GET /me/cart': ok({ cart: cart([serverLine(RING)]) }),
    });
    renderRoute('/bag');
    expect(await screen.findByTestId('account-bag-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-bag')).not.toBeInTheDocument();
    release();
    expect(await screen.findAllByTestId('bag-line')).toHaveLength(1);
  });
});
