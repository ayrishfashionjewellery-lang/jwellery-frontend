import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { authApi } from '../services/account';
import {
  ADDRESS_FIELDS,
  buildOrderRequest,
  CONTACT_FIELDS,
  emptyValues,
  getDeliveryOptions,
  normalizeMobile,
  schemaFor,
  validateValues,
  validators,
} from '../services/checkout';
import { BAG_STORAGE_KEY } from '../state/bagStore.js';

import { fail, installMockApi, ok, SAMPLE_CUSTOMER } from './mockApi.js';
import { renderRoute } from './renderWithRouter.jsx';

const RING = {
  productId: 'demo-ring-01',
  variantId: 'demo-ring-01--yellow-gold--12',
  options: { metal: 'yellow-gold', size: '12' },
};
const PERSONAL = ['Test Customer', 'test@example.com', '9876543210', '12 Test Street', '560001'];

function accountCart(lines, overrides = {}) {
  return {
    revision: 1,
    valid: true,
    currency: 'INR',
    merchandiseSubtotalPaise: lines.reduce(
      (sum, line) => sum + (line.unitPricePaise ?? 0) * line.quantity,
      0,
    ),
    lines,
    ...overrides,
  };
}

const READY_LINE = {
  productId: RING.productId,
  variantId: RING.variantId,
  quantity: 1,
  status: 'available',
  unitPricePaise: 18500000,
  availableQuantity: 4,
  display: { name: 'Aurelia Solitaire Ring', slug: 'demo-ring-01', image: null },
  variantDescription: 'Yellow Gold · Ring size 12',
};

function openSignedInCheckout(cart = accountCart([READY_LINE])) {
  installMockApi({
    'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
    'GET /me/cart': ok({ cart }),
    'GET /me/addresses': ok({ addresses: [], revision: 0 }),
    'POST /checkout/quote': ok({
      quote: {
        status: 'incomplete',
        lines: cart.lines ?? [],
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
    }),
  });
}

function webStorageText() {
  const all = [];
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (let i = 0; i < store.length; i += 1) all.push(store.getItem(store.key(i)));
  }
  return all.join('\n');
}

async function fillDetails(user) {
  const manual = screen.queryByRole('button', { name: 'Enter address manually' });
  if (manual) await user.click(manual);
  await user.type(screen.getByRole('textbox', { name: /Mobile number/ }), '+91 98765 43210');
  await user.type(screen.getByRole('textbox', { name: /House/ }), '12 Test Street');
  await user.type(screen.getByRole('textbox', { name: /City/ }), 'Bengaluru');
  await user.selectOptions(screen.getByRole('combobox', { name: /State/ }), 'Karnataka');
  await user.type(screen.getByRole('textbox', { name: /PIN code/ }), '560001');
}

describe('checkout validation services', () => {
  it('validates email, Indian mobile and PIN formats', () => {
    expect(validators.email('a@b.co')).toBe('');
    expect(validators.email('a@b')).not.toBe('');
    for (const ok of ['9876543210', '+91 98765 43210', '098765-43210', '919876543210']) {
      expect(validators.mobile(ok)).toBe('');
    }
    for (const bad of ['12345', '5876543210', '98765432101', 'abcdefghij']) {
      expect(validators.mobile(bad)).not.toBe('');
    }
    expect(normalizeMobile('+91 98765 43210')).toBe('9876543210');
    expect(validators.pinCode('560001')).toBe('');
    for (const bad of ['060001', '56001', '5600011', 'abcdef']) {
      expect(validators.pinCode(bad)).not.toBe('');
    }
    expect(validators.newPassword('short')).toMatch(/at least 15/);
    expect(validators.newPassword('long enough pass')).toBe('');
  });

  it('reports every missing required field and accepts a complete address', () => {
    const fields = [...CONTACT_FIELDS, ...ADDRESS_FIELDS];
    const errors = validateValues(emptyValues(fields), schemaFor(fields));
    expect(Object.keys(errors)).toEqual([
      'fullName',
      'email',
      'mobile',
      'line1',
      'city',
      'state',
      'pinCode',
    ]);
    const complete = {
      ...emptyValues(fields),
      fullName: 'A Customer',
      email: 'a@example.com',
      mobile: '9876543210',
      line1: '1 Street',
      city: 'Pune',
      state: 'Maharashtra',
      pinCode: '411001',
    };
    expect(validateValues(complete, schemaFor(fields))).toEqual({});
    expect(validateValues({ ...complete, state: 'Atlantis' }, schemaFor(fields)).state).toBe(
      'Select your state.',
    );
  });

  it('has no delivery options configured and builds a price-free order request', () => {
    expect(getDeliveryOptions({})).toEqual({ status: 'not-configured', options: [] });
    const request = buildOrderRequest({
      lines: [{ ...RING, quantity: 2, addedAt: 1 }],
      contact: { fullName: ' A ', email: 'A@Example.com', mobile: '+91 98765 43210' },
      address: {
        line1: '1 Street',
        line2: '',
        city: 'Pune',
        state: 'Maharashtra',
        pinCode: '411001',
        country: 'IN',
      },
    });
    expect(request.lines).toEqual([
      { productId: 'demo-ring-01', variantId: 'demo-ring-01--yellow-gold--12', quantity: 2 },
    ]);
    expect(request.contact).toEqual({
      fullName: 'A',
      email: 'a@example.com',
      mobile: '9876543210',
    });
    expect(request.deliveryAddress.line2).toBeNull();
    expect(request.deliveryAddress).not.toHaveProperty('latitude');
    const located = buildOrderRequest({
      lines: [{ ...RING, quantity: 1, addedAt: 1 }],
      contact: { fullName: 'A', email: 'a@example.com', mobile: '9876543210' },
      address: {
        house: '12',
        street: 'MG Road',
        area: 'Camp',
        landmark: 'Temple',
        city: 'Pune',
        state: 'Maharashtra',
        pinCode: '411001',
        country: 'IN',
        latitude: 18.5,
        longitude: 73.8,
        located: true,
      },
    });
    expect(located.deliveryAddress).toMatchObject({
      line1: '12',
      line2: 'MG Road',
      street: 'MG Road',
      area: 'Camp',
      landmark: 'Temple',
      latitude: 18.5,
      longitude: 73.8,
    });
    expect(JSON.stringify(request)).not.toMatch(/price|total|card|cvv/i);
  });

  it('auth API calls send only explicit fields with same-origin credentials (MOCKED)', async () => {
    const api = installMockApi({ 'POST /auth/register': ok({ accepted: true }, 202) });
    await authApi.register({
      fullName: 'Test Customer',
      email: 'test@example.com',
      password: 'a long enough password',
      role: 'admin',
    });
    const [call] = api.callsTo('POST /auth/register');
    expect(Object.keys(call.body).sort()).toEqual(['email', 'fullName', 'password']);
    expect(call.credentials).toBe('same-origin');
  });
});

describe('checkout page', () => {
  it('blocks an empty bag with recovery links', async () => {
    openSignedInCheckout(accountCart([]));
    renderRoute('/checkout');
    const blocked = await screen.findByTestId('checkout-blocked');
    expect(blocked).toHaveTextContent('Your bag is empty');
    expect(within(blocked).getByRole('link', { name: 'Continue Shopping' })).toHaveAttribute(
      'href',
      '/shop',
    );
  });

  it('blocks a bag with unavailable pieces and links back to the bag', async () => {
    openSignedInCheckout(
      accountCart(
        [
          {
            ...READY_LINE,
            status: 'unavailable',
            unitPricePaise: null,
            availableQuantity: 0,
          },
        ],
        { valid: false, merchandiseSubtotalPaise: null },
      ),
    );
    renderRoute('/checkout');
    const blocked = await screen.findByTestId('checkout-blocked');
    expect(within(blocked).getByRole('link', { name: 'Review Your Bag' })).toHaveAttribute(
      'href',
      '/bag',
    );
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('validates, keeps values across steps, reviews, and never places an order', async () => {
    const user = userEvent.setup();
    const logSpy = vi.spyOn(console, 'log');
    openSignedInCheckout();
    renderRoute('/checkout');
    await screen.findByRole('heading', { level: 1, name: 'Checkout' });
    expect(screen.getByRole('navigation', { name: 'Checkout steps' })).toBeInTheDocument();
    const steps = screen.getByRole('navigation', { name: 'Checkout steps' });
    expect(within(steps).getByText('Contact & delivery').closest('[aria-current]')).toHaveAttribute(
      'aria-current',
      'step',
    );
    // Future steps cannot be opened before the current one is valid.
    expect(screen.queryByRole('button', { name: /Delivery options/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Continue to Delivery Options' }));
    const summary = screen.getByTestId('error-summary');
    expect(summary).toHaveTextContent('5 fields need attention');
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: /Mobile number/ })).toHaveFocus(),
    );
    expect(screen.getByRole('textbox', { name: /Full name/ })).toHaveValue('Test Customer');
    expect(screen.getByRole('textbox', { name: /Email/ })).toHaveValue('test@example.com');
    expect(screen.getByRole('textbox', { name: /Mobile number/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await user.type(screen.getByRole('textbox', { name: /Mobile number/ }), '123');
    expect(screen.getAllByText(/Enter a 10-digit Indian mobile number/).length).toBeGreaterThan(0);
    await user.clear(screen.getByRole('textbox', { name: /Mobile number/ }));

    await fillDetails(user);
    expect(screen.getByRole('textbox', { name: /Email/ })).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByRole('textbox', { name: /PIN code/ })).toHaveAttribute(
      'inputmode',
      'numeric',
    );
    await user.click(screen.getByRole('button', { name: 'Continue to Delivery Options' }));
    expect(await screen.findByTestId('delivery-pending')).toHaveTextContent('560001');

    // Back keeps the entered details.
    await user.click(screen.getByRole('button', { name: 'Back to Previous Step' }));
    expect(screen.getByRole('textbox', { name: /Full name/ })).toHaveValue('Test Customer');
    await user.click(screen.getByRole('button', { name: 'Continue to Delivery Options' }));
    await user.click(screen.getByRole('button', { name: 'Continue to Payment' }));
    const payment = screen.getByTestId('checkout-payment');
    expect(payment).toHaveTextContent('Pay Later');
    expect(payment).toHaveTextContent('Nothing is charged at checkout');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue to Review' }));

    const review = screen.getByTestId('checkout-review');
    expect(review).toHaveTextContent('Aurelia Solitaire Ring');
    expect(review).toHaveTextContent('Bengaluru, Karnataka 560001');
    expect(within(review).getByRole('button', { name: 'Place Order' })).toBeDisabled();
    expect(screen.getByTestId('order-not-connected')).toHaveTextContent(
      'Ordering is not available right now',
    );
    expect(screen.queryByText(/order number|order confirmed|thank you/i)).not.toBeInTheDocument();

    // Personal details stay in memory only; the bag is unchanged; nothing was logged.
    const stored = webStorageText();
    for (const value of PERSONAL) expect(stored).not.toContain(value);
    expect(JSON.parse(window.localStorage.getItem(BAG_STORAGE_KEY)).lines).toEqual([]);
    expect(screen.getByRole('button', { name: 'Place Order' })).toBeDisabled();
    expect(logSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();

    // Edit returns to the details step with values intact.
    await user.click(within(review).getByRole('button', { name: 'Edit Contact & Delivery' }));
    expect(screen.getByRole('textbox', { name: /City/ })).toHaveValue('Bengaluru');
  });
});

describe('account area and auth screens (MOCKED API)', () => {
  it('sign in validates locally, shows a generic failure and clears the password', async () => {
    const api = installMockApi({ 'POST /auth/login': fail(401, 'INVALID_CREDENTIALS') });
    const user = userEvent.setup();
    renderRoute('/account/sign-in');
    await screen.findByRole('heading', { level: 1, name: 'Sign In' });
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByTestId('error-summary')).toHaveTextContent('2 fields need attention');
    expect(api.callsTo('POST /auth/login')).toHaveLength(0);
    await user.type(screen.getByRole('textbox', { name: /Email/ }), 'test@example.com');
    const password = screen.getByLabelText(/^Password/);
    await user.type(password, 'a-secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    const error = await screen.findByTestId('signIn-error');
    expect(error).toHaveTextContent('The email or password is incorrect');
    expect(error).not.toHaveTextContent('server message');
    expect(password).toHaveValue('');
    expect(webStorageText()).not.toContain('a-secret-password');
  });

  it('create account enforces 15–128 code points and confirmation', async () => {
    const user = userEvent.setup();
    renderRoute('/account/register');
    await screen.findByRole('heading', { level: 1, name: 'Create Account' });
    await user.type(screen.getByLabelText(/^Password/), 'short');
    await user.type(screen.getByLabelText(/^Confirm password/), 'different');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));
    const summary = screen.getByTestId('error-summary');
    expect(summary).toHaveTextContent('Use at least 15 characters');
    expect(summary).toHaveTextContent('Passwords must match');
  });

  it('forgot password shows a neutral result only after the API accepts', async () => {
    const api = installMockApi({ 'POST /auth/password-reset': ok({ accepted: true }, 202) });
    const user = userEvent.setup();
    renderRoute('/account/forgot-password');
    await screen.findByRole('heading', { level: 1, name: 'Forgot Password' });
    await user.type(screen.getByRole('textbox', { name: /Email/ }), 'test@example.com');
    await user.click(screen.getByRole('button', { name: 'Request Reset Link' }));
    expect(await screen.findByTestId('reset-requested')).toHaveTextContent(
      'If an account exists for this email address',
    );
    expect(api.callsTo('POST /auth/password-reset')[0].body).toEqual({
      email: 'test@example.com',
    });
  });

  it('dashboard sections show the signed-in customer and server-confirmed empty states', async () => {
    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/orders?page=1&pageSize=10': [
        200,
        {
          success: true,
          data: { items: [] },
          meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0, hasNextPage: false },
          requestId: 'req-test',
        },
      ],
      'GET /me/addresses': ok({ addresses: [], revision: 0 }),
    });
    const user = userEvent.setup();
    renderRoute('/account/orders');
    expect(await screen.findByTestId('orders-empty')).toHaveTextContent('No orders yet');
    const nav = screen.getByRole('navigation', { name: 'Account' });
    expect(within(nav).getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Wishlist' })).toHaveAttribute(
      'href',
      '/wishlist',
    );
    await user.click(within(nav).getByRole('link', { name: 'Addresses' }));
    expect(await screen.findByTestId('addresses-empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add an Address/ })).toBeInTheDocument();
    await user.click(within(nav).getByRole('link', { name: 'Profile' }));
    const name = await screen.findByRole('textbox', { name: /Full name/ });
    expect(name).toHaveValue('Test Customer');
    expect(screen.getByRole('textbox', { name: /Email/ })).toHaveAttribute('readonly');
  });
});
