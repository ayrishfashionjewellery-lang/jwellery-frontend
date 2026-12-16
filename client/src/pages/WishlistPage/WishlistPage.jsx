import { useMemo, useRef, useState } from 'react';

import CatalogueBreadcrumbs from '../../components/catalogue/CatalogueBreadcrumbs/CatalogueBreadcrumbs.jsx';
import { ProductCard } from '../../components/commerce/Commerce.jsx';
import { Container } from '../../components/layout';
import Button from '../../components/ui/Button.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { useProductLookup } from '../../hooks/useCatalogueProducts.js';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { checkAddable, quickAddVariant } from '../../services/bag';
import { productPath } from '../../services/product';
import { useBagDrawer } from '../../state/bagDrawer.js';
import { useBag } from '../../state/bagStore.js';
import { useWishlist } from '../../state/wishlistStore.js';

import styles from './WishlistPage.module.css';

function savedCount(count) {
  return `${count} saved ${count === 1 ? 'piece' : 'pieces'}`;
}

/**
 * The customer's saved pieces (`/wishlist`, lazy route). Product-level: the wishlist stores
 * product ids only. "Add to Bag" appears only when the piece's default selection (its listed
 * metal, never a size) is complete and available; otherwise "Select Options" opens the product
 * page. Adding to the bag keeps the piece saved.
 */
export default function WishlistPage() {
  const wishlist = useWishlist();
  const { wishlistedIds, setWishlisted } = wishlist;
  const isAccount = wishlist.mode === 'account';
  const { addItem } = useBag();
  const openBag = useBagDrawer()?.openBag;
  const [message, setMessage] = useState('');
  const [added, setAdded] = useState(null);
  const countRef = useRef(null);

  // Saved ids resolve against the catalogue. A product the catalogue confirms is gone is not
  // shown or counted; one that could not be checked (offline, unknown reference) stays saved and
  // is reported, never removed.
  // Signed in, the server says which saved products are no longer offered (archived, inactive or
  // removed): those are listed as such rather than looked up. Its display metadata names each
  // saved piece at once (a name-only label for a piece that was published before); the catalogue
  // detail, read as before, adds only the price and the quick "Add to Bag" choice.
  const serverItems = useMemo(
    () => new Map((wishlist.items ?? []).map((item) => [item.productId, item])),
    [wishlist.items],
  );
  const gone = useMemo(
    () =>
      new Set(
        (wishlist.items ?? [])
          .filter((item) => !['available', 'sold-out'].includes(item.status))
          .map((item) => item.productId),
      ),
    [wishlist.items],
  );
  const goneItems = [...gone].map((id) => ({
    id,
    name: serverItems.get(id)?.display?.name ?? null,
  }));
  const ids = useMemo(
    () => [...wishlistedIds].filter((id) => !gone.has(id)),
    [wishlistedIds, gone],
  );
  const catalogue = useProductLookup(ids);
  const entries = ids.map((id) => {
    const found = catalogue.lookup(id);
    if (found.status === 'success') return { id, ...found, product: found.detail.product };
    const server = serverItems.get(id);
    const display = server?.display;
    // A server-named piece is shown without waiting for (or depending on) the catalogue.
    if (display && display.slug) {
      return {
        id,
        ...found,
        product: {
          id,
          slug: display.slug,
          name: display.name,
          href: `/products/${display.slug}`,
          images: display.image ? [{ src: display.image.url, alt: display.image.alt ?? '' }] : [],
          price: null,
          available: server.status === 'available',
        },
      };
    }
    return { id, ...found, product: null };
  });
  const products = entries.filter((entry) => entry.product).map((entry) => entry.product);
  const details = new Map(
    entries.filter((entry) => entry.status === 'success').map((entry) => [entry.id, entry.detail]),
  );
  const loadingCount = entries.filter(
    (entry) => entry.status === 'loading' && !entry.product,
  ).length;
  const unresolvedCount = entries.filter(
    (entry) => (entry.status === 'error' || entry.status === 'unknown') && !entry.product,
  ).length;
  // Named from the server but the catalogue could not add price and options just now.
  const detailFailedCount = entries.filter(
    (entry) => entry.status === 'error' && entry.product,
  ).length;
  const nothingToShow =
    products.length === 0 && loadingCount === 0 && unresolvedCount === 0 && gone.size === 0;
  const removeGone = async () => {
    for (const id of gone) await setWishlisted(id, false);
    setMessage('Removed the pieces that are no longer available.');
  };
  const removeGoneItem = async (item) => {
    const label = item.name ?? 'the saved piece';
    const removed = await setWishlisted(item.id, false);
    setMessage(
      removed
        ? `Removed ${label} from your wishlist.`
        : `${label} could not be removed just now. Please try again.`,
    );
  };

  const removeSaved = async (product) => {
    const removed = await setWishlisted(product.id, false);
    if (!removed) {
      setMessage(`${product.name} could not be removed just now. Please try again.`);
      return;
    }
    setMessage(`Removed ${product.name} from your wishlist.`);
    requestAnimationFrame(() => countRef.current?.focus({ preventScroll: true }));
  };

  const addToBag = async (product, option) => {
    const check = checkAddable(product.id, option.variant.id, details.get(product.id));
    if (!check.ok) {
      setMessage(`${product.name} is currently unavailable.`);
      return;
    }
    const result = await addItem({
      productId: product.id,
      variantId: option.variant.id,
      options: option.variant.options,
      quantity: 1,
      preview: {
        unitPricePaise: option.variant.price,
        display: {
          name: product.name,
          slug: product.slug,
          image: product.images?.[0]
            ? { url: product.images[0].src, alt: product.images[0].alt ?? '' }
            : null,
        },
        variantDescription: option.summary || undefined,
      },
    });
    if (result.status === 'invalid') return;
    if (result.status === 'error') {
      setMessage(describeCommerceError(result.error, 'add this piece to your bag'));
      return;
    }
    const text =
      result.status === 'limit'
        ? `Your bag already holds the maximum of this piece.`
        : `Added ${product.name} (${option.summary}) to your bag. Your bag holds ${result.count} ${
            result.count === 1 ? 'piece' : 'pieces'
          }.`;
    setMessage(text);
    setAdded({ id: product.id, text });
    if (result.sync) {
      const synced = await result.sync;
      if (synced?.status === 'error') {
        setMessage(describeCommerceError(synced.error, 'add this piece to your bag'));
        setAdded(null);
      }
    }
  };

  return (
    <div className={styles.page} data-testid="wishlist-page">
      <PageMeta title={'Wishlist'} robots={ROBOTS_PRIVATE} />
      <meta name="robots" content="noindex" />
      <Container size="wide">
        <CatalogueBreadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Wishlist' }]} />
        <p className="visually-hidden" role="status" aria-live="polite">
          {message}
        </p>
        {wishlist.status === 'loading' || (isAccount && wishlist.status !== 'ready') ? (
          <div className={styles.empty} data-testid="account-wishlist-state">
            <p className={styles.eyebrow}>Your personal collection</p>
            {wishlist.status === 'error' ? (
              <>
                <h1 className={styles.emptyTitle}>We could not load your wishlist</h1>
                <p className={styles.copy} role="alert">
                  {describeCommerceError(wishlist.error, 'load your wishlist')} Your saved pieces
                  have not been removed.
                </p>
                <div className={styles.actions}>
                  <Button variant="secondary" onClick={wishlist.retry}>
                    Try again
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h1 className={styles.emptyTitle}>Your Wishlist</h1>
                <p className={styles.copy} role="status">
                  Loading your saved pieces…
                </p>
              </>
            )}
          </div>
        ) : nothingToShow ? (
          <div className={styles.empty} data-testid="empty-wishlist">
            <p className={styles.eyebrow}>Your personal collection</p>
            <h1 className={styles.emptyTitle}>Make It Yours.</h1>
            <p className={styles.copy}>
              Save the pieces you love with the heart on any product, and they will wait for you
              here.
            </p>
            <div className={styles.actions}>
              <Button to="/new-arrivals">Explore New Arrivals</Button>
              <Button variant="secondary" to="/shop">
                Shop All Jewellery
              </Button>
            </div>
          </div>
        ) : (
          <>
            <header className={styles.header}>
              <p className={styles.eyebrow}>Your personal collection</p>
              <h1 className={styles.title}>Pieces You Love.</h1>
              <p ref={countRef} tabIndex={-1} className={styles.count} aria-busy={loadingCount > 0}>
                {loadingCount > 0 && products.length === 0
                  ? 'Loading your saved pieces…'
                  : savedCount(products.length)}
              </p>
              {gone.size > 0 && (
                <div className={styles.note} role="note" data-testid="wishlist-gone">
                  <p className={styles.goneText}>
                    {gone.size === 1 ? 'One saved piece is' : `${gone.size} saved pieces are`} no
                    longer available.{' '}
                    <button type="button" className={styles.viewBag} onClick={removeGone}>
                      Remove {gone.size === 1 ? 'it' : 'them'}
                    </button>
                  </p>
                  {goneItems.some((item) => item.name) && (
                    <ul className={styles.goneList} data-testid="wishlist-gone-list">
                      {goneItems.map((item) => (
                        <li key={item.id}>
                          <span>{item.name ?? 'A saved piece'}</span>{' '}
                          <button
                            type="button"
                            className={styles.viewBag}
                            onClick={() => removeGoneItem(item)}
                            aria-label={`Remove ${item.name ?? 'saved piece'} from your wishlist`}
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {wishlist.notice?.text && (
                <p className={styles.note} role="alert" key={wishlist.notice.id}>
                  {wishlist.notice.text}
                </p>
              )}
              {unresolvedCount > 0 && (
                <p className={styles.note} role="note" data-testid="wishlist-unresolved">
                  {unresolvedCount === 1 ? 'One saved piece' : `${unresolvedCount} saved pieces`}{' '}
                  could not be loaded just now. {unresolvedCount === 1 ? 'It stays' : 'They stay'}{' '}
                  in your wishlist.{' '}
                  <button type="button" className={styles.viewBag} onClick={catalogue.retry}>
                    Try again
                  </button>
                </p>
              )}
              {detailFailedCount > 0 && (
                <p className={styles.note} role="note" data-testid="wishlist-detail-failed">
                  Prices and options for{' '}
                  {detailFailedCount === 1
                    ? 'one saved piece'
                    : `${detailFailedCount} saved pieces`}{' '}
                  could not be loaded just now.{' '}
                  <button type="button" className={styles.viewBag} onClick={catalogue.retry}>
                    Try again
                  </button>
                </p>
              )}
              <p className={styles.note}>
                Your wishlist saves each piece, not its finish or size: you choose those when you
                add it to your bag.
              </p>
            </header>
            <ul className={styles.grid} aria-label="Saved pieces" data-testid="wishlist-grid">
              {products.map((product, index) => {
                const detail = details.get(product.id);
                const option = detail
                  ? quickAddVariant(product.id, detail)
                  : { status: 'pending', detail: null, variant: null };
                return (
                  <li key={product.id} className={styles.item}>
                    <ProductCard
                      product={product}
                      headingLevel="h2"
                      priority={index < 4}
                      wishlisted
                      onWishlistChange={(next) => {
                        if (!next) removeSaved(product);
                      }}
                      showCompareAt={false}
                    />
                    <div className={styles.itemActions}>
                      {option.status === 'ready' && (
                        <>
                          <p className={styles.itemHint}>Adds {option.summary}</p>
                          <Button
                            variant="secondary"
                            fullWidth
                            onClick={() => addToBag(product, option)}
                            aria-label={`Add to Bag: ${product.name}, ${option.summary}`}
                            data-testid="wishlist-add"
                          >
                            Add to Bag
                          </Button>
                        </>
                      )}
                      {option.status === 'needs-options' && (
                        <Button
                          variant="secondary"
                          fullWidth
                          to={productPath(product)}
                          aria-label={`Select Options: ${product.name}`}
                          data-testid="wishlist-select"
                        >
                          Select Options
                        </Button>
                      )}
                      {added?.id === product.id && (
                        <p className={styles.added} data-testid="wishlist-added">
                          {added.text}{' '}
                          {openBag && (
                            <button
                              type="button"
                              className={styles.viewBag}
                              onClick={openBag}
                              aria-haspopup="dialog"
                            >
                              View bag
                            </button>
                          )}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
              {Array.from({ length: loadingCount }, (_, index) => (
                <li key={`loading-${index}`} className={styles.item} aria-hidden="true">
                  <ProductCard loading />
                </li>
              ))}
            </ul>
          </>
        )}
      </Container>
    </div>
  );
}
