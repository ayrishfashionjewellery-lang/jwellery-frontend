import { useCallback, useEffect } from 'react';
import {
  ArrowRight,
  Boxes,
  FolderTree,
  Gem,
  Image as ImageIcon,
  Inbox,
  Layers,
  Lock,
  Package,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import { Link } from 'react-router';

import welcomeRingImage from '../../../../client/src/assets/images/hero-slide-01-desktop.webp';
import Badge from '../../components/ui/Badge.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { isValidOrderUuid } from '../../services/adapters/ordersAdapter.js';
import ui from '../../styles/adminUi.module.css';
import { isSafeRenderableImageUrl } from '../../utils/formatters.js';

import styles from './OverviewPage.module.css';

const ORDER_STATE_LABELS = {
  awaiting_payment: 'Awaiting Payment',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

const ORDER_STATE_TONE = {
  awaiting_payment: 'warning',
  confirmed: 'success',
  cancelled: 'error',
  expired: 'neutral',
};

const ATTENTION_META = {
  DRAFT: {
    label: 'Draft',
    note: 'Draft listing · Ready for review',
  },
  MISSING_PRIMARY_IMAGE: {
    label: 'Needs photo',
    note: 'Missing primary product photo',
  },
};

const DONUT_RADIUS = 52;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

function formatShortDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return '—';
  }
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function InventoryDonut({ lowStock, outOfStock, uninitialized }) {
  const total = lowStock + outOfStock + uninitialized;
  const lowLen = total > 0 ? (lowStock / total) * DONUT_CIRCUMFERENCE : 0;
  const outLen = total > 0 ? (outOfStock / total) * DONUT_CIRCUMFERENCE : 0;
  const uninitLen = total > 0 ? (uninitialized / total) * DONUT_CIRCUMFERENCE : 0;

  return (
    <div className={styles.donutWrap}>
      <svg
        width="136"
        height="136"
        viewBox="0 0 136 136"
        role="img"
        aria-label={
          total > 0
            ? `${total} flagged variants: ${lowStock} low stock, ${outOfStock} out of stock, ${uninitialized} uninitialized`
            : 'No variant stock alerts'
        }
      >
        <circle
          cx="68"
          cy="68"
          r={DONUT_RADIUS}
          fill="none"
          stroke="#E9DFD0"
          strokeWidth="16"
        />
        {total > 0 && lowLen > 0 ? (
          <circle
            cx="68"
            cy="68"
            r={DONUT_RADIUS}
            fill="none"
            stroke="#B69B69"
            strokeWidth="16"
            strokeDasharray={`${lowLen} ${DONUT_CIRCUMFERENCE}`}
            strokeDashoffset="0"
            transform="rotate(-90 68 68)"
          />
        ) : null}
        {total > 0 && outLen > 0 ? (
          <circle
            cx="68"
            cy="68"
            r={DONUT_RADIUS}
            fill="none"
            stroke="#302A24"
            strokeWidth="16"
            strokeDasharray={`${outLen} ${DONUT_CIRCUMFERENCE}`}
            strokeDashoffset={-lowLen}
            transform="rotate(-90 68 68)"
          />
        ) : null}
        {total > 0 && uninitLen > 0 ? (
          <circle
            cx="68"
            cy="68"
            r={DONUT_RADIUS}
            fill="none"
            stroke="#D6C7AF"
            strokeWidth="16"
            strokeDasharray={`${uninitLen} ${DONUT_CIRCUMFERENCE}`}
            strokeDashoffset={-(lowLen + outLen)}
            transform="rotate(-90 68 68)"
          />
        ) : null}
      </svg>
      <div className={styles.donutCenter}>
        <span className={styles.donutValue}>{total}</span>
        <span className={styles.donutLabel}>{total === 1 ? 'Variant' : 'Variants'}</span>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const adapter = useCatalogueAdapter();
  const { user } = useAuth();
  const adminPath = useAdminPath();

  useEffect(() => {
    document.title = adminPageTitle('Overview');
  }, []);

  const fetchSummary = useCallback((signal) => adapter.getDashboardSummary({ signal }), [adapter]);
  const { data: summary, loading, error, reload: loadSummary } = useAsyncResource(fetchSummary);

  const products = summary?.products;
  const taxonomy = summary?.taxonomy;
  const customers = summary?.customers;
  const orders = summary?.orders;
  const inventory = summary?.inventory;
  const attention = summary?.attention || [];
  const sales = summary?.sales;

  const isSandboxOrders = orders?.scope === 'sandbox';
  const ordersAvailable = orders?.available === true;
  const recentOrders = Array.isArray(orders?.recent) ? orders.recent : [];

  const invAvailable =
    isCount(inventory?.lowStockVariants) &&
    isCount(inventory?.outOfStockVariants) &&
    isCount(inventory?.uninitializedVariants);

  const lowStockCount = invAvailable ? inventory.lowStockVariants : 0;
  const outOfStockCount = invAvailable ? inventory.outOfStockVariants : 0;
  const uninitializedCount = invAvailable ? inventory.uninitializedVariants : 0;
  const totalVariantAlerts = lowStockCount + outOfStockCount + uninitializedCount;
  const stockThreshold = isCount(inventory?.lowStockThreshold) ? inventory.lowStockThreshold : 3;

  const adminGreetingName = user?.fullName || 'Ayrish Jewels Admin';

  return (
    <div className={styles.overviewRoot}>
      <header className={styles.pageHead}>
        <div className={styles.titleBlock}>
          <h1 className={styles.pageTitle}>Overview</h1>
          <p className={styles.pageDesc}>Catalogue readiness, variant stock, and store activity.</p>
        </div>

        <div className={styles.headActions}>
          <button
            type="button"
            className={styles.refreshBtn}
            onClick={loadSummary}
            aria-label="Refresh dashboard"
          >
            <RefreshCw size={14} strokeWidth={1.65} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <Link to={adminPath('/products/new')} className={styles.primaryCta}>
            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
            <span>Add Product</span>
          </Link>
        </div>
      </header>

      {adapter.isPreview ? (
        <NoticeBanner tone="warning" title="Local Preview Mode">
          Showing sample local store data for review. Changes here are not saved to the live store.
        </NoticeBanner>
      ) : null}

      {loading ? <LoadingState variant="overview" label="Loading dashboard…" /> : null}
      {!loading && error ? <ErrorState message={error} onRetry={loadSummary} /> : null}

      {!loading && !error && summary ? (
        <>
          <section className={styles.heroBento} aria-label="Welcome and quick actions">
            <div className={styles.welcomeBanner}>
              <div className={styles.welcomeCopy}>
                <div>
                  <div className={styles.welcomeKicker}>Store Atelier</div>
                  <h2 className={styles.welcomeHeading}>Welcome back, {adminGreetingName}.</h2>
                  <p className={styles.welcomeSub}>
                    Curate collections, review draft listings, and monitor variant stock in one place.
                  </p>
                </div>
                <Link to={adminPath('/products')} className={styles.welcomeCta}>
                  <span>Manage Catalogue</span>
                  <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
              <div className={styles.welcomePhoto} aria-hidden="true">
                <img
                  src={welcomeRingImage}
                  alt=""
                  className={styles.welcomePhotoImg}
                  decoding="async"
                />
              </div>
            </div>

            <nav className={styles.quickBento} aria-label="Quick actions">
              <Link to={adminPath('/products/new')} className={styles.quickTile}>
                <span className={styles.quickTileIcon} aria-hidden="true">
                  <Plus size={16} strokeWidth={1.75} />
                </span>
                <span className={styles.quickTileCopy}>
                  <span className={styles.quickTileLabel}>Add product</span>
                  <span className={styles.quickTileHint}>New catalogue listing</span>
                </span>
                <ArrowRight
                  className={styles.quickTileArrow}
                  size={15}
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </Link>
              <Link to={adminPath('/orders')} className={styles.quickTile}>
                <span className={styles.quickTileIcon} aria-hidden="true">
                  <Package size={16} strokeWidth={1.65} />
                </span>
                <span className={styles.quickTileCopy}>
                  <span className={styles.quickTileLabel}>Manage orders</span>
                  <span className={styles.quickTileHint}>Review and fulfil</span>
                </span>
                <ArrowRight
                  className={styles.quickTileArrow}
                  size={15}
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </Link>
              <Link to={adminPath('/inventory')} className={styles.quickTile}>
                <span className={styles.quickTileIcon} aria-hidden="true">
                  <Boxes size={16} strokeWidth={1.65} />
                </span>
                <span className={styles.quickTileCopy}>
                  <span className={styles.quickTileLabel}>Update stock</span>
                  <span className={styles.quickTileHint}>Variant availability</span>
                </span>
                <ArrowRight
                  className={styles.quickTileArrow}
                  size={15}
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </Link>
              <Link to={adminPath('/media')} className={styles.quickTile}>
                <span className={styles.quickTileIcon} aria-hidden="true">
                  <ImageIcon size={16} strokeWidth={1.65} />
                </span>
                <span className={styles.quickTileCopy}>
                  <span className={styles.quickTileLabel}>Manage media</span>
                  <span className={styles.quickTileHint}>Photos and assets</span>
                </span>
                <ArrowRight
                  className={styles.quickTileArrow}
                  size={15}
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </Link>
            </nav>
          </section>

          <section className={styles.metricsBento} aria-label="Business metrics">
            <Link to={adminPath('/products')} className={styles.metricHero}>
              <div className={styles.metricTop}>
                <span>Total Products</span>
                <Gem size={15} strokeWidth={1.65} aria-hidden="true" />
              </div>
              {isCount(products?.total) ? (
                <div className={styles.metricBottom}>
                  <span className={styles.metricHeroValue}>{products.total}</span>
                  <span className={styles.metricHeroSub}>
                    {isCount(products?.active) ? `${products.active} active` : '— active'}
                    {isCount(products?.draft) ? ` · ${products.draft} draft` : ''}
                    {isCount(products?.archived) ? ` · ${products.archived} archived` : ''}
                  </span>
                </div>
              ) : (
                <div className={styles.metricBottom}>
                  <span className={styles.metricUnavailable}>Unavailable</span>
                  <span className={styles.metricHeroSub}>Product summary unavailable</span>
                </div>
              )}
            </Link>

            <Link to={adminPath('/categories')} className={styles.metricCard}>
              <div className={styles.metricTop}>
                <span>Categories</span>
                <FolderTree size={14} strokeWidth={1.65} aria-hidden="true" />
              </div>
              {isCount(taxonomy?.categories) ? (
                <div className={styles.metricBottom}>
                  <span className={styles.metricValue}>{taxonomy.categories}</span>
                  <span className={styles.metricSub}>Primary groups</span>
                </div>
              ) : (
                <div className={styles.metricBottom}>
                  <span className={styles.metricUnavailable}>Unavailable</span>
                  <span className={styles.metricSubMuted}>Category summary unavailable</span>
                </div>
              )}
            </Link>

            <Link to={adminPath('/collections')} className={styles.metricCard}>
              <div className={styles.metricTop}>
                <span>Collections</span>
                <Layers size={14} strokeWidth={1.65} aria-hidden="true" />
              </div>
              {isCount(taxonomy?.collections) ? (
                <div className={styles.metricBottom}>
                  <span className={styles.metricValue}>{taxonomy.collections}</span>
                  <span className={styles.metricSub}>Curated edits</span>
                </div>
              ) : (
                <div className={styles.metricBottom}>
                  <span className={styles.metricUnavailable}>Unavailable</span>
                  <span className={styles.metricSubMuted}>Collection summary unavailable</span>
                </div>
              )}
            </Link>

            <Link to={adminPath('/orders')} className={styles.metricCard}>
              <div className={styles.metricTop}>
                <span>{isSandboxOrders ? 'Sandbox Orders' : 'Orders'}</span>
                <Package size={14} strokeWidth={1.65} aria-hidden="true" />
              </div>
              {ordersAvailable && isCount(orders?.total) ? (
                <div className={styles.metricBottom}>
                  <span className={styles.metricValue}>{orders.total}</span>
                  <span className={styles.metricSub}>
                    {isCount(orders?.pending) ? `${orders.pending} awaiting payment · ` : ''}
                    {isSandboxOrders ? 'Non-commercial sandbox' : 'All recorded orders'}
                  </span>
                </div>
              ) : (
                <div className={styles.metricBottom}>
                  <span className={styles.metricUnavailable}>Unavailable</span>
                  <span className={styles.metricSubMuted}>Order storage not initialized</span>
                </div>
              )}
            </Link>

            <div className={styles.metricCard}>
              <div className={styles.metricTop}>
                <span>Customers</span>
                <Users size={14} strokeWidth={1.65} aria-hidden="true" />
              </div>
              {isCount(customers?.total) ? (
                <div className={styles.metricBottom}>
                  <span className={styles.metricValue}>{customers.total}</span>
                  <span className={styles.metricSub}>Registered customer accounts</span>
                </div>
              ) : (
                <div className={styles.metricBottom}>
                  <span className={styles.metricUnavailable}>Unavailable</span>
                  <span className={styles.metricSubMuted}>Customer count unavailable</span>
                </div>
              )}
            </div>

            <Link to={adminPath('/inventory')} className={styles.metricCard}>
              <div className={styles.metricTop}>
                <span>Stock Availability</span>
                <Boxes size={14} strokeWidth={1.65} aria-hidden="true" />
              </div>
              {invAvailable ? (
                <div className={styles.metricBottom}>
                  <span className={styles.metricValue}>{totalVariantAlerts}</span>
                  <span className={styles.metricSub}>
                    {lowStockCount} low · {outOfStockCount} out · {uninitializedCount} unset (≤{' '}
                    {stockThreshold})
                  </span>
                </div>
              ) : (
                <div className={styles.metricBottom}>
                  <span className={styles.metricUnavailable}>Unavailable</span>
                  <span className={styles.metricSubMuted}>Variant stock summary unavailable</span>
                </div>
              )}
            </Link>
          </section>

          <section className={styles.analyticsBento} aria-label="Sales and inventory analytics">
            <article className={styles.panel} aria-labelledby="sales-heading">
              <div className={styles.panelHead}>
                <h2 id="sales-heading" className={styles.panelTitle}>
                  Sales Overview
                </h2>
                <span className={styles.panelMeta}>
                  {sales?.available ? 'Live commercial' : 'Commercial status'}
                </span>
              </div>
              <div className={styles.salesUnavailable}>
                <div className={styles.stateIconBox} aria-hidden="true">
                  <Lock size={17} strokeWidth={1.65} />
                </div>
                <div>
                  <strong className={styles.stateHeading}>Sales data unavailable</strong>
                  <p className={styles.stateDesc}>
                    Commercial purchasing is currently disabled on this storefront. Live revenue and
                    order curves activate once checkout is enabled.
                  </p>
                </div>
              </div>
            </article>

            <article className={styles.panel} aria-labelledby="inventory-heading">
              <div className={styles.panelHead}>
                <h2 id="inventory-heading" className={styles.panelTitle}>
                  Inventory Health
                </h2>
                <span className={styles.panelMeta}>Variant stock distribution</span>
              </div>

              {invAvailable ? (
                <>
                  <div className={styles.inventoryBody}>
                    <InventoryDonut
                      lowStock={lowStockCount}
                      outOfStock={outOfStockCount}
                      uninitialized={uninitializedCount}
                    />
                    <div className={styles.inventoryLegend}>
                      <div className={styles.legendRow}>
                        <span className={styles.legendLeft}>
                          <span
                            className={styles.legendDot}
                            style={{ backgroundColor: '#B69B69' }}
                            aria-hidden="true"
                          />
                          <span>Low stock (≤ {stockThreshold} units)</span>
                        </span>
                        <span className={styles.legendCount}>
                          {lowStockCount} {lowStockCount === 1 ? 'variant' : 'variants'}
                        </span>
                      </div>
                      <div className={styles.legendRow}>
                        <span className={styles.legendLeft}>
                          <span
                            className={styles.legendDot}
                            style={{ backgroundColor: '#302A24' }}
                            aria-hidden="true"
                          />
                          <span>Out of stock</span>
                        </span>
                        <span className={styles.legendCount}>
                          {outOfStockCount} {outOfStockCount === 1 ? 'variant' : 'variants'}
                        </span>
                      </div>
                      <div className={styles.legendRow}>
                        <span className={styles.legendLeft}>
                          <span
                            className={styles.legendDot}
                            style={{ backgroundColor: '#E9DFD0' }}
                            aria-hidden="true"
                          />
                          <span>Stock uninitialized</span>
                        </span>
                        <span className={styles.legendCount}>
                          {uninitializedCount} {uninitializedCount === 1 ? 'variant' : 'variants'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className={styles.distinctionBar}>
                    <span>
                      <strong>{isCount(products?.total) ? products.total : '—'} products</strong>{' '}
                      across{' '}
                      <strong>
                        {totalVariantAlerts} flagged{' '}
                        {totalVariantAlerts === 1 ? 'variant' : 'variants'}
                      </strong>
                    </span>
                    <Link to={adminPath('/inventory')} className={styles.inlineLink}>
                      Review inventory →
                    </Link>
                  </div>
                </>
              ) : (
                <div className={styles.salesUnavailable}>
                  <div className={styles.stateIconBox} aria-hidden="true">
                    <Boxes size={17} strokeWidth={1.65} />
                  </div>
                  <div>
                    <strong className={styles.stateHeading}>Inventory health unavailable</strong>
                    <p className={styles.stateDesc}>
                      Variant stock counts could not be retrieved from the catalogue database.
                    </p>
                  </div>
                </div>
              )}
            </article>
          </section>

          <section className={styles.opsBento} aria-label="Operations queues">
            <article className={styles.panel} aria-labelledby="attention-heading">
              <div className={styles.panelHead}>
                <h2 id="attention-heading" className={styles.panelTitle}>
                  Products Requiring Attention
                </h2>
                <Link to={adminPath('/products')} className={styles.inlineLink}>
                  Browse products →
                </Link>
              </div>

              {attention.length > 0 ? (
                <ul className={styles.attentionList}>
                  {attention.map((item) => {
                    const meta = ATTENTION_META[item.reason] || {
                      label: item.status || 'Needs review',
                      note: 'Requires catalogue review',
                    };
                    const safeThumb = isSafeRenderableImageUrl(item.thumbnailUrl)
                      ? item.thumbnailUrl
                      : null;
                    const initials = String(item.name || 'AY')
                      .trim()
                      .slice(0, 2)
                      .toUpperCase();
                    return (
                      <li key={item.publicId} className={styles.attentionRow}>
                        {safeThumb ? (
                          <img
                            src={safeThumb}
                            alt={item.name}
                            className={styles.thumbImg}
                            decoding="async"
                          />
                        ) : (
                          <div className={styles.thumbFallback} aria-hidden="true">
                            {initials}
                          </div>
                        )}
                        <div className={styles.attentionMain}>
                          <span className={styles.attentionName}>{item.name}</span>
                          <span className={styles.attentionMeta}>{meta.note}</span>
                        </div>
                        <span className={styles.attentionPill}>{meta.label}</span>
                        <Link
                          to={adminPath(`/products/${item.publicId}`)}
                          className={styles.manageBtn}
                        >
                          Manage
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className={styles.emptyBox}>
                  <div className={styles.stateIconBox} aria-hidden="true">
                    <Gem size={17} strokeWidth={1.6} />
                  </div>
                  <strong className={styles.stateHeading}>Catalogue looks healthy</strong>
                  <p className={styles.emptySub}>
                    No draft products or missing primary images require attention.
                  </p>
                </div>
              )}
            </article>

            <article className={styles.panel} aria-labelledby="recent-orders-heading">
              <div className={styles.panelHead}>
                <h2 id="recent-orders-heading" className={styles.panelTitle}>
                  {isSandboxOrders ? 'Recent Sandbox Orders' : 'Recent Orders'}
                </h2>
                <span className={styles.panelMeta}>
                  {isSandboxOrders ? 'Sandbox scope' : 'Order log'}
                </span>
              </div>

              {ordersAvailable ? (
                recentOrders.length > 0 ? (
                  <div
                    className={ui.tableWrap}
                    tabIndex={0}
                    role="region"
                    aria-label="Recent sandbox orders table"
                  >
                    <table className={ui.table}>
                      <thead>
                        <tr>
                          <th scope="col">Order</th>
                          <th scope="col">Placed</th>
                          <th scope="col">Status</th>
                          <th scope="col">Fulfilment</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentOrders.map((order) => (
                          <tr key={order.id}>
                            <td>
                              {isValidOrderUuid(order.id) ? (
                                <Link
                                  to={adminPath(`/orders/${order.id}`)}
                                  className={ui.inlineActionLink}
                                >
                                  #{String(order.id).slice(0, 8)}
                                </Link>
                              ) : (
                                <code>{order.id}</code>
                              )}
                            </td>
                            <td className={ui.subtext}>{formatShortDate(order.placedAt)}</td>
                            <td>
                              <Badge tone={ORDER_STATE_TONE[order.orderState] || 'neutral'}>
                                {ORDER_STATE_LABELS[order.orderState] || order.orderState}
                              </Badge>
                            </td>
                            <td className={ui.subtext}>{order.fulfilmentState || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className={styles.emptyBox}>
                    <div className={styles.stateIconBox} aria-hidden="true">
                      <Inbox size={17} strokeWidth={1.6} />
                    </div>
                    <strong className={styles.stateHeading}>
                      {isSandboxOrders ? 'No sandbox orders recorded' : 'No orders placed yet'}
                    </strong>
                    <p className={styles.emptySub}>
                      {isSandboxOrders
                        ? 'Test checkout orders appear here and remain isolated from commercial sales.'
                        : 'Customer orders will appear here once placed.'}
                    </p>
                    <Link to={adminPath('/orders')} className={styles.inlineLink}>
                      View all orders →
                    </Link>
                  </div>
                )
              ) : (
                <div className={styles.emptyBox}>
                  <div className={styles.stateIconBox} aria-hidden="true">
                    <Inbox size={17} strokeWidth={1.6} />
                  </div>
                  <strong className={styles.stateHeading}>Recent orders unavailable</strong>
                  <p className={styles.emptySub}>
                    Order storage is not initialized on this environment.
                  </p>
                </div>
              )}
            </article>
          </section>
        </>
      ) : null}
    </div>
  );
}
