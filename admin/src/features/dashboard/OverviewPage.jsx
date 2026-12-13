import { useCallback, useEffect } from 'react';
import { Boxes, FolderTree, Package, Plus, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { isValidOrderUuid } from '../../services/adapters/ordersAdapter.js';
import ui from '../../styles/adminUi.module.css';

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
  DRAFT: { label: 'Draft', tone: 'info' },
  MISSING_PRIMARY_IMAGE: { label: 'Missing primary image', tone: 'warning' },
};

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

export default function OverviewPage() {
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();

  useEffect(() => {
    document.title = adminPageTitle('Dashboard');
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

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Storefront catalogue, inventory, and customer summary for AYRA."
        actions={
          <button type="button" className={ui.btnSecondary} onClick={loadSummary}>
            <RefreshCw size={14} strokeWidth={1.6} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        }
      />

      {adapter.isPreview ? (
        <NoticeBanner tone="warning" title="Local Preview Mode">
          Showing sample local store data for review. Changes here are not saved to the live store.
        </NoticeBanner>
      ) : null}

      {loading ? <LoadingState variant="overview" label="Loading dashboard…" /> : null}
      {!loading && error ? <ErrorState message={error} onRetry={loadSummary} /> : null}

      {!loading && !error && summary ? (
        <>
          <nav className={styles.quickGrid} aria-label="Quick actions">
            <Link
              to={adminPath('/products/new')}
              className={`${styles.quickAction} ${styles.quickActionPrimary}`}
            >
              <span className={styles.quickIcon} aria-hidden="true">
                <Plus size={14} strokeWidth={1.8} />
              </span>
              <span>Add product</span>
            </Link>
            <Link to={adminPath('/orders')} className={styles.quickAction}>
              <span className={styles.quickIcon} aria-hidden="true">
                <Package size={14} strokeWidth={1.6} />
              </span>
              <span>Manage orders</span>
            </Link>
            <Link to={adminPath('/inventory')} className={styles.quickAction}>
              <span className={styles.quickIcon} aria-hidden="true">
                <Boxes size={14} strokeWidth={1.6} />
              </span>
              <span>Update stock</span>
            </Link>
            <Link to={adminPath('/categories')} className={styles.quickAction}>
              <span className={styles.quickIcon} aria-hidden="true">
                <FolderTree size={14} strokeWidth={1.6} />
              </span>
              <span>Manage categories</span>
            </Link>
          </nav>

          <section className={styles.kpiGrid} aria-label="Store metrics">
            <Link to={adminPath('/products')} className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Total Products</span>
              {isCount(products?.total) ? (
                <>
                  <span className={styles.kpiValue}>{products.total}</span>
                  <span className={styles.kpiNote}>
                    {isCount(products?.active) ? `${products.active} active` : '— active'}
                    {isCount(products?.draft) ? ` · ${products.draft} draft` : ''}
                    {isCount(products?.archived) ? ` · ${products.archived} archived` : ''}
                  </span>
                </>
              ) : (
                <>
                  <span className={styles.kpiUnavailable}>Unavailable</span>
                  <span className={styles.kpiNoteMuted}>Product summary unavailable</span>
                </>
              )}
            </Link>

            <Link to={adminPath('/categories')} className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Categories &amp; Collections</span>
              {isCount(taxonomy?.categories) && isCount(taxonomy?.collections) ? (
                <>
                  <span className={styles.kpiValue}>
                    {taxonomy.categories} / {taxonomy.collections}
                  </span>
                  <span className={styles.kpiNote}>
                    {taxonomy.categories} categories · {taxonomy.collections} collections
                  </span>
                </>
              ) : (
                <>
                  <span className={styles.kpiUnavailable}>Unavailable</span>
                  <span className={styles.kpiNoteMuted}>Taxonomy summary unavailable</span>
                </>
              )}
            </Link>

            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Customers</span>
              {isCount(customers?.total) ? (
                <>
                  <span className={styles.kpiValue}>{customers.total}</span>
                  <span className={styles.kpiNote}>Registered customer accounts</span>
                </>
              ) : (
                <>
                  <span className={styles.kpiUnavailable}>Unavailable</span>
                  <span className={styles.kpiNoteMuted}>Customer count unavailable</span>
                </>
              )}
            </div>

            <Link to={adminPath('/inventory')} className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Low-Stock Variants</span>
              {isCount(inventory?.lowStockVariants) ? (
                <>
                  <span className={styles.kpiValue}>{inventory.lowStockVariants}</span>
                  <span className={styles.kpiNote}>
                    {isCount(inventory?.outOfStockVariants)
                      ? `${inventory.outOfStockVariants} out of stock`
                      : '— out of stock'}
                    {isCount(inventory?.uninitializedVariants)
                      ? ` · ${inventory.uninitializedVariants} uninitialized`
                      : ''}
                    {isCount(inventory?.lowStockThreshold)
                      ? ` (≤ ${inventory.lowStockThreshold})`
                      : ''}
                  </span>
                </>
              ) : (
                <>
                  <span className={styles.kpiUnavailable}>Unavailable</span>
                  <span className={styles.kpiNoteMuted}>Variant stock summary unavailable</span>
                </>
              )}
            </Link>

            <Link to={adminPath('/orders')} className={styles.kpiCard}>
              <div className={styles.kpiHeader}>
                <span className={styles.kpiLabel}>
                  {isSandboxOrders ? 'Sandbox Orders' : 'Total Orders'}
                </span>
                {isSandboxOrders ? <Badge tone="neutral">Test Only</Badge> : null}
              </div>
              {ordersAvailable && isCount(orders?.total) ? (
                <>
                  <span className={styles.kpiValue}>{orders.total}</span>
                  <span className={styles.kpiNote}>
                    {isSandboxOrders ? 'Non-commercial sandbox records' : 'All recorded orders'}
                  </span>
                </>
              ) : (
                <>
                  <span className={styles.kpiUnavailable}>Unavailable</span>
                  <span className={styles.kpiNoteMuted}>Order storage not initialized</span>
                </>
              )}
            </Link>

            <Link to={adminPath('/orders')} className={styles.kpiCard}>
              <div className={styles.kpiHeader}>
                <span className={styles.kpiLabel}>
                  {isSandboxOrders ? 'Pending Sandbox Orders' : 'Pending Orders'}
                </span>
                {isSandboxOrders ? <Badge tone="neutral">Test Only</Badge> : null}
              </div>
              {ordersAvailable && isCount(orders?.pending) ? (
                <>
                  <span className={styles.kpiValue}>{orders.pending}</span>
                  <span className={styles.kpiNote}>Awaiting payment</span>
                </>
              ) : (
                <>
                  <span className={styles.kpiUnavailable}>Unavailable</span>
                  <span className={styles.kpiNoteMuted}>Order storage not initialized</span>
                </>
              )}
            </Link>
          </section>

          <section className={ui.panel} aria-labelledby="sales-heading">
            <div className={ui.panelHead}>
              <h2 id="sales-heading" className={ui.panelTitle}>
                Sales Overview
              </h2>
              <Badge tone="neutral">
                {sales?.available ? 'Live Commercial' : 'Commercial Purchasing Disabled'}
              </Badge>
            </div>
            <div className={ui.panelBody}>
              <div className={styles.unavailableBox}>
                <strong className={styles.unavailableTitle}>Sales data unavailable</strong>
                <p className={styles.unavailableCopy}>
                  Commercial purchasing is currently disabled. Live sales and revenue totals are not
                  active.
                </p>
              </div>
            </div>
          </section>

          <div className={ui.split2}>
            <section className={ui.panel} aria-labelledby="recent-orders-heading">
              <div className={ui.panelHead}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <h2 id="recent-orders-heading" className={ui.panelTitle}>
                    {isSandboxOrders ? 'Recent Sandbox Orders' : 'Recent Orders'}
                  </h2>
                  {isSandboxOrders ? <Badge tone="neutral">Sandbox Only</Badge> : null}
                </div>
                <Link to={adminPath('/orders')} className={ui.inlineActionLink}>
                  View all orders
                </Link>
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
                          <th scope="col">Order Status</th>
                          <th scope="col">Payment</th>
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
                            <td className={ui.subtext}>{order.paymentState || '—'}</td>
                            <td className={ui.subtext}>{order.fulfilmentState || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className={ui.panelBody}>
                    <p className={ui.subtext}>
                      {isSandboxOrders
                        ? 'No sandbox orders recorded yet.'
                        : 'No orders have been placed yet.'}
                    </p>
                  </div>
                )
              ) : (
                <div className={ui.panelBody}>
                  <div className={styles.unavailableBox}>
                    <strong className={styles.unavailableTitle}>Recent orders unavailable</strong>
                    <p className={styles.unavailableCopy}>
                      Order storage is not initialized on this environment.
                    </p>
                  </div>
                </div>
              )}
            </section>

            <section className={ui.panel} aria-labelledby="attention-heading">
              <div className={ui.panelHead}>
                <h2 id="attention-heading" className={ui.panelTitle}>
                  Products Requiring Attention
                </h2>
                <Link to={adminPath('/products')} className={ui.inlineActionLink}>
                  Browse products
                </Link>
              </div>
              <div
                className={ui.tableWrap}
                tabIndex={0}
                role="region"
                aria-label="Products requiring attention table"
              >
                <table className={ui.table}>
                  <thead>
                    <tr>
                      <th scope="col">Product</th>
                      <th scope="col">Reason</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attention.length ? (
                      attention.map((item) => {
                        const meta = ATTENTION_META[item.reason] || {
                          label: item.status || 'Needs review',
                          tone: 'warning',
                        };
                        return (
                          <tr key={item.publicId}>
                            <td>
                              <strong>{item.name}</strong>
                            </td>
                            <td>
                              <Badge tone={meta.tone}>{meta.label}</Badge>
                            </td>
                            <td>
                              <Link
                                to={adminPath(`/products/${item.publicId}`)}
                                className={`${ui.btnSecondary} ${ui.btnSm}`}
                              >
                                Review
                              </Link>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={3} className={ui.subtext}>
                          No draft products or missing primary images require attention.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      ) : null}
    </>
  );
}
