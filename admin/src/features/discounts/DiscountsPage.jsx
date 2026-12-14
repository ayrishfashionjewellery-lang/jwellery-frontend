import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Search,
  Tag,
  TicketCheck,
} from 'lucide-react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useBusinessAdapter } from '../../hooks/useBusinessAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';
import { formatExactInrFromPaise } from '../../utils/formatters.js';

import styles from './DiscountsStudio.module.css';

const PAGE_SIZE = 10;

const STATUS_BADGE = {
  active: { label: 'Active', tone: 'success' },
  scheduled: { label: 'Scheduled', tone: 'info' },
  disabled: { label: 'Disabled', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'warning' },
  archived: { label: 'Archived', tone: 'neutral' },
};

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

function formatDate(value) {
  const ts = Date.parse(value ?? '');
  return Number.isFinite(ts) ? dateFmt.format(new Date(ts)) : '—';
}

function renderMetric(val) {
  return Number.isSafeInteger(val) && val >= 0 ? val.toLocaleString('en-IN') : 'Unavailable';
}

function formatDiscountValue(item) {
  if (item.discountType === 'percentage') {
    const cap = Number.isSafeInteger(item.maxDiscountPaise)
      ? ` · cap ${formatExactInrFromPaise(item.maxDiscountPaise)}`
      : '';
    return `${item.discountValue}% off${cap}`;
  }
  return `${formatExactInrFromPaise(item.discountValue)} off`;
}

export default function DiscountsPage() {
  const business = useBusinessAdapter();
  const adminPath = useAdminPath();
  const directorySupported = business.capabilities?.discountsDirectory !== false;

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [discountType, setDiscountType] = useState('');
  const [sort, setSort] = useState(business.isIntegrated ? 'created' : 'updated');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [archiveTarget, setArchiveTarget] = useState(null);

  useEffect(() => {
    document.title = adminPageTitle('Discounts');
  }, []);

  const fetchDiscounts = useCallback(
    async (signal) => {
      if (!directorySupported) {
        return { unavailable: true, items: [], summary: null, meta: null };
      }
      return business.listDiscounts(
        { q, status, discountType, sort, page, pageSize: PAGE_SIZE },
        { signal },
      );
    },
    [business, directorySupported, q, status, discountType, sort, page],
  );

  const { data, loading, error, reload } = useAsyncResource(fetchDiscounts);
  const writeSupported = business.isIntegrated
    ? data?.capabilities?.management === true
    : business.capabilities?.discountsWrite !== false;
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

  const hasFilters = Boolean(q.trim() || status || discountType);

  const clearFilters = () => {
    setQ('');
    setStatus('');
    setDiscountType('');
    setPage(1);
  };

  const handleToggle = async (item) => {
    if (!writeSupported || busyId) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      const nextEnabled = item.status === 'disabled';
      const res = await business.toggleDiscountEnabled(item.id, nextEnabled, item.revision);
      setNotice({
        tone: res?.isPreviewMutation ? 'warning' : 'success',
        text: res?.isPreviewMutation
          ? `Preview: ${item.code} ${nextEnabled ? 'enabled' : 'disabled'} locally (not persisted).`
          : `${item.code} ${nextEnabled ? 'enabled' : 'disabled'}.`,
      });
      reload();
    } catch (err) {
      if (err?.status === 409) reload();
      setNotice({ tone: 'error', text: err?.message || 'Unable to update promotion status.' });
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget || !writeSupported || busyId) return;
    setBusyId(archiveTarget.id, archiveTarget.revision);
    setNotice(null);
    try {
      const res = await business.archiveDiscount(archiveTarget.id, archiveTarget.revision);
      setNotice({
        tone: res?.isPreviewMutation ? 'warning' : 'success',
        text: res?.isPreviewMutation
          ? `Preview: Archived promotion ${archiveTarget.code} locally.`
          : `Archived promotion ${archiveTarget.code}.`,
      });
      setArchiveTarget(null);
      reload();
    } catch (err) {
      if (err?.status === 409) reload();
      setNotice({ tone: 'error', text: err?.message || 'Unable to archive promotion.' });
      setArchiveTarget(null);
    } finally {
      setBusyId('');
    }
  };

  const kpis = [
    {
      label: 'Total promotions',
      value: renderMetric(summary?.totalPromotions),
      meta: unavailable ? 'Backend endpoint pending' : 'All recorded rules',
      icon: Tag,
    },
    {
      label: 'Active promotions',
      value: renderMetric(summary?.activePromotions),
      meta: unavailable ? 'Backend endpoint pending' : 'Within active window',
      icon: TicketCheck,
    },
    {
      label: 'Scheduled promotions',
      value: renderMetric(summary?.scheduledPromotions),
      meta: unavailable ? 'Backend endpoint pending' : 'Upcoming start dates',
      icon: CalendarClock,
    },
    {
      label: 'Expired promotions',
      value: renderMetric(summary?.expiredPromotions),
      meta: unavailable ? 'Backend endpoint pending' : 'Past validity window',
      icon: Clock,
    },
  ];

  const startRow = meta.totalItems === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const endRow = Math.min(meta.totalItems, meta.page * meta.pageSize);

  return (
    <div className={styles.studioRoot}>
      <header className={styles.pageHead}>
        <div className={styles.titleGroup}>
          <span className={styles.eyebrow}>Business · Discounts</span>
          <h1 className={styles.pageTitle}>Discounts & Coupons</h1>
          <p className={styles.pageDesc}>
            Configure coupon codes, eligibility rules, redemption limits, and campaign schedules.
          </p>
        </div>
        <div className={styles.headActions}>
          {writeSupported && !unavailable ? (
            <Link to={adminPath('/discounts/new')} className={ui.btn}>
              <Plus size={15} aria-hidden="true" />
              <span>Create discount</span>
            </Link>
          ) : (
            <button type="button" className={ui.btn} disabled>
              <Plus size={15} aria-hidden="true" />
              <span>Create discount</span>
            </button>
          )}
        </div>
      </header>

      <NoticeBanner tone="info" title="Proposed Capability — Inactive in Checkout">
        {business.isPreview
          ? 'Preview mode uses local synthetic rules only. Coupon rules remain inactive in storefront checkout until backend discount contracts are approved.'
          : 'Promotion management is separate from checkout. Checkout discounts and redemption remain disabled.'}
      </NoticeBanner>

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <section className={styles.summaryStrip} aria-label="Promotions summary">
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

      <section className={styles.workspaceCard} aria-label="Discounts directory">
        <div className={styles.toolbar}>
          <label className={styles.searchWrap}>
            <Search size={16} aria-hidden="true" />
            <span className={styles.srOnly}>Search discounts</span>
            <input
              type="search"
              placeholder="Search coupon code or name…"
              value={q}
              disabled={unavailable}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </label>

          <label>
            <span className={styles.srOnly}>Promotion status</span>
            <select
              aria-label="Promotion status"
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
              <option value="scheduled">Scheduled</option>
              <option value="disabled">Disabled</option>
              <option value="expired">Expired</option>
              <option value="archived">Archived</option>
            </select>
          </label>

          <label>
            <span className={styles.srOnly}>Discount type</span>
            <select
              aria-label="Discount type"
              className={styles.controlSelect}
              value={discountType}
              disabled={unavailable}
              onChange={(e) => {
                setDiscountType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All types</option>
              <option value="percentage">Percentage</option>
              <option value="fixed">Fixed amount</option>
            </select>
          </label>

          <label>
            <span className={styles.srOnly}>Sort promotions</span>
            <select
              aria-label="Sort promotions"
              className={styles.controlSelect}
              value={sort}
              disabled={unavailable}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              <option value={business.isIntegrated ? 'created' : 'updated'}>
                {business.isIntegrated ? 'Newest created' : 'Recently updated'}
              </option>
              <option value="code">Code (A–Z)</option>
              <option value="usage" disabled={business.isIntegrated}>
                Most redeemed
              </option>
              <option value={business.isIntegrated ? 'startsAt' : 'expiry'}>
                {business.isIntegrated ? 'Earliest start' : 'Expiring soon'}
              </option>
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

        {loading ? (
          <LoadingState label="Loading promotions…" rows={5} />
        ) : unavailable ? (
          <EmptyState
            icon={Tag}
            title="Promotions unavailable"
            description="Discount and coupon APIs are not connected in this environment."
          />
        ) : error ? (
          <ErrorState title="Could not load discounts" message={error} onRetry={reload} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Tag}
            title={hasFilters ? 'No matching promotions' : 'No promotions yet'}
            description={
              hasFilters
                ? 'Adjust your search query or status filters.'
                : 'Create a coupon rule to prepare promotional campaigns.'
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
              aria-label="Discounts table"
            >
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Coupon</th>
                    <th scope="col">Type</th>
                    <th scope="col">Discount value</th>
                    <th scope="col">Min order</th>
                    <th scope="col">Usage / Limit</th>
                    <th scope="col">Validity period</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const badge = STATUS_BADGE[item.status] || {
                      label: item.status || 'Unknown',
                      tone: 'neutral',
                    };
                    const isArchived = item.status === 'archived';
                    const canToggle = writeSupported && !isArchived && item.status !== 'expired';
                    return (
                      <tr key={item.id}>
                        <td>
                          <div>
                            <span className={styles.codePill}>{item.code}</span>
                          </div>
                          <Link
                            to={adminPath(`/discounts/${encodeURIComponent(item.id)}`)}
                            className={styles.nameLink}
                          >
                            {item.name}
                          </Link>
                        </td>
                        <td>{item.discountType === 'percentage' ? 'Percentage' : 'Fixed INR'}</td>
                        <td className={styles.tabular}>{formatDiscountValue(item)}</td>
                        <td className={styles.tabular}>
                          {item.minOrderPaise > 0
                            ? formatExactInrFromPaise(item.minOrderPaise)
                            : 'No minimum'}
                        </td>
                        <td className={styles.tabular}>
                          {item.usageCount ?? (business.isIntegrated ? 'Unavailable' : 0)} /{' '}
                          {Number.isSafeInteger(item.usageLimit) ? item.usageLimit : 'Unlimited'}
                        </td>
                        <td className={styles.tabular}>
                          {formatDate(item.startsAt)} – {formatDate(item.endsAt)}
                        </td>
                        <td>
                          <Badge tone={badge.tone}>{badge.label}</Badge>
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <Link
                              to={adminPath(`/discounts/${encodeURIComponent(item.id)}`)}
                              className={`${ui.btnSecondary} ${ui.btnSm}`}
                            >
                              {isArchived ? 'View' : 'Edit'}
                            </Link>
                            {canToggle ? (
                              <button
                                type="button"
                                className={`${ui.btnSecondary} ${ui.btnSm}`}
                                disabled={busyId === item.id}
                                onClick={() => handleToggle(item)}
                              >
                                {item.status === 'disabled' ? 'Enable' : 'Disable'}
                              </button>
                            ) : null}
                            {writeSupported && !isArchived ? (
                              <button
                                type="button"
                                className={`${ui.btnSecondary} ${ui.btnSm}`}
                                disabled={busyId === item.id}
                                onClick={() => setArchiveTarget(item)}
                              >
                                Archive
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className={styles.mobileCards} aria-label="Discounts list">
              {items.map((item) => {
                const badge = STATUS_BADGE[item.status] || {
                  label: item.status || 'Unknown',
                  tone: 'neutral',
                };
                return (
                  <li className={styles.mobileCard} key={item.id}>
                    <div className={styles.mobileCardTop}>
                      <div>
                        <span className={styles.codePill}>{item.code}</span>
                        <div>
                          <Link
                            to={adminPath(`/discounts/${encodeURIComponent(item.id)}`)}
                            className={styles.nameLink}
                          >
                            {item.name}
                          </Link>
                        </div>
                      </div>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                    </div>
                    <div className={styles.mobileMetaGrid}>
                      <div>
                        <span>Discount</span>
                        <strong>{formatDiscountValue(item)}</strong>
                      </div>
                      <div>
                        <span>Usage / Limit</span>
                        <strong>
                          {item.usageCount ?? (business.isIntegrated ? 'Unavailable' : 0)} /{' '}
                          {Number.isSafeInteger(item.usageLimit) ? item.usageLimit : 'Unlimited'}
                        </strong>
                      </div>
                      <div>
                        <span>Min order</span>
                        <strong>
                          {item.minOrderPaise > 0
                            ? formatExactInrFromPaise(item.minOrderPaise)
                            : 'None'}
                        </strong>
                      </div>
                      <div>
                        <span>Validity</span>
                        <strong>
                          {formatDate(item.startsAt)} – {formatDate(item.endsAt)}
                        </strong>
                      </div>
                    </div>
                    <div className={styles.rowActions}>
                      <Link
                        to={adminPath(`/discounts/${encodeURIComponent(item.id)}`)}
                        className={`${ui.btnSecondary} ${ui.btnSm}`}
                      >
                        {item.status === 'archived' ? 'View' : 'Edit'}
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
                {meta.totalItems === 1 ? 'promotion' : 'promotions'}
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

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive promotion "${archiveTarget?.code || ''}"?`}
        message="Archived promotions are read-only and cannot be re-enabled."
        confirmLabel="Archive promotion"
        confirmTone="danger"
        onCancel={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
