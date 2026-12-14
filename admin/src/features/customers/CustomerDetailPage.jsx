import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Copy, LockKeyhole, MapPin, Package, ShieldAlert, User } from 'lucide-react';
import { Link, useParams } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useBusinessAdapter } from '../../hooks/useBusinessAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { initialsForName, sanitizeCustomerRecord } from '../../services/adapters/adm03Roles.js';
import ui from '../../styles/adminUi.module.css';
import { formatExactInrFromPaise } from '../../utils/formatters.js';

import styles from './CustomersStudio.module.css';

const STATUS_BADGE = {
  active: { label: 'Active', tone: 'success' },
  disabled: { label: 'Disabled', tone: 'neutral' },
  suspended: { label: 'Suspended', tone: 'warning' },
};

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

function formatDateTime(value) {
  const ts = Date.parse(value ?? '');
  return Number.isFinite(ts) ? dateFmt.format(new Date(ts)) : 'Unavailable';
}

export default function CustomerDetailPage() {
  const { customerId, id } = useParams();
  const targetId = customerId || id;
  const business = useBusinessAdapter();
  const adminPath = useAdminPath();

  const directorySupported = business.capabilities?.customersDirectory !== false;

  const [notice, setNotice] = useState(null);
  const [notesDraft, setNotesDraft] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);

  useEffect(() => {
    document.title = adminPageTitle('Customer Profile');
  }, []);

  const loadCustomer = useCallback(
    async (signal) => {
      if (!directorySupported) return { unavailable: true, customer: null };
      const res = await business.getCustomer(targetId, { signal });
      return {
        unavailable: false,
        customer: sanitizeCustomerRecord(res?.customer || res),
        capabilities: res?.capabilities,
      };
    },
    [business, directorySupported, targetId],
  );

  const { data, loading, error, reload } = useAsyncResource(loadCustomer);
  const unavailable = !directorySupported || Boolean(data?.unavailable);
  const customer = unavailable ? null : data?.customer;
  const lifecycleSupported = business.isIntegrated
    ? data?.capabilities?.lifecycleSupported === true && customer?.status !== 'suspended'
    : Boolean(business.capabilities?.customerAccountLifecycle);
  const notesSupported = business.isIntegrated
    ? data?.capabilities?.notesSupported === true
    : Boolean(business.capabilities?.customerNotes);
  const notesValue = notesDraft ?? (typeof customer?.notes === 'string' ? customer.notes : '');

  const handleCopy = async (value, label) => {
    if (!value) return;
    try {
      await navigator.clipboard?.writeText(value);
      setNotice({ tone: 'info', text: `Copied ${label}: ${value}` });
    } catch {
      setNotice({ tone: 'info', text: `${label}: ${value}` });
    }
  };

  const handleSaveNotes = async (event) => {
    event.preventDefault();
    if (!notesSupported || !customer || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      await business.updateCustomerAccount(customer.id, { notes: notesValue });
      setNotesDraft(null);
      reload();
      setNotice({ tone: 'success', text: 'Customer notes updated.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to save customer notes.' });
    } finally {
      setSaving(false);
    }
  };

  const handleApplyStatus = async () => {
    if (!lifecycleSupported || !confirmAction || !customer || saving) return;
    if (business.isIntegrated && reason.trim().length < 5) return;
    setSaving(true);
    setNotice(null);
    try {
      await business.updateCustomerAccount(customer.id, {
        status: confirmAction.nextStatus,
        reason: reason.trim(),
        expectedStatus: customer.status,
      });
      reload();
      setNotice({
        tone: 'success',
        text: `Customer account status changed to ${confirmAction.nextStatus}.`,
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to update account status.' });
    } finally {
      setConfirmAction(null);
      setReason('');
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.studioRoot}>
        <LoadingState label="Loading customer profile…" rows={5} />
      </div>
    );
  }

  if (unavailable) {
    return (
      <div className={styles.studioRoot}>
        <Link to={adminPath('/customers')} className={styles.backLink}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Customers</span>
        </Link>
        <header className={styles.pageHead}>
          <div className={styles.titleGroup}>
            <span className={styles.eyebrow}>Business · Customers</span>
            <h1 className={styles.pageTitle}>Customer Profile</h1>
          </div>
        </header>
        <NoticeBanner tone="warning" title="Customer profile unavailable">
          Customer detail endpoints are not connected yet. Personal records, addresses, and account
          controls remain protected and hidden.
        </NoticeBanner>
        <section className={styles.panel}>
          <EmptyState
            icon={User}
            title="Customer details unavailable"
            description="No customer identity, spending, or authentication records are exposed."
          />
        </section>
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div className={styles.studioRoot}>
        <Link to={adminPath('/customers')} className={styles.backLink}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Customers</span>
        </Link>
        <ErrorState
          title="Could not load customer profile"
          message={error || 'Customer record was not found.'}
          onRetry={reload}
        />
      </div>
    );
  }

  const statusInfo = STATUS_BADGE[customer.status] || {
    label: customer.status || 'Unknown',
    tone: 'neutral',
  };
  const orderCount = Number.isSafeInteger(customer.orderCount) ? customer.orderCount : null;
  const spentPaise = Number.isSafeInteger(customer.totalSpentPaise)
    ? customer.totalSpentPaise
    : null;
  const avgOrderPaise =
    orderCount && orderCount > 0 && spentPaise !== null
      ? Math.round(spentPaise / orderCount)
      : null;
  const orders = Array.isArray(customer.orders) ? customer.orders : [];
  const addresses = Array.isArray(customer.addresses) ? customer.addresses : [];

  return (
    <div className={styles.studioRoot}>
      <Link to={adminPath('/customers')} className={styles.backLink}>
        <ArrowLeft size={15} aria-hidden="true" />
        <span>Back to Customers</span>
      </Link>

      <header className={styles.pageHead}>
        <div className={styles.customerCell}>
          <span className={`${styles.avatar} ${styles.avatarLarge}`} aria-hidden="true">
            {initialsForName(customer.fullName)}
          </span>
          <div className={styles.titleGroup}>
            <span className={styles.eyebrow}>Business · Customer Profile</span>
            <h1 className={styles.pageTitle}>{customer.fullName}</h1>
            <p className={styles.pageDesc}>
              Registered {formatDateTime(customer.registeredAt)} · ID {customer.id}
            </p>
          </div>
        </div>
        <div className={styles.headActions}>
          <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
        </div>
      </header>

      {business.isPreview ? (
        <NoticeBanner tone="info" title="Preview Mode — Private Customer View">
          Passwords, tokens, and internal authentication identifiers are strictly excluded. Account
          activation, deactivation, and notes remain unavailable until approved backend contracts
          ship.
        </NoticeBanner>
      ) : null}

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <div className={styles.detailGrid}>
        <div className={styles.detailCol}>
          <section className={styles.panel} aria-labelledby="cust-identity-heading">
            <div className={styles.panelHead}>
              <h2 id="cust-identity-heading">Identity & Contact</h2>
              <Badge tone={customer.emailVerified ? 'success' : 'neutral'}>
                {customer.emailVerified ? 'Email verified' : 'Email unverified'}
              </Badge>
            </div>
            <div className={styles.panelBody}>
              <dl className={styles.dlGrid}>
                <div className={styles.dlItem}>
                  <dt>Full name</dt>
                  <dd>{customer.fullName}</dd>
                </div>
                <div className={styles.dlItem}>
                  <dt>Account status</dt>
                  <dd>{statusInfo.label}</dd>
                </div>
                <div className={styles.dlItem}>
                  <dt>Email address</dt>
                  <dd>
                    {customer.email ? (
                      <button
                        type="button"
                        className={styles.copyBtn}
                        onClick={() => handleCopy(customer.email, 'email')}
                      >
                        <span>{customer.email}</span>
                        <Copy size={12} aria-hidden="true" />
                      </button>
                    ) : (
                      'Unavailable'
                    )}
                  </dd>
                </div>
                <div className={styles.dlItem}>
                  <dt>Phone number</dt>
                  <dd>
                    {customer.phone ? (
                      <button
                        type="button"
                        className={styles.copyBtn}
                        onClick={() => handleCopy(customer.phone, 'phone')}
                      >
                        <span>{customer.phone}</span>
                        <Copy size={12} aria-hidden="true" />
                      </button>
                    ) : (
                      'Not provided'
                    )}
                  </dd>
                </div>
                <div className={styles.dlItem}>
                  <dt>Registered</dt>
                  <dd>{formatDateTime(customer.registeredAt)}</dd>
                </div>
                <div className={styles.dlItem}>
                  <dt>Last order</dt>
                  <dd>
                    {customer.lastOrderAt
                      ? formatDateTime(customer.lastOrderAt)
                      : business.isIntegrated
                        ? 'Unavailable'
                        : 'None yet'}
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="cust-orders-heading">
            <div className={styles.panelHead}>
              <h2 id="cust-orders-heading">Order History</h2>
              <span className={styles.subMeta}>
                {orderCount === null
                  ? 'Count unavailable'
                  : `${orderCount} ${orderCount === 1 ? 'order' : 'orders'}`}
              </span>
            </div>
            {orders.length === 0 ? (
              <div className={styles.panelBody}>
                <EmptyState
                  icon={Package}
                  title="No orders placed yet"
                  description="Completed and pending orders for this customer will appear here."
                />
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Date</th>
                      <th scope="col">Items</th>
                      <th scope="col">Status</th>
                      <th scope="col">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((ord) => (
                      <tr key={ord.id}>
                        <td>
                          <Link
                            to={adminPath(`/orders/${encodeURIComponent(ord.id)}`)}
                            className={styles.customerNameLink}
                          >
                            {ord.orderNumber || ord.id}
                          </Link>
                        </td>
                        <td className={styles.tabular}>{formatDateTime(ord.placedAt)}</td>
                        <td>
                          {ord.itemsSummary ||
                            (Number.isInteger(ord.itemCount)
                              ? `${ord.itemCount} items`
                              : 'Unavailable')}
                        </td>
                        <td>
                          <Badge tone="neutral">{ord.orderState || 'recorded'}</Badge>
                          {ord.sandbox ? <Badge tone="neutral">Sandbox</Badge> : null}
                        </td>
                        <td className={styles.tabular}>
                          {Number.isSafeInteger(ord.totalPaise)
                            ? formatExactInrFromPaise(ord.totalPaise)
                            : 'Unavailable'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className={styles.detailCol}>
          <section className={styles.panel} aria-labelledby="cust-spend-heading">
            <div className={styles.panelHead}>
              <h2 id="cust-spend-heading">Spending Summary</h2>
            </div>
            <div className={styles.panelBody}>
              <dl className={styles.dlGrid}>
                <div className={styles.dlItem}>
                  <dt>Total spending</dt>
                  <dd className={styles.tabular}>
                    {spentPaise !== null ? formatExactInrFromPaise(spentPaise) : 'Unavailable'}
                  </dd>
                </div>
                <div className={styles.dlItem}>
                  <dt>Average order value</dt>
                  <dd className={styles.tabular}>
                    {avgOrderPaise !== null
                      ? formatExactInrFromPaise(avgOrderPaise)
                      : 'Unavailable'}
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="cust-addr-heading">
            <div className={styles.panelHead}>
              <h2 id="cust-addr-heading">Saved Addresses</h2>
              <MapPin size={16} aria-hidden="true" />
            </div>
            <div className={styles.panelBody}>
              {addresses.length === 0 ? (
                <p className={styles.subMeta}>
                  {customer.addresses === null
                    ? 'Saved addresses are unavailable.'
                    : 'No saved delivery addresses recorded.'}
                </p>
              ) : (
                <div className={styles.addressList}>
                  {addresses.map((addr) => (
                    <div className={styles.addressCard} key={addr.id}>
                      <div className={styles.addressHead}>
                        <strong>{addr.label || 'Address'}</strong>
                        {addr.isDefault ? <Badge tone="info">Default</Badge> : null}
                      </div>
                      <span>
                        {addr.recipientName}
                        {addr.phone ? ` · ${addr.phone}` : ''}
                      </span>
                      <span>
                        {[addr.street, addr.city, addr.state, addr.postalCode, addr.country]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="cust-notes-heading">
            <div className={styles.panelHead}>
              <h2 id="cust-notes-heading">Customer Notes</h2>
              {!notesSupported ? <Badge tone="neutral">Unavailable</Badge> : null}
            </div>
            <form className={styles.panelBody} onSubmit={handleSaveNotes}>
              {Array.isArray(customer.notes) && customer.notes.length > 0 ? (
                <ul>
                  {customer.notes.map((note) => (
                    <li key={note.id}>
                      <strong>{note.authorName ?? 'Administrator'}</strong> ·{' '}
                      {formatDateTime(note.createdAt)}
                      <p className={styles.subMeta}>{note.body}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
              {!notesSupported ? (
                <p className={styles.subMeta}>
                  <LockKeyhole size={13} aria-hidden="true" /> Note editing is unavailable until the
                  backend customer notes contract is implemented.
                </p>
              ) : null}
              <label htmlFor="customer-notes-input" className={styles.srOnly}>
                Internal customer notes
              </label>
              <textarea
                id="customer-notes-input"
                className={styles.textarea}
                value={notesValue}
                readOnly={!notesSupported}
                placeholder="No internal notes recorded."
                maxLength={1000}
                onChange={(e) => setNotesDraft(e.target.value)}
              />
              <div className={styles.actionRow}>
                <button
                  type="submit"
                  className={ui.btnSecondary}
                  disabled={
                    !notesSupported || saving || (business.isIntegrated && !notesValue.trim())
                  }
                >
                  Save notes
                </button>
              </div>
            </form>
          </section>

          <section className={styles.panel} aria-labelledby="cust-actions-heading">
            <div className={styles.panelHead}>
              <h2 id="cust-actions-heading">Account Management</h2>
              {!lifecycleSupported ? <Badge tone="neutral">Unavailable</Badge> : null}
            </div>
            <div className={styles.panelBody}>
              <p className={styles.subMeta}>
                <ShieldAlert size={13} aria-hidden="true" />{' '}
                {lifecycleSupported
                  ? 'Status changes revoke active customer sessions immediately.'
                  : 'Account activation, suspension, and deactivation remain unavailable until backend lifecycle contracts are implemented.'}
              </p>
              <div className={styles.actionRow}>
                {customer.status !== 'active' ? (
                  <button
                    type="button"
                    className={ui.btnSecondary}
                    disabled={!lifecycleSupported || saving}
                    onClick={() =>
                      setConfirmAction({
                        nextStatus: 'active',
                        title: `Activate ${customer.fullName}?`,
                        message: 'Restore customer storefront access for this account.',
                        confirmLabel: 'Activate account',
                        tone: 'primary',
                      })
                    }
                  >
                    Activate account
                  </button>
                ) : null}
                {customer.status === 'active' ? (
                  <button
                    type="button"
                    className={ui.btnDanger}
                    disabled={!lifecycleSupported || saving}
                    onClick={() =>
                      setConfirmAction({
                        nextStatus: 'disabled',
                        title: `Deactivate ${customer.fullName}?`,
                        message: 'Deactivating prevents sign-in and revokes active sessions.',
                        confirmLabel: 'Deactivate account',
                        tone: 'danger',
                      })
                    }
                  >
                    Deactivate account
                  </button>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        message={
          business.isIntegrated && confirmAction ? (
            <>
              {confirmAction.message}{' '}
              <label>
                Reason{' '}
                <input
                  className={ui.input}
                  value={reason}
                  minLength={5}
                  maxLength={240}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            </>
          ) : (
            confirmAction?.message || ''
          )
        }
        confirmLabel={confirmAction?.confirmLabel || 'Confirm'}
        confirmTone={confirmAction?.tone || 'primary'}
        onCancel={() => {
          setConfirmAction(null);
          setReason('');
        }}
        confirmDisabled={saving || (business.isIntegrated && reason.trim().length < 5)}
        onConfirm={handleApplyStatus}
      />
    </div>
  );
}
