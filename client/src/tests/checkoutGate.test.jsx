import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { addLine, BAG_STORAGE_KEY, serializeBag } from '../state/bagStore.js';

import { fail, installMockApi, ok, SAMPLE_CUSTOMER } from './mockApi.js';
import { renderRoute } from './renderWithRouter.jsx';

const RING = {
  productId: 'demo-ring-01',
  variantId: 'demo-ring-01--yellow-gold--12',
  options: { metal: 'yellow-gold', size: '12' },
  quantity: 1,
};

const CART = {
  revision: 1,
  valid: true,
  currency: 'INR',
  merchandiseSubtotalPaise: 18500000,
  lines: [
    {
      productId: RING.productId,
      variantId: RING.variantId,
      quantity: 1,
      status: 'available',
      unitPricePaise: 18500000,
      availableQuantity: 4,
      display: { name: 'Aurelia Solitaire Ring', slug: 'demo-ring-01', image: null },
      variantDescription: 'Yellow Gold · Ring size 12',
    },
  ],
};

function storeBag() {
  window.localStorage.setItem(BAG_STORAGE_KEY, serializeBag(addLine([], RING).lines));
}

describe('checkout login gate', () => {
  it('opens a sign-in dialog for a guest and leaves the bag in place when cancelled', async () => {
    storeBag();
    const user = userEvent.setup();
    const { router } = renderRoute('/bag');
    await user.click(await screen.findByRole('button', { name: 'Proceed to Checkout' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Sign in to continue' });
    expect(dialog).toHaveTextContent('Your selected pieces will be saved');
    await user.click(screen.getByRole('button', { name: 'Not Now' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/bag');
    expect(JSON.parse(window.localStorage.getItem(BAG_STORAGE_KEY)).lines).toHaveLength(1);
  });

  it('keeps the bag and resumes checkout after the existing sign-in flow', async () => {
    storeBag();
    installMockApi({
      'POST /auth/login': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/cart': ok({ cart: CART }),
      'POST /me/cart/merge': ok({
        cart: {
          ...CART,
          acknowledgements: [
            {
              productId: RING.productId,
              variantId: RING.variantId,
              requestedQuantity: 1,
              acceptedQuantity: 1,
              status: 'accepted',
              reason: null,
            },
          ],
        },
      }),
      'GET /me/addresses': ok({ addresses: [], revision: 0 }),
      'POST /checkout/quote': ok({
        quote: {
          status: 'incomplete',
          lines: CART.lines,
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
    const user = userEvent.setup();
    const { router } = renderRoute('/bag');
    await user.click(await screen.findByRole('button', { name: 'Proceed to Checkout' }));
    await user.click(await screen.findByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/account/sign-in'));
    expect(router.state.location.search).toBe('?returnTo=%2Fcheckout');
    await user.type(screen.getByRole('textbox', { name: /Email/ }), 'test@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'a long enough password');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByTestId('sales-unavailable')).toHaveTextContent('not connected');
    expect(screen.queryByRole('button', { name: 'Place Order' })).not.toBeInTheDocument();
    expect(screen.getByText('Aurelia Solitaire Ring')).toBeInTheDocument();
  });

  it('does not ask a signed-in customer to sign in again', async () => {
    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/cart': ok({ cart: CART }),
      'GET /me/addresses': ok({ addresses: [], revision: 0 }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/bag');
    await user.click(await screen.findByRole('link', { name: 'Proceed to Checkout' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/checkout'));
    expect(await screen.findByTestId('sales-unavailable')).toBeVisible();
  });

  it('redirects a direct checkout visit and an expired session back to sign in', async () => {
    const guest = renderRoute('/checkout');
    await screen.findByRole('heading', { level: 1, name: 'Sign In' });
    expect(guest.router.state.location.search).toBe('?returnTo=%2Fcheckout');
    cleanup();

    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/addresses': fail(401, 'UNAUTHENTICATED'),
      'GET /me/cart': ok({ cart: CART }),
    });
    const expired = renderRoute('/checkout');
    await waitFor(() => expect(expired.router.state.location.pathname).toBe('/account/sign-in'));
    expect(expired.router.state.location.search).toContain('reason=expired');
    expect(expired.router.state.location.search).toContain('returnTo=%2Fcheckout');
  });
});
