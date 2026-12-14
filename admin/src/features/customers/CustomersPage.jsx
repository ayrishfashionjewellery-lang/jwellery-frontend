import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Repeat,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useBusinessAdapter } from '../../hooks/useBusinessAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { initialsForName } from '../../services/adapters/adm03Roles.js';
import ui from '../../styles/adminUi.module.css';
import { formatExactInrFromPaise } from '../../utils/formatters.js';

import styles from './CustomersStudio.module.css';

const PAGE_SIZE = 10;

const STATUS_BADGE = {
  active: { label: 'Active', tone: 'success' },
  disabled: { label: 'Disabled', tone: 'neutral' },
  suspended: { label: 'Suspended', tone: 'warning' },
};

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

function formatDate(value) {
  const ts = Date.parse(value ?? '');
  return Number.isFinite(ts) ? dateFmt.format(new Date(ts)) : 'Unavailable';
}

function renderMetricValue(val) {
  return Number.isSafeInteger(val) && val >= 0 ? val.toLocaleString('en-IN') : 'Unavailable';
}

export default function CustomersPage() {
  const business = useBusinessAdapter();
  const adminPath = useAdminPath();
  const directorySupported = business.capabilities?.customersDirectory !== false;

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [dateWindow, setDateWindow] = useState('');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');
  const [sort, setSort] = useState(business.isIntegrated ? 'registered' : 'spent');
  const [dir, setDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    document.title = adminPageTitle('Customers');
  }, []);

  const fetchCustomers = useCallback(
    async (signal) => {
      if (!directorySupported) {
        return { unavailable: true, items: [], summary: null, meta: null };
      }
      return business.listCustomers(
        {
          q,
          status,
          dateWindow,
          registeredFrom,
          registeredTo,
          sort,
          dir,
          page,
          pageSize: PAGE_SIZE,
        },
        { signal },
      );
    },
    [
      business,
      directorySupported,
      q,
      status,
      dateWindow,
      registeredFrom,
      registeredTo,
      sort,
      dir,
      page,
    ],
  );

  const { data, loading, error, reload } = useAsyncResource(fetchCustomers);
  const unavailable = !directorySupported || Boolean(data?.unavailable);
  const summary = unavailable ? null : data?.summary || null;
  const items = unavailable ? [] : data?.items || [];
  const meta = data?.meta || {
    page,
    pageSize: PAGE_SIZE,
    totalItems: items.length,
    totalPages: 1,
    hasNextPage: false,
  };

  const hasFilters = Boolean(q.trim() || status || dateWindow || registeredFrom || registeredTo);

  const clearFilters = () => {
    setQ('');
    setStatus('');
    setDateWindow('');
    setRegisteredFrom('');
    setRegisteredTo('');
    setPage(1);
  };

  const toggleSort = (field) => {
    if (sort === field) {
      setDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSort(field);
      setDir(field === 'name' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const handleCopy = async (value, label) => {
    if (!value) return;
    try {
      await navigator.clipboard?.writeText(value);
      setNotice({ tone: 'info', text: `Copied ${label}: ${value}` });
    } catch {
      setNotice({ tone: 'info', text: `${label}: ${value}` });
    }
  };

  const kpis = [
    {
      label: 'Total customers',
      value: renderMetricValue(summary?.totalCustomers),
      meta: unavailable ? 'Backend endpoint pending' : 'Registered accounts',
      icon: Users,
    },
    {
      label: 'New customers',
      value: renderMetricValue(summary?.newCustomers30d),
      meta: unavailable ? 'Backend endpoint pending' : 'Joined in last 30 days',
      icon: UserPlus,
    },
    {
      label: 'Active customers',
      value: renderMetricValue(summary?.activeCustomers),
      meta: unavailable ? 'Backend endpoint pending' : 'Good standing accounts',
      icon: UserCheck,
    },
    {
      label: 'Returning customers',
      value: renderMetricValue(summary?.returningCustomers),
      meta:
        (summary?.returningCustomers ?? null) === null
          ? 'Live commerce data unavailable'
          : '2 or more orders',
      icon: Repeat,
    },
  ];

  const startRow = meta.totalItems === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const endRow = Math.min(meta.totalItems, meta.page * meta.pageSize);

  return (
    <div className={styles.studioRoot}>
      <header className={styles.pageHead}>
        <div className={styles.titleGroup}>
          <span className={styles.eyebrow}>Business · Customers</span>
          <h1 className={styles.pageTitle}>Customers</h1>
          <p className={styles.pageDesc}>
            Review registered customer accounts, order counts, and verified spending.
          </p>
        </div>
      </header>

      {business.isPreview ? (
        <NoticeBanner tone="info" title="Preview Mode — Illustrative Customer Records">
          Displaying development-only preview customers. Account lifecycle changes and customer
          notes remain disabled until backend contracts are implemented.
        </NoticeBanner>
      ) : null}

      {unavailable && !loading ? (
        <NoticeBanner tone="warning" title="Customer directory not connected">
          Customer lookup endpoints are awaiting backend implementation and retention approval. No
          personal records or spending figures are exposed.
        </NoticeBanner>
      ) : null}

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <section className={styles.summaryStrip} aria-label="Customer metrics summary">
        {kpis.map(({ label, value, meta: cardMeta, icon: Icon }) => (
          <div className={styles.statCard} key={label}>
            <span className={styles.statIcon}>
              <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className={styles.statBody}>
              <span className={styles.statLabel}>{label}</span>
              <strong className={styles.statValue}>{loading ? '…' : value}</strong>
              <span className={styles.statMeta}>{cardMeta}</span>
            </div>
          </div>
        ))}
      </section>

      <section className={styles.workspaceCard} aria-label="Customer directory">
        <div className={styles.toolbar}>
          <label className={styles.searchWrap}>
            <Search size={16} aria-hidden="true" />
            <span className={styles.srOnly}>Search customers</span>
            <input
              type="search"
              placeholder="Search name, email or phone…"
              value={q}
              disabled={unavailable}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </label>

          <label>
            <span className={styles.srOnly}>Account status</span>
            <select
              aria-label="Account status"
              className={styles.controlSelect}
              value={status}
              disabled={unavailable}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
              <option value="suspended">Suspended</option>
            </select>
          </label>

          <label>
            <span className={styles.srOnly}>Registration date</span>
            <select
              aria-label="Registration date"
              className={styles.controlSelect}
              value={dateWindow}
              disabled={unavailable}
              onChange={(e) => {
                setDateWindow(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All registration dates</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="custom">Custom date range</option>
            </select>
          </label>

          <label>
            <span className={styles.srOnly}>Sort customers</span>
            <select
              aria-label="Sort customers"
              className={styles.controlSelect}
              value={`${sort}:${dir}`}
              disabled={unavailable}
              onChange={(e) => {
                const [nextSort, nextDir] = e.target.value.split(':');
                setSort(nextSort);
                setDir(nextDir);
                setPage(1);
              }}
            >
              <option value="spent:desc" disabled={business.isIntegrated}>
                Highest spend
              </option>
              <option value="orders:desc" disabled={business.isIntegrated}>
                Most orders
              </option>
              <option value="registered:desc">Newest registered</option>
              <option value="registered:asc">Oldest registered</option>
              <option value="name:asc">Name (A–Z)</option>
            </select>
          </label>

          {hasFilters ? (
            <button
              type="button"
              className={`${ui.btnSecondary} ${ui.btnSm}`}
              onClick={clearFilters}
            >
              Clear filters
            </button>
          ) : null}
        </div>

        {dateWindow === 'custom' && !unavailable ? (
          <div className={styles.customDates}>
            <label>
              From
              <input
                type="date"
                className={styles.dateInput}
                value={registeredFrom}
                onChange={(e) => {
                  setRegisteredFrom(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              To
              <input
                type="date"
                className={styles.dateInput}
                value={registeredTo}
                onChange={(e) => {
                  setRegisteredTo(e.target.value);
                  setPage(1);
                }}
              />
            </label>
          </div>
        ) : null}

        {loading ? (
          <LoadingState label="Loading customer directory…" rows={6} />
        ) : unavailable ? (
          <EmptyState
            icon={Users}
            title="Customer records unavailable"
            description="Customer directory APIs are not connected in this environment."
          />
        ) : error ? (
          <ErrorState title="Could not load customers" message={error} onRetry={reload} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Users}
            title={hasFilters ? 'No matching customers' : 'No registered customers yet'}
            description={
              hasFilters
                ? 'Try adjusting your search keyword, status, or registration date filter.'
                : 'Customer accounts will appear here once shoppers register.'
            }
            action={
              hasFilters ? (
                <button type="button" className={ui.btnSecondary} onClick={clearFilters}>
                  Clear filters
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div
              className={styles.tableWrap}
              tabIndex={0}
              role="region"
              aria-label="Customer table"
            >
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">
                      <button
                        type="button"
                        className={styles.sortBtn}
                        onClick={() => toggleSort('name')}
                      >
                        <span>Customer</span>
                        <ArrowUpDown size={13} aria-hidden="true" />
                      </button>
                    </th>
                    <th scope="col">Contact</th>
                    <th scope="col">
                      <button
                        type="button"
                        className={styles.sortBtn}
                        onClick={() => toggleSort('registered')}
                      >
                        <span>Registered</span>
                        <ArrowUpDown size={13} aria-hidden="true" />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className={styles.sortBtn}
                        disabled={business.isIntegrated}
                        onClick={() => toggleSort('orders')}
                      >
                        <span>Orders</span>
                        <ArrowUpDown size={13} aria-hidden="true" />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className={styles.sortBtn}
                        disabled={business.isIntegrated}
                        onClick={() => toggleSort('spent')}
                      >
                        <span>Total spending</span>
                        <ArrowUpDown size={13} aria-hidden="true" />
                      </button>
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((customer) => {
                    const statusInfo = STATUS_BADGE[customer.status] || {
                      label: customer.status || 'Unknown',
                      tone: 'neutral',
                    };
                    return (
                      <tr key={customer.id}>
                        <td>
                          <div className={styles.customerCell}>
                            <span className={styles.avatar} aria-hidden="true">
                              {initialsForName(customer.fullName)}
                            </span>
                            <div>
                              <Link
                                to={adminPath(`/customers/${encodeURIComponent(customer.id)}`)}
                                className={styles.customerNameLink}
                              >
                                {customer.fullName}
                              </Link>
                              <div className={styles.subMeta}>
                                {customer.emailVerified ? 'Verified email' : 'Email unverified'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className={styles.contactStack}>
                            {customer.email ? (
                              <button
                                type="button"
                                className={styles.copyBtn}
                                title="Copy email"
                                onClick={() => handleCopy(customer.email, 'email')}
                              >
                                <span>{customer.email}</span>
                                <Copy size={12} aria-hidden="true" />
                              </button>
                            ) : (
                              <span className={styles.subMeta}>No email</span>
                            )}
                            {customer.phone ? (
                              <button
                                type="button"
                                className={styles.copyBtn}
                                title="Copy phone"
                                onClick={() => handleCopy(customer.phone, 'phone')}
                              >
                                <span>{customer.phone}</span>
                                <Copy size={12} aria-hidden="true" />
                              </button>
                            ) : (
                              <span className={styles.subMeta}>No phone</span>
                            )}
                          </div>
                        </td>
                        <td className={styles.tabular}>{formatDate(customer.registeredAt)}</td>
                        <td className={styles.tabular}>
                          {Number.isSafeInteger(customer.orderCount)
                            ? customer.orderCount
                            : 'Unavailable'}
                        </td>
                        <td className={styles.tabular}>
                          {Number.isSafeInteger(customer.totalSpentPaise)
                            ? formatExactInrFromPaise(customer.totalSpentPaise)
                            : 'Unavailable'}
                        </td>
                        <td>
                          <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                        </td>
                        <td>
                          <Link
                            to={adminPath(`/customers/${encodeURIComponent(customer.id)}`)}
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                          >
                            View profile
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className={styles.mobileCards} aria-label="Customer list">
              {items.map((customer) => {
                const statusInfo = STATUS_BADGE[customer.status] || {
                  label: customer.status || 'Unknown',
                  tone: 'neutral',
                };
                return (
                  <li className={styles.mobileCard} key={customer.id}>
                    <div className={styles.mobileCardTop}>
                      <div className={styles.customerCell}>
                        <span className={styles.avatar} aria-hidden="true">
                          {initialsForName(customer.fullName)}
                        </span>
                        <div>
                          <Link
                            to={adminPath(`/customers/${encodeURIComponent(customer.id)}`)}
                            className={styles.customerNameLink}
                          >
                            {customer.fullName}
                          </Link>
                          <div className={styles.subMeta}>{customer.email || 'No email'}</div>
                          {customer.phone ? (
                            <div className={styles.subMeta}>{customer.phone}</div>
                          ) : null}
                        </div>
                      </div>
                      <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
                    </div>
                    <div className={styles.mobileMetrics}>
                      <div>
                        <span>Registered</span>
                        <strong>{formatDate(customer.registeredAt)}</strong>
                      </div>
                      <div>
                        <span>Orders</span>
                        <strong>
                          {Number.isSafeInteger(customer.orderCount)
                            ? customer.orderCount
                            : 'Unavailable'}
                        </strong>
                      </div>
                      <div>
                        <span>Spent</span>
                        <strong>
                          {Number.isSafeInteger(customer.totalSpentPaise)
                            ? formatExactInrFromPaise(customer.totalSpentPaise)
                            : 'Unavailable'}
                        </strong>
                      </div>
                    </div>
                    <div className={styles.actionRow}>
                      <Link
                        to={adminPath(`/customers/${encodeURIComponent(customer.id)}`)}
                        className={`${ui.btnSecondary} ${ui.btnSm}`}
                      >
                        View profile
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className={styles.paginationBar}>
              <span className={styles.tabular}>
                Showing <strong>{startRow}</strong>–<strong>{endRow}</strong> of{' '}
                <strong>{meta.totalItems}</strong>{' '}
                {meta.totalItems === 1 ? 'customer' : 'customers'}
              </span>
              <div className={styles.paginationBtns}>
                <button
                  type="button"
                  className={`${ui.btnSecondary} ${ui.btnSm}`}
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className={styles.tabular}>
                  Page {meta.page} of {meta.totalPages}
                </span>
                <button
                  type="button"
                  className={`${ui.btnSecondary} ${ui.btnSm}`}
                  disabled={!meta.hasNextPage}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <span>Next</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
