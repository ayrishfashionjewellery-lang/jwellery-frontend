import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { ProductCard } from '../components/commerce/Commerce.jsx';
import { mockProducts } from '../data/mock/catalogue.js';
import { materialSpecFor } from '../data/mock/productDetails.js';
import {
  describeSelection,
  findVariant,
  getGalleryForSelection,
  getOptionValueState,
  getPriceDisplay,
  getProductById,
  getProductDetailBySlug,
  getPurchaseState,
  initialSelection,
  normalizeSelection,
  pushRecentlyViewed,
  readRecentlyViewed,
  RECENTLY_VIEWED_KEY,
  RECENTLY_VIEWED_LIMIT,
  recordRecentlyViewed,
  resolveRecentlyViewed,
  selectRelatedProducts,
} from '../services/product';
import { BAG_STORAGE_KEY } from '../state/bagStore.js';

import { renderRoute } from './renderWithRouter.jsx';

const ring = () => getProductDetailBySlug('demo-ring-01');

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('product lookup', () => {
  it('resolves every catalogue slug and keeps catalogue data untouched', () => {
    expect(mockProducts).toHaveLength(24);
    for (const product of mockProducts) {
      const detail = getProductDetailBySlug(product.slug);
      expect(detail.product).toBe(product);
      expect(product.href).toBe(`/products/${product.slug}`);
      expect(detail.variants.length).toBeGreaterThan(0);
      // Card ("from") price stays the lowest variant price.
      expect(Math.min(...detail.variants.map((v) => v.price))).toBe(product.price);
    }
  });

  it('returns null for unknown, malformed and non-string slugs', () => {
    for (const slug of ['nope', 'demo-ring-99', '../etc', 'DEMO-RING-01', '', null, 42]) {
      expect(getProductDetailBySlug(slug)).toBeNull();
    }
  });

  it('never shows the same photograph twice and labels borrowed photography', () => {
    for (const product of mockProducts) {
      const { gallery } = getProductDetailBySlug(product.slug);
      expect(new Set(gallery.map((image) => image.src)).size).toBe(gallery.length);
    }
    expect(ring().gallery.every((image) => image.subject === 'this-piece')).toBe(true);
    expect(getProductDetailBySlug('demo-ring-04').gallery[0].subject).toBe('illustrative');
  });
});

describe('variant resolution', () => {
  it('gives every variant a stable unique id, SKU, integer price and option values', () => {
    const ids = new Set();
    for (const product of mockProducts) {
      for (const variant of getProductDetailBySlug(product.slug).variants) {
        expect(ids.has(variant.id)).toBe(false);
        ids.add(variant.id);
        expect(variant.sku).toMatch(/^AYR-[A-Z]\d{2}/);
        expect(Number.isInteger(variant.price)).toBe(true);
        expect(variant.productId).toBe(product.id);
      }
    }
    expect(findVariant(ring(), { metal: 'rose-gold', size: '12' }).id).toBe(
      'demo-ring-01--rose-gold--12',
    );
  });

  it('preselects only the listed metal, never a size', () => {
    expect(initialSelection(ring(), null)).toEqual({ metal: 'yellow-gold' });
    expect(initialSelection(getProductDetailBySlug('demo-necklace-02'), null)).toEqual({});
  });

  it('applies a valid variant deep link and ignores an invalid one', () => {
    expect(initialSelection(ring(), 'demo-ring-01--white-gold--14')).toEqual({
      metal: 'white-gold',
      size: '14',
    });
    expect(initialSelection(ring(), 'demo-ring-02--rose-gold--12')).toEqual({
      metal: 'yellow-gold',
    });
    expect(normalizeSelection(ring(), { metal: 'platinum', size: '99', bogus: 'x' })).toEqual({});
  });

  it('does not resolve incomplete or impossible combinations', () => {
    expect(findVariant(ring(), { metal: 'yellow-gold' })).toBeNull();
    expect(findVariant(ring(), { metal: 'yellow-gold', size: '99' })).toBeNull();
  });

  it('changes price with the metal and shows "from" while lengths differ', () => {
    const detail = ring();
    expect(getPriceDisplay(detail, { metal: 'yellow-gold', size: '12' })).toMatchObject({
      kind: 'exact',
      amount: 18500000,
    });
    expect(getPriceDisplay(detail, { metal: 'white-gold', size: '12' }).amount).toBe(18900000);
    const chain = getProductDetailBySlug('demo-necklace-02');
    expect(getPriceDisplay(chain, {})).toMatchObject({ kind: 'from', amount: 5800000 });
    expect(getPriceDisplay(chain, { size: '45-cm' })).toMatchObject({
      kind: 'exact',
      amount: 6000000,
    });
  });

  it('reports availability for options and every purchase state', () => {
    const detail = ring();
    expect(getOptionValueState(detail, { metal: 'rose-gold' }, 'size', '18')).toEqual({
      exists: true,
      available: false,
    });
    expect(getOptionValueState(detail, { metal: 'yellow-gold' }, 'size', '18').available).toBe(
      true,
    );
    expect(getPurchaseState(detail, { metal: 'yellow-gold' })).toMatchObject({
      status: 'incomplete',
    });
    expect(getPurchaseState(detail, { metal: 'yellow-gold' }).missing[0].id).toBe('size');
    expect(getPurchaseState(detail, { metal: 'rose-gold', size: '18' }).status).toBe('unavailable');
    expect(getPurchaseState(detail, { metal: 'rose-gold', size: '12' }).status).toBe('available');
    const unavailable = getProductDetailBySlug('demo-bracelet-01');
    expect(getPurchaseState(unavailable, {}).status).toBe('product-unavailable');
    const single = getProductDetailBySlug('demo-necklace-04');
    expect(getPurchaseState(single, {})).toMatchObject({
      status: 'available',
      variant: { id: 'demo-necklace-04--standard' },
    });
  });

  it('keeps the photographed gallery and names the metal shown for unphotographed metals', () => {
    const detail = ring();
    expect(getGalleryForSelection(detail, { metal: 'yellow-gold' }).shownInMetal).toBeNull();
    const rose = getGalleryForSelection(detail, { metal: 'rose-gold' });
    expect(rose.shownInMetal).toBe('Yellow Gold');
    expect(rose.images).toBe(detail.gallery);
    expect(describeSelection(detail, { metal: 'rose-gold', size: '12' })).toBe(
      'Rose Gold · Ring size 12',
    );
  });
});

// Bag store unit tests live in phase11Bag.test.jsx (Phase 11 storage contract).

describe('related products', () => {
  it('is deterministic, excludes the current, unavailable and duplicate pieces', () => {
    const current = getProductById('demo-ring-01');
    const related = selectRelatedProducts(current, [...mockProducts, ...mockProducts]);
    expect(related.length).toBeGreaterThan(0);
    expect(related.length).toBeLessThanOrEqual(4);
    expect(related.map((p) => p.id)).not.toContain('demo-ring-01');
    expect(related.every((p) => p.available !== false)).toBe(true);
    expect(new Set(related.map((p) => p.id)).size).toBe(related.length);
    expect(selectRelatedProducts(current, mockProducts)).toEqual(related);
    expect(selectRelatedProducts(null, mockProducts)).toEqual([]);
  });
});

describe('recently viewed', () => {
  it('dedupes, moves the latest first, caps history and ignores invalid ids', () => {
    let ids = [];
    for (const id of ['a', 'b', 'a', 'Bad Id', 'c']) ids = pushRecentlyViewed(ids, id);
    expect(ids).toEqual(['c', 'a', 'b']);
    for (let i = 0; i < 20; i += 1) ids = pushRecentlyViewed(ids, `p-${i}`);
    expect(ids).toHaveLength(RECENTLY_VIEWED_LIMIT);
  });

  it('stores ids only, survives corrupt storage, and resolves known products', () => {
    window.sessionStorage.setItem(RECENTLY_VIEWED_KEY, '{oops');
    expect(readRecentlyViewed()).toEqual([]);
    recordRecentlyViewed('demo-ring-01');
    recordRecentlyViewed('demo-ring-02');
    expect(JSON.parse(window.sessionStorage.getItem(RECENTLY_VIEWED_KEY))).toEqual([
      'demo-ring-02',
      'demo-ring-01',
    ]);
    const resolved = resolveRecentlyViewed(['demo-ring-02', 'unknown-id', 'demo-ring-01'], {
      excludeId: 'demo-ring-01',
      getProduct: getProductById,
    });
    expect(resolved.map((p) => p.id)).toEqual(['demo-ring-02']);
  });
});

describe('product detail page', () => {
  it('renders the product with breadcrumbs, metadata and the listed metal', async () => {
    renderRoute('/products/demo-ring-01');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Aurelia Solitaire Ring' }),
    ).toBeInTheDocument();
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Rings' })).toHaveAttribute(
      'href',
      '/shop/rings',
    );
    expect(document.title).toBe('Aurelia Solitaire Ring · Ayrish Jewels');
    expect(screen.getByRole('radio', { name: 'Yellow Gold' })).toBeChecked();
    expect(screen.getByTestId('product-price')).toHaveTextContent('₹1,85,000');
  });

  it('validates the missing ring size inline, focuses it, then adds to the bag', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute('/products/demo-ring-01');
    await screen.findByRole('heading', { level: 1 });
    const add = screen.getByTestId('add-to-bag');
    await user.click(add);
    expect(await screen.findByRole('alert')).toHaveTextContent('Select a ring size');
    expect(document.activeElement).toHaveAttribute('type', 'radio');
    expect(screen.queryByTestId('bag-confirmation')).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'White Gold' }));
    await user.click(screen.getByRole('radio', { name: '12' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByTestId('product-price')).toHaveTextContent('₹1,89,000');
    await waitFor(() =>
      expect(router.state.location.search).toBe('?variant=demo-ring-01--white-gold--12'),
    );

    await user.click(add);
    expect(screen.getByTestId('bag-confirmation')).toHaveTextContent(
      'Added to your bag: Aurelia Solitaire Ring (White Gold · Ring size 12). Your bag holds 1 piece.',
    );
    expect(screen.getAllByRole('button', { name: 'Bag, 1 items' }).length).toBeGreaterThan(0);
    await user.click(add);
    expect(screen.getByTestId('bag-confirmation')).toHaveTextContent('Quantity is now 2');
  });

  it('disables unavailable sizes and purchase for an unavailable combination', async () => {
    const user = userEvent.setup();
    renderRoute('/products/demo-ring-01?variant=demo-ring-01--yellow-gold--18');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('radio', { name: '18' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /^Rose Gold/ }));
    expect(screen.getByRole('radio', { name: '18 (unavailable)' })).toBeDisabled();
    expect(screen.getByTestId('add-to-bag')).toBeDisabled();
    expect(screen.getByTestId('availability')).toHaveTextContent('combination is currently');
  });

  it('shows an unavailable product without allowing purchase', async () => {
    renderRoute('/products/demo-bracelet-01');
    await screen.findByRole('heading', { level: 1, name: 'Riviera Tennis Bracelet' });
    expect(screen.getByTestId('add-to-bag')).toBeDisabled();
    expect(screen.getByTestId('add-to-bag')).toHaveTextContent('Currently unavailable');
  });

  it('shares wishlist state with aria-pressed', async () => {
    const user = userEvent.setup();
    renderRoute('/products/demo-ring-01');
    await screen.findByRole('heading', { level: 1 });
    const save = screen.getByTestId('pdp-wishlist');
    expect(save).toHaveAttribute('aria-pressed', 'false');
    await user.click(save);
    expect(save).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(window.localStorage.getItem('ayra:wishlist:v2')).ids).toContain(
      'demo-ring-01',
    );
  });

  it('renders a recovery page for unknown products without redirecting', async () => {
    const { router } = renderRoute('/products/not-a-real-piece');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'We could not find this piece.' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/products/not-a-real-piece');
    expect(screen.getByRole('link', { name: 'Browse all jewellery' })).toHaveAttribute(
      'href',
      '/shop',
    );
  });

  it('opens the size guide in an accessible dialog with an honest preview', async () => {
    const user = userEvent.setup();
    renderRoute('/products/demo-ring-01');
    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('button', { name: 'Size guide' }));
    const dialog = await screen.findByRole('dialog', { name: 'Size guide' });
    expect(within(dialog).getByTestId('size-guide-preview')).toHaveTextContent(
      'not been published yet',
    );
  });
});

describe('internal product navigation', () => {
  it('ProductCard links navigate in-app inside a router and stay real links', async () => {
    const user = userEvent.setup();
    const product = getProductById('demo-ring-01');
    const router = createMemoryRouter(
      [
        { path: '/', element: <ProductCard product={product} /> },
        { path: '/products/:slug', element: <p>Product page</p> },
      ],
      { initialEntries: ['/'] },
    );
    render(<RouterProvider router={router} />);
    const link = screen.getByRole('link', { name: product.name });
    expect(link).toHaveAttribute('href', '/products/demo-ring-01');
    await user.click(link);
    expect(router.state.location.pathname).toBe('/products/demo-ring-01');
    expect(screen.getByText('Product page')).toBeInTheDocument();
  });

  it('ProductCard renders a plain link outside a router', () => {
    render(<ProductCard product={getProductById('demo-ring-01')} />);
    expect(screen.getByRole('link', { name: 'Aurelia Solitaire Ring' })).toHaveAttribute(
      'href',
      '/products/demo-ring-01',
    );
  });
});

describe('bag guards on the product page', () => {
  it('an unavailable variant deep link cannot be added', async () => {
    const user = userEvent.setup();
    renderRoute('/products/demo-ring-01?variant=demo-ring-01--rose-gold--17');
    await screen.findByRole('heading', { level: 1 });
    const add = screen.getByTestId('add-to-bag');
    expect(add).toBeDisabled();
    await user.click(add);
    expect(
      JSON.parse(window.localStorage.getItem(BAG_STORAGE_KEY) ?? '{"lines":[]}').lines,
    ).toEqual([]);
    expect(screen.queryByTestId('bag-confirmation')).not.toBeInTheDocument();
  });

  it('an unavailable product cannot be added', async () => {
    renderRoute('/products/demo-bracelet-01');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByTestId('add-to-bag')).toBeDisabled();
  });
});

describe('material attributes', () => {
  it('keeps every product unverified with separate null fields until the owner confirms', () => {
    for (const product of mockProducts) {
      const { materials } = getProductDetailBySlug(product.slug);
      expect(materials).toMatchObject({
        baseMaterial: null,
        finish: null,
        plating: null,
        decorativeStones: null,
        verified: false,
        listedAs: product.material,
      });
    }
  });

  it('uses confirmed fields only when marked verified', () => {
    const product = getProductById('demo-ring-06');
    const spec = materialSpecFor(product, {
      'demo-ring-06': { baseMaterial: 'Owner-confirmed base', verified: true },
    });
    expect(spec).toMatchObject({
      baseMaterial: 'Owner-confirmed base',
      plating: null,
      verified: true,
    });
  });

  it('labels the listed material line as illustrative on the page', async () => {
    renderRoute('/products/demo-ring-01');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByText('18k yellow gold · 0.50 ct')[0]).toHaveClass(/summary/);
    expect(screen.getByTestId('material-note')).toHaveTextContent('Illustrative specification');
  });
});
