import { Fragment, useState, useSyncExternalStore } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  GitBranch,
  Gem,
  ImageOff,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Search,
} from 'lucide-react';

import rings from '../../../../client/src/assets/categories/category-rings.webp';
import earrings from '../../../../client/src/assets/categories/category-earrings.webp';
import necklaces from '../../../../client/src/assets/categories/category-necklaces.webp';
import bracelets from '../../../../client/src/assets/categories/category-bracelets.webp';
import { EmptyState, ErrorState } from '../../components/ui/StateBlocks.jsx';
import ui from '../../styles/adminUi.module.css';
import styles from './CategoriesPage.module.css';

const photography = { rings, earrings, necklaces, bracelets };
const plural = (value, one, many = one + 's') => value + ' ' + (value === 1 ? one : many);
const pathFor = (row) =>
  [row.parentSlug || row.parentId, row.slug].filter(Boolean).map(encodeURIComponent).join('/');
const rowKey = (row) => [row.parentId, row.id].filter(Boolean).join('/');
const mobileQuery = '(max-width: 650px)';
const mobileSnapshot = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(mobileQuery).matches;
function subscribeMobile(listener) {
  const media = window.matchMedia?.(mobileQuery);
  media?.addEventListener?.('change', listener);
  return () => media?.removeEventListener?.('change', listener);
}

function Status({ value }) {
  return (
    <span className={styles.status} data-status={value}>
      {{ active: 'Active', draft: 'Draft', archived: 'Archived' }[value] ?? 'Unavailable'}
    </span>
  );
}

function CategoryActions({ row, onAdd, onEdit, onArchive, parent, menu, setMenu }) {
  const key = rowKey(row);
  const close = () => setMenu(null);
  const run = (handler) => {
    close();
    handler(row);
  };
  return (
    <div
      className={styles.menu}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && menu === key) close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && menu === key) {
          close();
          event.currentTarget.querySelector('button')?.focus();
        }
      }}
    >
      <button
        type="button"
        className={styles.icon}
        aria-label={'Actions for ' + row.name}
        aria-expanded={menu === key}
        onClick={() => setMenu(menu === key ? null : key)}
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {menu === key && (
        <div className={styles.menuItems}>
          {row.status !== 'archived' && (
            <button type="button" onClick={() => run(onEdit)}>
              {parent ? 'Edit subcategory' : 'Edit category'}
            </button>
          )}
          {!parent && row.status !== 'archived' && (
            <button type="button" onClick={() => run(onAdd)}>
              Add subcategory
            </button>
          )}
          {row.status === 'active' && (!parent || parent.status === 'active') && (
            <a href={'/shop/' + pathFor(row)} target="_blank" rel="noreferrer" onClick={close}>
              View on storefront
            </a>
          )}
          {row.status !== 'archived' && (
            <button className={styles.danger} type="button" onClick={() => run(onArchive)}>
              {parent ? 'Archive subcategory' : 'Archive category'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CategoryChildren({ root, children, countProducts, actions }) {
  return (
    <section
      className={styles.children}
      id={'category-children-' + root.id}
      aria-labelledby={'category-children-title-' + root.id}
    >
      <header>
        <div>
          <h2 id={'category-children-title-' + root.id}>{root.name} subcategories</h2>
          <p>{plural(children.length, 'subcategory', 'subcategories')}</p>
        </div>
        {root.status !== 'archived' && (
          <button type="button" className={ui.btnSecondary} onClick={() => actions.onAdd(root)}>
            <Plus size={15} aria-hidden="true" /> Add subcategory
          </button>
        )}
      </header>
      {children.map((row) => (
        <div className={styles.child} key={rowKey(row)}>
          <span className={styles.childName}>
            <GitBranch size={14} aria-hidden="true" />
            {row.name}
          </span>
          <span className={styles.childCount}>{countProducts(row)}</span>
          <Status value={row.status} />
          {row.status !== 'archived' ? (
            <div className={styles.childActions}>
              <button
                className={styles.textButton}
                type="button"
                aria-label={'Edit ' + row.name}
                onClick={() => actions.onEdit(row)}
              >
                Edit
              </button>
              <CategoryActions row={row} parent={root} {...actions} />
            </div>
          ) : null}
        </div>
      ))}
      {!children.length && <p className={styles.childEmpty}>No subcategories to show.</p>}
    </section>
  );
}

export default function CategoryWorkspace({
  items,
  counts,
  loading,
  error,
  reload,
  onAdd,
  onEdit,
  onArchive,
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [view, setView] = useState('grid');
  const [expanded, setExpanded] = useState(null);
  const [menu, setMenu] = useState(null);
  const mobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, () => false);
  const query = search.trim().toLowerCase();
  const filtering = Boolean(query || status);
  const roots = items.filter((row) => !row.parentId);
  const subcategories = items.filter((row) => row.parentId);
  const matchesName = (row) => !query || (row.name + ' ' + row.slug).toLowerCase().includes(query);
  const matchesStatus = (row) => !status || row.status === status;
  const rows = roots.flatMap((root) => {
    const children = subcategories.filter((row) => row.parentId === root.id);
    const matching = children.filter(
      (row) => (matchesName(root) || matchesName(row)) && matchesStatus(row),
    );
    return (matchesName(root) && matchesStatus(root)) || matching.length
      ? [{ root, children, matching }]
      : [];
  });
  const openId = expanded ?? rows[0]?.root.id;
  const selected = rows.find((entry) => entry.root.id === openId);
  const inline = mobile || view === 'list';
  const actions = { onAdd, onEdit, onArchive, menu, setMenu };
  const clear = () => {
    setSearch('');
    setStatus('');
    setExpanded(null);
    setMenu(null);
  };
  const countProducts = (row) =>
    counts && row.status === 'active'
      ? plural(counts.byCategory.get(pathFor(row)) ?? 0, 'published product')
      : 'Product count unavailable';
  const panel = (entry) => (
    <CategoryChildren
      root={entry.root}
      children={entry.matching}
      countProducts={countProducts}
      actions={actions}
    />
  );

  return (
    <>
      <section className={styles.stats} aria-label="Catalogue summary">
        {[
          [Folder, 'Main categories', roots.length],
          [GitBranch, 'Subcategories', subcategories.length],
          [Gem, 'Total products', counts?.total],
        ].map(([Icon, label, value]) => (
          <div className={styles.stat} key={label}>
            <span className={styles.statIcon}>
              <Icon size={18} aria-hidden="true" />
            </span>
            <div>
              <span>{label}</span>
              <strong>
                {loading || error || value === null || value === undefined ? 'Unavailable' : value}
              </strong>
              {label === 'Total products' && counts && !loading && !error && (
                <small>Published</small>
              )}
            </div>
          </div>
        ))}
      </section>
      <section aria-label="Manage categories">
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search categories"
              placeholder="Search categories…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setExpanded(null);
                setMenu(null);
              }}
            />
          </label>
          <select
            className={styles.filter}
            aria-label="Filter categories by status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setExpanded(null);
              setMenu(null);
            }}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
          {filtering && (
            <button type="button" className={styles.textButton} onClick={clear}>
              Clear filters
            </button>
          )}
          <span className={styles.results} aria-live="polite">
            {!loading && !error ? plural(rows.length, 'category', 'categories') : ''}
          </span>
          <div className={styles.switch} role="group" aria-label="Category view">
            {[
              [LayoutGrid, 'grid'],
              [List, 'list'],
            ].map(([Icon, name]) => (
              <button
                type="button"
                className={styles.icon}
                key={name}
                aria-label={name === 'grid' ? 'Grid view' : 'List view'}
                aria-pressed={view === name}
                onClick={() => {
                  setView(name);
                  setMenu(null);
                }}
              >
                <Icon size={17} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <div className={styles.grid} role="status" aria-label="Loading categories">
            {Array.from({ length: 4 }, (_, index) => (
              <div className={styles.skeleton} key={index} />
            ))}
          </div>
        ) : null}
        {!loading && error && (
          <ErrorState
            title="Categories are temporarily unavailable"
            message={error}
            onRetry={reload}
          />
        )}
        {!loading && !error && rows.length === 0 && (
          <EmptyState
            title={filtering ? 'No categories match your filters' : 'Create your first category'}
            description={
              filtering
                ? 'Try a different name or status.'
                : 'Organize your products into categories to make your store easier to explore.'
            }
            action={
              <button type="button" className={ui.btn} onClick={filtering ? clear : () => onAdd()}>
                {filtering ? 'Clear filters' : 'Add category'}
              </button>
            }
          />
        )}
        {!loading && !error && rows.length > 0 && (
          <>
            <div className={view === 'list' ? styles.list : styles.grid}>
              {rows.map((entry) => {
                const { root, children } = entry;
                const image =
                  root.images?.find((img) => img.role === 'primary')?.url ||
                  root.images?.[0]?.url ||
                  photography[root.slug];
                const open = openId === root.id;
                return (
                  <Fragment key={root.id}>
                    <article className={styles.card} data-expanded={open}>
                      <div className={styles.image}>
                        {image ? (
                          <img src={image} alt="" loading="lazy" />
                        ) : (
                          <ImageOff size={24} aria-hidden="true" />
                        )}
                      </div>
                      <div className={styles.cardBody}>
                        <div className={styles.cardTitle}>
                          <h2>{root.name}</h2>
                          <Status value={root.status} />
                        </div>
                        <p className={styles.cardMeta}>
                          {countProducts(root)} ·{' '}
                          {plural(children.length, 'subcategory', 'subcategories')}
                        </p>
                        <div className={styles.cardFoot}>
                          <button
                            type="button"
                            className={styles.expand}
                            aria-expanded={open}
                            aria-controls={open ? 'category-children-' + root.id : undefined}
                            aria-label={(open ? 'Hide ' : 'Show ') + root.name + ' subcategories'}
                            onClick={() => {
                              setExpanded(open ? '' : root.id);
                              setMenu(null);
                            }}
                          >
                            {open ? 'Hide subcategories' : 'Subcategories'}{' '}
                            <ChevronDown size={14} aria-hidden="true" />
                          </button>
                          {root.status !== 'archived' && (
                            <CategoryActions row={root} {...actions} />
                          )}
                        </div>
                      </div>
                    </article>
                    {inline && open && panel(entry)}
                  </Fragment>
                );
              })}
            </div>
            {!inline && selected && panel(selected)}
          </>
        )}
      </section>
    </>
  );
}

export function CategoriesHeader({ onAdd }) {
  return (
    <header className={styles.header}>
      <div>
        <div className={styles.breadcrumb}>
          Catalogue <ChevronRight size={12} aria-hidden="true" />{' '}
          <span aria-current="page">Categories</span>
        </div>
        <h1>Categories</h1>
        <p>Organize your jewellery catalogue.</p>
      </div>
      <button type="button" className={ui.btn} onClick={() => onAdd()}>
        <Plus size={17} aria-hidden="true" /> Add category
      </button>
    </header>
  );
}
