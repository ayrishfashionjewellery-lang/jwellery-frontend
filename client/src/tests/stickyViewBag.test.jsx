import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { showStickyViewBag } from '../components/bag/StickyViewBag.jsx';
import { BAG_STORAGE_KEY, serializeBag } from '../state/bagStore.js';

import { renderRoute } from './renderWithRouter.jsx';

const RING = {
  productId: 'demo-ring-01',
  variantId: 'demo-ring-01--yellow-gold--12',
  options: { metal: 'yellow-gold', size: '12' },
  quantity: 1,
  addedAt: 1,
};
const STUDS = {
  productId: 'demo-earrings-01',
  variantId: 'demo-earrings-01--white-gold',
  options: { metal: 'white-gold' },
  quantity: 1,
  addedAt: 2,
};

function storeBag(lines) {
  window.localStorage.setItem(BAG_STORAGE_KEY, serializeBag(lines));
}

describe('sticky View Bag bar', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('shows only on shopping pages', () => {
    expect(showStickyViewBag('/')).toBe(true);
    expect(showStickyViewBag('/products/demo-ring-01')).toBe(true);
    expect(showStickyViewBag('/shop/rings')).toBe(true);
    expect(showStickyViewBag('/collections/everyday-gold')).toBe(true);
    expect(showStickyViewBag('/search')).toBe(true);
    expect(showStickyViewBag('/wishlist')).toBe(true);
    expect(showStickyViewBag('/bag')).toBe(false);
    expect(showStickyViewBag('/checkout')).toBe(false);
    expect(showStickyViewBag('/account/sign-in')).toBe(false);
    expect(showStickyViewBag('/account/addresses')).toBe(false);
    expect(showStickyViewBag('/admin/login')).toBe(false);
  });

  it('stays hidden when the bag is empty', async () => {
    renderRoute('/');
    await screen.findAllByRole('link', { name: 'Ayrish Jewels, home' });
    expect(screen.queryByTestId('sticky-view-bag')).not.toBeInTheDocument();
  });

  it('shows the piece count and merchandise subtotal, and opens the bag page', async () => {
    storeBag([RING, { ...STUDS, quantity: 2 }]);
    const user = userEvent.setup();
    const { router } = renderRoute('/');
    const bar = await screen.findByTestId('sticky-view-bag');
    expect(bar).toHaveAttribute('aria-label', 'Go to Bag, 3 pieces, ₹3,13,500');
    expect(screen.getByTestId('sticky-view-bag-count')).toHaveTextContent('3 pieces');
    expect(screen.getByTestId('sticky-view-bag-subtotal')).toHaveTextContent('₹3,13,500');
    await user.click(bar);
    await waitFor(() => expect(router.state.location.pathname).toBe('/bag'));
    expect(screen.queryByTestId('sticky-view-bag')).not.toBeInTheDocument();
  });

  it('appears after a successful add and does not appear when the add is rejected', async () => {
    const user = userEvent.setup();
    renderRoute('/products/demo-ring-01');
    await screen.findByRole('heading', { level: 1, name: 'Aurelia Solitaire Ring' });
    await user.click(screen.getByTestId('add-to-bag'));
    expect(screen.queryByTestId('sticky-view-bag')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bag-confirmation')).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '12' }));
    await user.click(screen.getByTestId('add-to-bag'));
    const bar = await screen.findByTestId('sticky-view-bag');
    expect(bar).toHaveAttribute('aria-label', 'Go to Bag, 1 piece, ₹1,85,000');
    expect(screen.getByTestId('bag-confirmation')).toHaveTextContent('Added to your bag');
    expect(screen.getAllByRole('button', { name: 'Bag, 1 items' }).length).toBeGreaterThan(0);
  });

  it('hides on checkout and account pages, and after the bag is emptied', async () => {
    storeBag([RING]);
    const { router } = renderRoute('/checkout');
    await screen.findByRole('heading', { level: 1, name: 'Sign In' });
    expect(screen.queryByTestId('sticky-view-bag')).not.toBeInTheDocument();

    await router.navigate('/wishlist');
    expect(await screen.findByTestId('sticky-view-bag')).toBeInTheDocument();

    await router.navigate('/bag');
    const remove = await screen.findByRole('button', { name: 'Remove: Aurelia Solitaire Ring' });
    await userEvent.setup().click(remove);
    await screen.findByRole('heading', { name: 'Your Bag Awaits.' });
    await router.navigate('/');
    await screen.findAllByRole('link', { name: 'Ayrish Jewels, home' });
    await waitFor(() => expect(screen.queryByTestId('sticky-view-bag')).not.toBeInTheDocument());
  });
});
