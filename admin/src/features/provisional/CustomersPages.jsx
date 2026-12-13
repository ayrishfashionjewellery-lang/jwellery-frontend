import { useEffect } from 'react';
import { Link, useParams } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { EmptyState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';

export function CustomersPage() {
  const adminPath = useAdminPath();
  useEffect(() => {
    document.title = adminPageTitle('Customers');
  }, []);

  return (
    <>
      <PageHeader
        eyebrow="Store"
        title="Customers Directory"
        description="Customer directory accounts will appear here once customer lookup endpoints are connected."
      />
      <NoticeBanner tone="warning" title="No Customer Records Exposed">
        Customer account directory endpoints are not connected yet. No personal data, emails, or
        order figures are displayed.
      </NoticeBanner>
      <section className={ui.panel}>
        <div className={ui.panelHead}>
          <h2 className={ui.panelTitle}>Customer Account Boundary</h2>
          <Badge tone="neutral">Unavailable</Badge>
        </div>
        <EmptyState
          title="Customer directory not connected"
          description="Customer search and account inspection await approved retention policies and backend endpoints."
          action={
            <Link
              to={adminPath('/customers/preview-boundary')}
              className={`${ui.btnSecondary} ${ui.btnSm}`}
            >
              Inspect Customer Detail Shell
            </Link>
          }
        />
      </section>
    </>
  );
}

export function CustomerDetailPage() {
  const { id } = useParams();
  const adminPath = useAdminPath();
  useEffect(() => {
    document.title = adminPageTitle('Customer Detail');
  }, []);

  return (
    <>
      <PageHeader
        eyebrow="Store · Customers"
        title={`Customer Profile: ${id}`}
        description="Customer account details will appear here once the directory API is connected."
        actions={
          <Link to={adminPath('/customers')} className={ui.btnSecondary}>
            Back to Customers
          </Link>
        }
      />
      <section className={ui.panel}>
        <div className={ui.panelBody}>
          <p className={ui.subtext}>
            Customer details remain unavailable until administrator directory endpoints are
            approved.
          </p>
        </div>
      </section>
    </>
  );
}
