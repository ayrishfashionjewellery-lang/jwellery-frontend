import { useCallback, useMemo, useRef, useState } from 'react';

import { useProductLookup } from '../../hooks/useCatalogueProducts.js';
import { accountLookupIds, resolveAccountBag, resolveBag } from '../../services/bag';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { useBag } from '../../state/bagStore.js';
import { useWishlist } from '../../state/wishlistStore.js';

/**
 * Bag actions shared by the drawer and the bag page: resolved items/totals plus quantity,
 * remove and move-to-wishlist, each announced politely. After a removal, focus moves to
 * `focusTargetRef` so keyboard users are not dropped onto <body>.
 */
export function useBagActions() {
  const bag = useBag();
  const wishlist = useWishlist();
  const [message, setMessage] = useState({ text: '', id: 0 });
  const focusTargetRef = useRef(null);
  const isAccount = bag.mode === 'account';
  // Account lines carrying server display metadata need no catalogue request (no N+1); only
  // legacy or newly added lines without it are looked up (normally already cached by the PDP).
  const productIds = useMemo(
    () => (isAccount ? accountLookupIds(bag.serverCart) : bag.lines.map((line) => line.productId)),
    [isAccount, bag.serverCart, bag.lines],
  );
  const catalogue = useProductLookup(productIds);
  // Signed in: the server cart decides status, prices and totals; the catalogue only names.
  const resolved = useMemo(() => {
    const base = isAccount
      ? resolveAccountBag(bag.serverCart, catalogue.lookup)
      : resolveBag(bag.lines, catalogue.lookup);
    const busy = bag.busy ?? new Set();
    return {
      ...base,
      items: busy.size
        ? base.items.map((item) => ({ ...item, busy: busy.has(item.key) }))
        : base.items,
      catalogueFailed: catalogue.failed,
      retryCatalogue: catalogue.retry,
    };
  }, [
    isAccount,
    bag.serverCart,
    bag.lines,
    bag.busy,
    catalogue.lookup,
    catalogue.failed,
    catalogue.retry,
  ]);
  // Loading or failed account bag: shown as such, never as an empty bag.
  const account =
    isAccount || bag.status === 'loading'
      ? { status: bag.status ?? 'ready', error: bag.error, retry: bag.retry }
      : null;
  const accountPending = Boolean(account && account.status !== 'ready');

  const announce = useCallback(
    (text) => setMessage((current) => ({ text, id: current.id + 1 })),
    [],
  );
  const restoreFocus = () => {
    requestAnimationFrame(() => focusTargetRef.current?.focus({ preventScroll: true }));
  };

  // Guest actions are synchronous. Account actions paint optimistically and resolve when the
  // background sync settles (`true`) or refuses (`{ ok: false, error }`).
  const changeQuantity = useCallback(
    async (item, quantity) => {
      const pending = bag.updateQuantity(item.key, quantity);
      if (pending !== false) announce(`Quantity of ${item.name} is now ${quantity}.`);
      const result = await pending;
      if (result?.error) announce(describeCommerceError(result.error, 'change the quantity'));
    },
    [bag, announce],
  );

  const remove = useCallback(
    async (item) => {
      // Optimistic remove paints immediately; announce now and reconcile if sync fails.
      announce(`Removed ${item.name} from your bag.`);
      restoreFocus();
      const result = await bag.removeItem(item.key);
      if (result?.error) announce(describeCommerceError(result.error, 'remove this piece'));
    },
    [bag, announce],
  );

  /**
   * Saves the product to the (product-level) wishlist first; only when that succeeded is the bag
   * line removed. The variant selection is not kept by the wishlist, and the message says so.
   */
  const moveToWishlist = useCallback(
    async (item) => {
      if (!item.product) return;
      const saved = await wishlist.saveToWishlist(item.product.id);
      if (!saved) {
        announce(`${item.name} could not be saved to your wishlist, so it stays in your bag.`);
        return;
      }
      const removed = await bag.removeItem(item.key);
      if (removed !== true) {
        announce(`${item.name} was saved to your wishlist but is still in your bag.`);
        return;
      }
      announce(
        item.summary
          ? `Moved ${item.name} to your wishlist. Your wishlist saves the piece; choose ${item.summary} again when you add it back.`
          : `Moved ${item.name} to your wishlist.`,
      );
      restoreFocus();
    },
    [bag, wishlist, announce],
  );

  return {
    resolved,
    message,
    focusTargetRef,
    changeQuantity,
    remove,
    moveToWishlist,
    account,
    accountPending,
    merge: bag.merge ?? null,
  };
}
