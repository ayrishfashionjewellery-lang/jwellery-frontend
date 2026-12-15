import { useCallback, useEffect } from 'react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useBackendStatus } from '../../hooks/useBackendStatus.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useOrdersAdapter } from '../../hooks/useOrdersAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';

const PROBE_LABELS = { checking: 'Checking…', up: 'Available', down: 'Unavailable' };

/**
 * Technical diagnostics and environment boundaries relocated from the owner Dashboard
 * into Advanced -> System Health.
 */
export default function SystemHealthPage() {
  const adapter = useCatalogueAdapter();
  const ordersAdapter = useOrdersAdapter();
  const backendStatus = useBackendStatus();
  const adminPath = useAdminPath();

  useEffect(() => {
    document.title = 'System Health · Ayrish Jewels Admin';
  }, []);

  const fetchOrderHealth = useCallback(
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
  const { data: orderSummary } = useAsyncResource(fetchOrderHealth, null);

  return (
    <>
      <PageHeader
        eyebrow="Advanced"
        title="System Health &amp; Diagnostics"
        description="Runtime service availability, storage status, and environment boundaries."
        actions={
          <Link to={adminPath('/reconciliation')} className={ui.btnSecondary}>
            Order Reconciliation
          </Link>
        }
      />

      <div className={ui.split2}>
        <section className={ui.panel} aria-labelledby="system-probes-heading">
          <div className={ui.panelHead}>
            <h2 id="system-probes-heading" className={ui.panelTitle}>
              Service &amp; Storage Probes
            </h2>
            <Badge tone={adapter.isPreview ? 'warning' : 'info'}>
              {adapter.isPreview ? 'Local Preview Mode' : 'Live API Mode'}
            </Badge>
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
              <span>Order Ledger (Read-Only)</span>
              <Badge tone={orderSummary?.available ? 'success' : 'neutral'}>
                {orderSummary?.available ? 'Available' : 'Unavailable'}
              </Badge>
            </div>
            <div className={ui.probeRow}>
              <span>Commercial Payments &amp; Shipping</span>
              <Badge tone="warning">Disabled</Badge>
            </div>
          </div>
        </section>

        <section className={ui.panel} aria-labelledby="system-env-heading">
          <div className={ui.panelHead}>
            <h2 id="system-env-heading" className={ui.panelTitle}>
              Environment Boundary
            </h2>
          </div>
          <div className={ui.panelBody}>
            <dl className={ui.kvGrid}>
              <div className={ui.kvItem}>
                <dt className={ui.kvLabel}>Data Mode</dt>
                <dd className={ui.kvValue}>
                  {adapter.isPreview
                    ? 'Local sample dataset (not persisted)'
                    : 'Connected to /api/v1'}
                </dd>
              </div>
              <div className={ui.kvItem}>
                <dt className={ui.kvLabel}>Order Monitoring</dt>
                <dd className={ui.kvValue}>
                  {orderSummary?.available
                    ? `${orderSummary.totalOrders} recorded · ${orderSummary.reconciliationCount ?? 0} flagged`
                    : 'Storage unavailable'}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </>
  );
}
