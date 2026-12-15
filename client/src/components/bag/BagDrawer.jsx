import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { Drawer } from '../overlays';
import Button from '../ui/Button.jsx';

import CheckoutProceed from './CheckoutProceed.jsx';
import BagLineItem from './BagLineItem.jsx';
import BagSummary from './BagSummary.jsx';
import styles from './bag.module.css';
import EmptyBag from './EmptyBag.jsx';
import { AccountBagStatus, MergeNotice } from './AccountBagNotice.jsx';
import { useBagActions } from './useBagActions.js';

function pieces(count) {
  return `${count} ${count === 1 ? 'piece' : 'pieces'}`;
}

/**
 * Right-side bag drawer (lazy chunk). Built on Drawer: focus moves in, is trapped, Escape and the
 * backdrop close it, and focus returns to the control that opened it. Lines scroll; the summary
 * and actions stay pinned in the drawer footer.
 */
export default function BagDrawer({ open, onClose }) {
  const {
    resolved,
    message,
    focusTargetRef,
    changeQuantity,
    remove,
    moveToWishlist,
    account,
    accountPending,
    merge,
  } = useBagActions();
  const wide = useMediaQuery('(min-width: 480px)');
  const empty = !accountPending && resolved.items.length === 0;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Your Bag"
      width={wide ? '30rem' : '100%'}
      className={styles.drawerPanel}
      testId="bag-drawer"
      footer={
        empty || accountPending ? null : (
          <div className={styles.drawerFooter}>
            <BagSummary resolved={resolved} variant="drawer" />
            <div className={styles.drawerActions}>
              <CheckoutProceed ready={resolved.checkoutReady} fullWidth onNavigate={onClose} />
              <Button to="/bag" variant="secondary" fullWidth onClick={onClose}>
                View Shopping Bag
              </Button>
            </div>
          </div>
        )
      }
    >
      <p className="visually-hidden" role="status" aria-live="polite">
        {message.text}
      </p>
      <MergeNotice merge={merge} />
      {accountPending ? (
        <AccountBagStatus account={account} />
      ) : empty ? (
        <EmptyBag onNavigate={onClose} headingLevel="h3" />
      ) : (
        <>
          <p ref={focusTargetRef} tabIndex={-1} className={styles.drawerCount}>
            {pieces(resolved.itemCount)}
          </p>
          <ul className={styles.lines} aria-label="Pieces in your bag">
            {resolved.items.map((item) => (
              <BagLineItem
                key={item.key}
                item={item}
                layout="compact"
                onQuantityChange={changeQuantity}
                onRemove={remove}
                onMoveToWishlist={moveToWishlist}
                onNavigate={onClose}
              />
            ))}
          </ul>
          <div className={styles.drawerContinue}>
            <Button variant="text" onClick={onClose}>
              Continue Shopping
            </Button>
          </div>
        </>
      )}
    </Drawer>
  );
}
