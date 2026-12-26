import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { fail, installMockApi, ok, SAMPLE_CUSTOMER } from './mockApi.js';
import { renderRoute } from './renderWithRouter.jsx';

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

function openCheckout() {
  return installMockApi({
    'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
    'GET /me/cart': ok({
      cart: {
        revision: 1,
        valid: true,
        currency: 'INR',
        merchandiseSubtotalPaise: 18500000,
        lines: [LINE],
      },
    }),
    'GET /me/addresses': ok({ addresses: [], revision: 0 }),
    'POST /geocode/search': fail(503, 'SERVICE_UNAVAILABLE'),
    'POST /geocode/reverse': fail(503, 'SERVICE_UNAVAILABLE'),
  });
}

describe('dedicated checkout layout', () => {
  it('mounts the checkout shell without storefront navigation, and restores it after leaving', async () => {
    openCheckout();
    const user = userEvent.setup();
    const { router } = renderRoute('/checkout');

    expect(await screen.findByTestId('checkout-shell')).toBeInTheDocument();
    expect(screen.getByTestId('checkout-header')).toBeInTheDocument();
    expect(screen.getByTestId('checkout-footer')).toHaveTextContent('© 2026 Ayrish Jewels');
    expect(screen.queryByTestId('site-header')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Wishlist/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bag,/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('site-footer')).not.toBeInTheDocument();
    expect(screen.queryByTestId('footer-wordmark')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /Footer navigation/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ayrish Jewels, home/ })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'AYRISH JEWELS' }).closest('a')).toBeNull();
    expect(screen.getByTestId('checkout-secure-label')).toHaveTextContent('Checkout');
    expect(screen.getByTestId('checkout-secure-label').closest('a')).toBeNull();

    await user.click(screen.getByTestId('checkout-back-to-bag'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bag'));
    const header = await screen.findByTestId('site-header');
    expect(within(header).getAllByRole('button', { name: 'Search' }).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('checkout-shell')).not.toBeInTheDocument();
  });

  it('keeps checkout chrome across steps and preserves contact details when revisiting', async () => {
    openCheckout();
    const user = userEvent.setup();
    renderRoute('/checkout');

    expect(await screen.findByTestId('checkout-delivery')).toBeInTheDocument();
    expect(screen.getByTestId('checkout-shell')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Enter address manually' }));
    await user.type(screen.getByRole('textbox', { name: /Mobile number/ }), '9876543210');
    await user.type(screen.getByRole('textbox', { name: /House/ }), '12 Test Street');
    await user.type(screen.getByRole('textbox', { name: /City/ }), 'Bengaluru');
    await user.selectOptions(screen.getByRole('combobox', { name: /State/ }), 'Karnataka');
    await user.type(screen.getByRole('textbox', { name: /PIN code/ }), '560001');
    await user.click(screen.getByRole('button', { name: 'Continue to Delivery Options' }));

    expect(await screen.findByTestId('delivery-pending')).toBeInTheDocument();
    expect(screen.getByTestId('checkout-header')).toBeInTheDocument();
    expect(screen.queryByTestId('site-header')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to Previous Step' }));
    expect(screen.getByRole('textbox', { name: /House/ })).toHaveValue('12 Test Street');
    expect(screen.getByRole('textbox', { name: /City/ })).toHaveValue('Bengaluru');
    expect(screen.getByRole('textbox', { name: /Full name/ })).toHaveValue('Test Customer');
  });
});
