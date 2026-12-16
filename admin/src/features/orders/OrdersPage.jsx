import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Flag,
  IndianRupee,
  ListOrdered,
  Package,
  Search,
  SlidersHorizontal,
  Truck,
  X,
} from 'lucide-react';
import { Link } from 'react-router';

import { EmptyState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useOrdersAdapter } from '../../hooks/useOrdersAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import {
  FULFILMENT_STATES,
  ORDER_STATES,
  PAYMENT_STATES,
  RESERVATION_STATES,
  isValidOrderNumber,
  isValidOrderUuid,
} from '../../services/adapters/ordersAdapter.js';
import { formatInrFromPaise } from '../../utils/formatters.js';

import {
  FULFILMENT_STATE_TONE,
  ORDER_STATE_TONE,
  PAYMENT_STATE_TONE,
  orderLabel,
} from './orderMeta.js';
import { isSafeRenderableImageUrl } from '../../utils/formatters.js';
import {
  NoOrderResults,
  OperationsNotice,
  OrderError,
  OrderStatus,
  ReconciliationIndicator,
  RefreshOrders,
} from './OrderStudioUi.jsx';
import styles from './OrdersStudio.module.css';

const pageSize = 12;
const emptyScope = {
  orderState: '',
  paymentState: '',
  fulfilmentState: '',
  reservationState: '',
  reconciliationRequired: '',
  paymentMethod: '',
};
const allOrders = { label: 'All orders', filters: {} };
const awaitingPayment = {
  label: 'Pending payment',
  filters: { paymentState: 'pending', orderState: 'confirmed' },
};
const toFulfil = {
  label: 'To fulfil',
  filters: { orderState: 'confirmed', fulfilmentState: 'unfulfilled' },
};
const flagged = { label: 'Flagged', filters: { reconciliationRequired: 'true' } };
const scopes = [allOrders, awaitingPayment, toFulfil, flagged];
const metrics = [
  { label: 'Total orders', field: 'totalOrders', icon: ListOrdered, scope: allOrders },
  { label: 'Confirmed', field: 'confirmedOrders', icon: CheckCircle2 },
  { label: 'Processing', field: 'processingOrders', icon: Package },
  { label: 'Packed', field: 'packedOrders', icon: Package },
  { label: 'Shipped', field: 'shippedOrders', icon: Truck },
  { label: 'Delivered', field: 'deliveredOrders', icon: CheckCircle2 },
  { label: 'Cancelled', field: 'cancelledOrders', icon: X },
  {
    label: 'Pending payments',
    field: 'awaitingPaymentCount',
    icon: Clock3,
    scope: awaitingPayment,
  },
  { label: 'Collected revenue', field: 'collectedRevenuePaise', icon: IndianRupee, money: true },
];
const filterFields = [
  { key: 'orderState', label: 'Order state', options: ORDER_STATES },
  { key: 'paymentState', label: 'Payment state', options: PAYMENT_STATES },
  { key: 'fulfilmentState', label: 'Fulfilment state', options: FULFILMENT_STATES },
  { key: 'reservationState', label: 'Reservation state', options: RESERVATION_STATES },
  { key: 'reconciliationRequired', label: 'Reconciliation status', options: ['true', 'false'] },
];
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const countFormat = new Intl.NumberFormat('en-IN');

function filterLabel(key, value) {
  if (key === 'reconciliationRequired') return value === 'true' ? 'Flagged' : 'Clear';
  return orderLabel(value);
}

function validCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function formatMetricValue(summary, field, money) {
  if (!summary?.available) return 'Unavailable';
  const raw = summary[field];
  if (!validCount(raw)) return 'Unavailable';
  if (money) return formatInrFromPaise(raw);
  return countFormat.format(raw);
}

function Overview({ summary, loading, selectedScope, selectScope, reconciliationPath }) {
  return (
    <section className={styles.overview} aria-labelledby="orders-overview">
      <div className={styles.overviewHead}>
        <h2 id="orders-overview">Order overview</h2>
        <span>Operations and monitoring</span>
      </div>
      <div className={styles.metrics} aria-busy={loading}>
        {metrics.map(({ label, field, icon: Icon, scope, money }) => {
          const value = formatMetricValue(summary, field, money);
          const content = (
            <>
              <span className={styles.metricLabel}>
                <Icon size={15} aria-hidden="true" />
                {label}
              </span>
              {loading && !summary ? (
                <span className={styles.metricSkeleton}>
                  <span className={styles.srOnly}>Loading</span>
                </span>
              ) : (
                <span className={styles.metricValue} data-unavailable={value === 'Unavailable'}>
                  {value}
                </span>
              )}
            </>
          );
          if (scope) {
            return (
              <button
                className={styles.metric}
                key={field}
                type="button"
                aria-pressed={scope === selectedScope}
                onClick={() => selectScope(scope)}
              >
                {content}
              </button>
            );
          }
          if (field === 'reconciliationCount') {
            return (
              <Link
                className={styles.metric}
                key={field}
                to={reconciliationPath}
                aria-label={`${label}, ${value}. Open reconciliation queue`}
              >
                {content}
              </Link>
            );
          }
          return (
            <div className={styles.metric} key={field}>
              {content}
            </div>
          );
        })}
      </div>
      <div className={styles.overviewFoot}>
        <span>Collected revenue excludes unpaid pay-later orders</span>
        <Link to={reconciliationPath}>
          Reconciliation queue <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

function FilterSelect({ field, value, onChange }) {
  return (
    <label className={styles.filterField}>
      {field.label}
      <select value={value} onChange={(event) => onChange(field.key, event.target.value)}>
        <option value="">Any</option>
        {field.options.map((option) => (
          <option key={option} value={option}>
            {filterLabel(field.key, option)}
          </option>
        ))}
      </select>
    </label>
  );
}

function OrdersTable({ items, regionLabel = 'Order records table' }) {
  const adminPath = useAdminPath();
  return (
    <div className={styles.tableWrap} role="region" tabIndex={0} aria-label={regionLabel}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Pieces</th>
            <th scope="col">Customer</th>
            <th scope="col">Order status</th>
            <th scope="col">Payment</th>
            <th scope="col" className={styles.amount}>
              Amount
            </th>
            <th scope="col">City</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {items.map((order) => {
            const date = new Date(order.placedAt);
            const recorded = order.placedAt && Number.isFinite(date.getTime());
            const detailPath = adminPath(`/orders/${order.id}`);
            const label = order.orderNumber || order.id;
            const total = validCount(order.totals?.payablePaise)
              ? formatInrFromPaise(order.totals.payablePaise)
              : 'Unavailable';
            const thumb = order.previewImage?.url;
            return (
              <tr key={order.id}>
                <th scope="row">
                  <Link
                    className={styles.orderLink}
                    to={detailPath}
                    title={order.id}
                    aria-label={`Order ${label}`}
                  >
                    {label}
                  </Link>
                  <div className={styles.orderMeta}>
                    {recorded ? (
                      <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>
                    ) : (
                      'Date unavailable'
                    )}
                    {order.paymentMethod === 'pay_later' && <span>Pay Later</span>}
                  </div>
                </th>
                <td>
                  <div className={styles.piecePreview}>
                    <span className={styles.pieceThumb}>
                      {isSafeRenderableImageUrl(thumb) ? (
                        <img src={thumb} alt="" />
                      ) : (
                        <Package size={16} aria-hidden="true" />
                      )}
                    </span>
                    <span>{validCount(order.pieceCount) ? `${order.pieceCount} pcs` : '—'}</span>
                  </div>
                </td>
                <td>{order.customerName || '—'}</td>
                <td>
                  <OrderStatus value={order.orderState} tones={ORDER_STATE_TONE} />
                  <div className={styles.orderMeta}>
                    <OrderStatus value={order.fulfilmentState} tones={FULFILMENT_STATE_TONE} />
                  </div>
                </td>
                <td>
                  <OrderStatus value={order.paymentState} tones={PAYMENT_STATE_TONE} />
                </td>
                <td className={styles.amount}>{total}</td>
                <td>{order.deliveryCity || '—'}</td>
                <td>
                  <Link
                    className={styles.inspect}
                    to={detailPath}
                    aria-label={`View order ${label}`}
                  >
                    <span className={styles.inspectLabel}>View Order</span>{' '}
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ExactOrderResult({ lookup, onClose }) {
  const adapter = useOrdersAdapter();
  const fetch = useCallback(
    (signal) => adapter.listOrders({ ...lookup, page: 1, pageSize }, { signal }),
    [adapter, lookup],
  );
  const { data, loading, error, reload } = useAsyncResource(fetch);
  const notFound = /not found/i.test(error);
  return (
    <section className={styles.lookup} aria-labelledby="orders-lookup-result">
      <div className={styles.sectionHead}>
        <h3 id="orders-lookup-result">Order lookup</h3>
        <button className={styles.button} type="button" onClick={onClose}>
          Close lookup <X size={14} aria-hidden="true" />
        </button>
      </div>
      {loading ? (
        <LoadingState label="Finding order…" rows={1} />
      ) : error && !notFound ? (
        <OrderError message={error} onRetry={reload} />
      ) : data?.items.length ? (
        <OrdersTable items={data.items} regionLabel="Exact order result table" />
      ) : (
        <NoOrderResults lookup />
      )}
    </section>
  );
}

function RecordsFooter({ meta, items, page, onPageChange, loading }) {
  const total = validCount(meta?.totalItems) ? meta.totalItems : null;
  const size = validCount(meta?.pageSize) && meta.pageSize > 0 ? meta.pageSize : pageSize;
  const start = (page - 1) * size + 1;
  return (
    <footer className={styles.recordsFoot}>
      <span>
        {loading
          ? 'Loading records…'
          : !items.length
            ? total === 0
              ? 'Showing 0 orders'
              : 'No results on this page'
            : `Showing ${start}–${start + items.length - 1}${total === null ? '' : ` of ${countFormat.format(total)}`} orders`}
      </span>
      <nav aria-label="Order pagination">
        <button
          type="button"
          className={styles.button}
          disabled={loading || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={loading || !meta?.hasNextPage}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </nav>
    </footer>
  );
}

export default function OrdersPage() {
  const adapter = useOrdersAdapter();
  const adminPath = useAdminPath();
  const [query, setQuery] = useState({ filters: emptyScope, page: 1 });
  const [input, setInput] = useState('');
  const [lookup, setLookup] = useState(null);
  const [validationError, setValidationError] = useState(false);
  const lookupInput = useRef(null);

  useEffect(() => {
    document.title = adminPageTitle('Orders');
  }, []);

  const fetchSummary = useCallback(
    (signal) => adapter.getOrderSummaryCounts({ signal }),
    [adapter],
  );
  const summary = useAsyncResource(fetchSummary);
  const fetchRecords = useCallback(
    async (signal) => {
      try {
        const result = await adapter.listOrders(
          { ...query.filters, page: query.page, pageSize },
          { signal },
        );
        return { query, result };
      } catch (error) {
        if (signal.aborted) throw error;
        return { query, error: error?.message || 'Unable to load orders.' };
      }
    },
    [adapter, query],
  );
  const records = useAsyncResource(fetchRecords);
  const current = records.data?.query === query ? records.data : null;
  const loading = records.loading || !current;
  const items = current?.result?.items ?? [];
  const selectedScope = scopes.find(({ filters }) =>
    Object.keys(emptyScope).every((key) => (filters[key] ?? '') === query.filters[key]),
  );
  const activeFields = filterFields.filter(({ key }) => query.filters[key]);

  function applyFilters(filters) {
    setQuery((previous) =>
      previous.page === 1 &&
      Object.keys(filters).every((key) => previous.filters[key] === filters[key])
        ? previous
        : { filters, page: 1 },
    );
  }

  function selectScope(scope) {
    applyFilters({ ...emptyScope, ...scope.filters });
  }
  function changeFilter(key, value) {
    applyFilters({ ...query.filters, [key]: value });
  }
  function clearFilters() {
    selectScope(allOrders);
  }
  function refresh() {
    records.reload();
    summary.reload();
  }

  function submitLookup(event) {
    event.preventDefault();
    const term = input.trim();
    if (!term) {
      setValidationError(true);
      lookupInput.current?.focus();
      return;
    }
    setValidationError(false);
    const request = (lookup?.request ?? 0) + 1;
    if (isValidOrderUuid(term)) {
      setLookup({ id: term, request });
      return;
    }
    if (isValidOrderNumber(term)) {
      setLookup({ orderNumber: term.toUpperCase(), request });
      return;
    }
    setLookup({ q: term, request });
  }

  return (
    <div className={styles.studio}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Ayrish Jewels</p>
          <h1>Orders.</h1>
          <p className={styles.subtitle}>Monitor orders, payments and fulfilment in one place.</p>
        </div>
        <RefreshOrders busy={summary.loading || loading} onClick={refresh} />
      </header>

      <Overview
        summary={summary.error ? null : summary.data}
        loading={summary.loading}
        selectedScope={selectedScope}
        selectScope={selectScope}
        reconciliationPath={adminPath('/reconciliation')}
      />
      <OperationsNotice />

      <section className={styles.records} aria-labelledby="order-records">
        <div className={styles.scopeBar} role="group" aria-label="Order status shortcuts">
          {scopes.map((scope) => (
            <button
              className={styles.scopeButton}
              type="button"
              key={scope.label}
              aria-pressed={selectedScope === scope}
              onClick={() => selectScope(scope)}
            >
              {scope.label}
            </button>
          ))}
        </div>
        <div className={styles.toolbar}>
          <form className={styles.searchForm} onSubmit={submitLookup} noValidate>
            <label className={styles.searchBox}>
              <Search size={16} aria-hidden="true" />
              <span className={styles.srOnly}>Order search</span>
              <input
                ref={lookupInput}
                type="search"
                placeholder="Order number, UUID, email or mobile…"
                value={input}
                aria-invalid={validationError || undefined}
                aria-describedby="order-id-help"
                onChange={(event) => {
                  setInput(event.target.value);
                  setValidationError(false);
                }}
              />
            </label>
            <button className={styles.button} type="submit">
              Find order
            </button>
            <small
              id="order-id-help"
              className={validationError ? styles.validation : styles.searchHelp}
              role={validationError ? 'alert' : undefined}
            >
              {validationError
                ? 'Enter an order number, UUID, email or mobile.'
                : 'Search by AJ order number, UUID, email or mobile.'}
            </small>
          </form>
          <FilterSelect
            field={filterFields[1]}
            value={query.filters.paymentState}
            onChange={changeFilter}
          />
          <details
            className={styles.filters}
            onToggle={(event) => {
              if (!event.currentTarget.open) return;
              const panel = event.currentTarget.querySelector('div');
              if (panel.getBoundingClientRect().bottom > window.innerHeight) {
                panel.scrollIntoView({ block: 'nearest', behavior: 'instant' });
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary').focus();
              }
            }}
          >
            <summary className={styles.button}>
              <SlidersHorizontal size={15} aria-hidden="true" /> Filters{' '}
              <ChevronDown size={13} aria-hidden="true" />
            </summary>
            <div className={styles.filterPanel}>
              {filterFields
                .filter(({ key }) => key !== 'paymentState')
                .map((field) => (
                  <FilterSelect
                    key={field.key}
                    field={field}
                    value={query.filters[field.key]}
                    onChange={changeFilter}
                  />
                ))}
            </div>
          </details>
        </div>
        {activeFields.length > 0 && (
          <div className={styles.chips} aria-label="Active filters">
            {activeFields.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={styles.chip}
                aria-label={`Remove ${label} filter`}
                onClick={() => changeFilter(key, '')}
              >
                {label} · {filterLabel(key, query.filters[key])}
                <X size={12} aria-hidden="true" />
              </button>
            ))}
            <button type="button" className={styles.textButton} onClick={clearFilters}>
              Clear filters
            </button>
          </div>
        )}
        {lookup && (
          <ExactOrderResult
            key={lookup.request}
            lookup={{
              id: lookup.id,
              orderNumber: lookup.orderNumber,
              q: lookup.q,
            }}
            onClose={() => {
              setLookup(null);
              lookupInput.current?.focus();
            }}
          />
        )}

        <div className={styles.sectionHead}>
          <h2 id="order-records">Order records</h2>
        </div>
        <div aria-busy={loading}>
          {loading ? (
            <LoadingState label="Loading order records…" rows={5} />
          ) : current?.error ? (
            <OrderError message={current.error} onRetry={refresh} />
          ) : items.length ? (
            <OrdersTable items={items} />
          ) : query.page > 1 || !validCount(current?.result?.meta?.totalItems) ? (
            <EmptyState title="No orders on this page." />
          ) : (
            <NoOrderResults
              filtered={activeFields.length > 0}
              onClear={clearFilters}
              onRefresh={refresh}
            />
          )}
        </div>
        {!current?.error && (
          <RecordsFooter
            meta={current?.result?.meta}
            items={items}
            page={query.page}
            loading={loading}
            onPageChange={(page) => setQuery({ ...query, page })}
          />
        )}
      </section>
      <p className={styles.privacy}>
        List views hide street address details · Collected revenue excludes unpaid orders
      </p>
    </div>
  );
}
