import { useCallback, useEffect } from 'react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useBackendStatus } from '../../hooks/useBackendStatus.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useOrdersAdapter } from '../../hooks/useOrdersAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';

const PROBE_LABELS = { checking: 'Checking…', up: 'Available', down: 'Unavailable' };

export default function OverviewPage() {
  const adapter = useCatalogueAdapter();
  const ordersAdapter = useOrdersAdapter();
  const backendStatus = useBackendStatus();
  const adminPath = useAdminPath();

  useEffect(() => {
    document.title = adminPageTitle('Overview');
  }, []);

  const fetchSummary = useCallback((signal) => adapter.getDashboardSummary({ signal }), [adapter]);
  const { data: summary, loading, error, reload: loadSummary } = useAsyncResource(fetchSummary);

  const fetchOrderSummary = useCallback(
    async (signal) => {
      try {
        return await ordersAdapter.getOrderSummaryCounts({ signal });
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        return { available: false, totalOrders: null };
      }
    },
    [ordersAdapter],
  );
  const { data: orderSummary } = useAsyncResource(fetchOrderSummary, null);

  return (
    <>
      <PageHeader
        eyebrow="Operations Workspace"
        title="AYRA Catalogue & Operations Overview"
        description={
          adapter.isPreview
            ? 'Development preview summary using local sample fixtures. Live metrics awaiting Phase 16/17 APIs remain clearly unavailable.'
            : 'Live API overview reading Phase 14 system probes and Phase 16 catalogue projections.'
        }
        actions={
          <Link to={adminPath('/products')} className={ui.btnSecondary}>
            Browse Products
          </Link>
        }
      />

      {adapter.isPreview ? (
        <NoticeBanner tone="warning" title="Development Preview Dataset">
          Counts below reflect local sample fixtures, not live MongoDB orders, customer records, or
          verified stock balances.
        </NoticeBanner>
      ) : null}

      {loading ? <LoadingState variant="overview" label="Loading overview…" /> : null}
      {!loading && error ? <ErrorState message={error} onRetry={loadSummary} /> : null}

      {!loading && !error && summary ? (
        <>
          <nav className={ui.quickActions} aria-label="Quick operational actions">
            <Link to={adminPath('/products/new')} className={ui.btn}>
              Create Product
            </Link>
            <Link to={adminPath('/inventory')} className={ui.btnSecondary}>
              Manage Inventory
            </Link>
            <Link to={adminPath('/orders')} className={ui.btnSecondary}>
              Monitor Orders
            </Link>
            <Link to={adminPath('/reconciliation')} className={ui.btnSecondary}>
              Reconciliation
            </Link>
            <Link to={adminPath('/media')} className={ui.btnSecondary}>
              Media Library
            </Link>
          </nav>

          <section className={ui.strip} aria-label="Catalogue and system metrics">
            <div className={ui.stripItem}>
              <div className={ui.stripLabel}>Catalogue Products</div>
              <div className={ui.stripValue}>{summary.totalProducts}</div>
              <div className={ui.stripNote}>
                {summary.draftProducts !== null
                  ? `${summary.activeProducts} active · ${summary.draftProducts} draft · ${summary.archivedProducts} archived`
                  : `${summary.activeProducts} returned in public listing`}
              </div>
            </div>

            <div className={ui.stripItem}>
              <div className={ui.stripLabel}>
                {summary.verifiedSpecsCount !== null
                  ? 'Verified Material Specs'
                  : 'Taxonomy Coverage'}
              </div>
              <div className={ui.stripValue}>
                {summary.verifiedSpecsCount !== null
                  ? `${summary.verifiedSpecsCount} / ${summary.totalProducts}`
                  : `${summary.categoriesCount ?? 0} cats · ${summary.collectionsCount ?? 0} cols`}
              </div>
              <div className={ui.stripNote}>
                {summary.verifiedSpecsCount !== null
                  ? 'Supplier material verification required before launch'
                  : 'Specifications verified per piece inside Product Editor'}
              </div>
            </div>

            <div className={ui.stripItem}>
              <div className={ui.stripLabel}>Inventory Attention</div>
              <div className={ui.stripValue}>
                {summary.outOfStockOrMissingCount !== null
                  ? summary.outOfStockOrMissingCount + summary.lowStockVariantsCount
                  : summary.totalVariants !== null
                    ? `${summary.totalVariants} SKUs`
                    : 'Unavailable'}
              </div>
              <div className={ui.stripNote}>
                {summary.outOfStockOrMissingCount !== null
                  ? `${summary.outOfStockOrMissingCount} zero/missing · ${summary.lowStockVariantsCount} low stock`
                  : 'Inspect full stock matrix inside Inventory'}
              </div>
            </div>

            <div className={ui.stripItem}>
              <div className={ui.stripLabel}>Orders &amp; Monitoring (Phase 17)</div>
              <div className={ui.stripValue}>
                {orderSummary?.available ? orderSummary.totalOrders : 'Unavailable'}
              </div>
              <div className={ui.stripNote}>
                {orderSummary?.available ? (
                  <>
                    {orderSummary.awaitingPaymentCount} awaiting payment ·{' '}
                    {orderSummary.reconciliationCount} recon ·{' '}
                    <Link to={adminPath('/orders')} className={ui.inlineActionLink}>
                      Inspect orders
                    </Link>
                  </>
                ) : (
                  'Order & payment ledger deferred to Phase 17'
                )}
              </div>
            </div>
          </section>

          <div className={ui.split2}>
            <section className={ui.panel} aria-labelledby="attention-heading">
              <div className={ui.panelHead}>
                <h2 id="attention-heading" className={ui.panelTitle}>
                  Catalogue Attention &amp; Shortcuts
                </h2>
                <Badge tone="neutral">{adapter.isPreview ? 'Sample Queue' : 'API Queue'}</Badge>
              </div>
              <div
                className={ui.tableWrap}
                tabIndex={0}
                role="region"
                aria-label="Catalogue attention and shortcuts table"
              >
                <table className={ui.table}>
                  <thead>
                    <tr>
                      <th scope="col">Product</th>
                      <th scope="col">Compliance / Stock Note</th>
                      <th scope="col">Status</th>
                      <th scope="col">Shortcut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.attentionProducts.length ? (
                      summary.attentionProducts.map((item) => (
                        <tr key={item.publicId}>
                          <td>
                            <strong>{item.name}</strong>
                            <div className={ui.subtext}>
                              <code>{item.publicId}</code>
                            </div>
                          </td>
                          <td>{item.complianceNote || 'Needs material verification'}</td>
                          <td>
                            <Badge
                              tone={
                                item.status === 'active'
                                  ? 'success'
                                  : item.status === 'draft'
                                    ? 'info'
                                    : 'error'
                              }
                            >
                              {item.status}
                            </Badge>
                          </td>
                          <td>
                            <Link
                              to={adminPath(`/products/${item.publicId}`)}
                              className={`${ui.btnSecondary} ${ui.btnSm}`}
                            >
                              Open Editor
                            </Link>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className={ui.subtext}>
                          No immediate draft or missing-image alerts on the current page.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <div>
              <section className={ui.panel} aria-labelledby="probes-heading">
                <div className={ui.panelHead}>
                  <h2 id="probes-heading" className={ui.panelTitle}>
                    Runtime Probes &amp; Boundaries
                  </h2>
                </div>
                <div className={`${ui.panelBody} ${ui.probeList}`}>
                  <div className={ui.probeRow}>
                    <code>GET /api/v1/health</code>
                    <Badge
                      tone={
                        backendStatus.api === 'up'
                          ? 'success'
                          : backendStatus.api === 'checking'
                            ? 'info'
                            : 'warning'
                      }
                    >
                      {PROBE_LABELS[backendStatus.api]}
                    </Badge>
                  </div>
                  <div className={ui.probeRow}>
                    <code>GET /api/v1/ready</code>
                    <Badge
                      tone={
                        backendStatus.database === 'up'
                          ? 'success'
                          : backendStatus.database === 'checking'
                            ? 'info'
                            : 'warning'
                      }
                    >
                      {PROBE_LABELS[backendStatus.database]}
                    </Badge>
                  </div>
                  <div className={ui.probeRow}>
                    <span>Order Monitoring (Read-Only)</span>
                    <Badge tone={orderSummary?.available ? 'success' : 'neutral'}>
                      {orderSummary?.available ? 'Available' : 'Unavailable'}
                    </Badge>
                  </div>
                  <div className={ui.probeRow}>
                    <span>Commercial Payments &amp; Shipping</span>
                    <Badge tone="warning">Blocked</Badge>
                  </div>
                </div>
              </section>

              <section className={ui.panel} aria-labelledby="activity-heading">
                <div className={ui.panelHead}>
                  <h2 id="activity-heading" className={ui.panelTitle}>
                    Recent Admin Activity
                  </h2>
                </div>
                <div className={`${ui.panelBody} ${ui.probeList}`}>
                  {summary.recentActivity.length ? (
                    summary.recentActivity.map((entry) => (
                      <div key={entry.id} className={ui.subtext}>
                        <strong>{entry.sku}</strong> · {entry.delta} ({entry.reason}) —{' '}
                        {entry.timestamp}
                      </div>
                    ))
                  ) : (
                    <p className={ui.subtext}>
                      {adapter.isPreview
                        ? 'Preview activity entries update on local actions.'
                        : 'No recorded inventory adjustments found yet; full order & operational audit streams belong to Phase 17.'}
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
