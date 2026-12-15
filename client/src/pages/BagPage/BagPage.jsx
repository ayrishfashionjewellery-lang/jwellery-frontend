import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

import {
  AccountBagStatus,
  BagLineItem,
  BagSummary,
  EmptyBag,
  MergeNotice,
  useBagActions,
} from '../../components/bag';
import CatalogueBreadcrumbs from '../../components/catalogue/CatalogueBreadcrumbs/CatalogueBreadcrumbs.jsx';
import { Container } from '../../components/layout';
import CheckoutProceed from '../../components/bag/CheckoutProceed.jsx';
import Icon from '../../components/ui/Icon.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import PageMeta from '../../components/seo/PageMeta.jsx';

import styles from './BagPage.module.css';

function pieces(count) {
  return `${count} ${count === 1 ? 'piece' : 'pieces'}`;
}

/**
 * Full shopping bag (`/bag`, lazy route). Same resolved items, totals and actions as the drawer
 * (`useBagActions` + `services/bag`), so both always agree.
 */
export default function BagPage() {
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
  const empty = !accountPending && resolved.items.length === 0;

  return (
    <div className={styles.page} data-testid="bag-page">
      <PageMeta title={'Shopping Bag'} robots={ROBOTS_PRIVATE} />
      <meta name="robots" content="noindex" />
      <Container size="wide">
        <CatalogueBreadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Shopping Bag' }]} />
        <p className="visually-hidden" role="status" aria-live="polite">
          {message.text}
        </p>
        <MergeNotice merge={merge} />
        {accountPending ? (
          <div className={styles.emptyWrap}>
            <h1 className={styles.title}>Shopping Bag</h1>
            <AccountBagStatus account={account} />
          </div>
        ) : empty ? (
          <div className={styles.emptyWrap}>
            <EmptyBag headingLevel="h1" />
          </div>
        ) : (
          <>
            <header className={styles.header}>
              <h1 className={styles.title}>Shopping Bag</h1>
              <p ref={focusTargetRef} tabIndex={-1} className={styles.count}>
                {pieces(resolved.itemCount)}
              </p>
            </header>
            <div className={styles.layout}>
              <section aria-labelledby="bag-items-heading" className={styles.items}>
                <h2 id="bag-items-heading" className="visually-hidden">
                  Pieces in your bag
                </h2>
                <ul className={styles.lines}>
                  {resolved.items.map((item) => (
                    <BagLineItem
                      key={item.key}
                      item={item}
                      layout="page"
                      onQuantityChange={changeQuantity}
                      onRemove={remove}
                      onMoveToWishlist={moveToWishlist}
                    />
                  ))}
                </ul>
                <Link to="/shop" className={styles.continue}>
                  <Icon icon={ArrowLeft} size={16} />
                  Continue Shopping
                </Link>
              </section>
              <aside aria-labelledby="bag-summary-heading" className={styles.summaryColumn}>
                <BagSummary
                  resolved={resolved}
                  heading={
                    <h2 id="bag-summary-heading" className={styles.summaryTitle}>
                      Order Summary
                    </h2>
                  }
                />
                <div className={styles.checkout}>
                  <CheckoutProceed ready={resolved.checkoutReady} size="lg" />
                </div>
              </aside>
            </div>
          </>
        )}
      </Container>
    </div>
  );
}
