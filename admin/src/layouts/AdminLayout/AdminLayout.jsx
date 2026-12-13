import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Boxes,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderTree,
  Gem,
  Image,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { adminBrand } from '../../config/brand.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { joinAdminPath, stripAdminBase, useAdminBasePath } from '../../routes/adminPaths.js';
import { isValidOrderUuid } from '../../services/adapters/ordersAdapter.js';

import styles from './AdminLayout.module.css';

/**
 * Progressive feature flags: unsupported modules stay hidden from primary navigation until their
 * backend endpoints and commercial policies are implemented (ADM-05 Customers, ADM-06 Discounts).
 */
const ADMIN_NAV_FEATURES = Object.freeze({
  customers: false,
  discounts: false,
});

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ to: '', label: 'Dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    label: 'Catalogue',
    items: [
      { to: '/products', label: 'Products', icon: Gem },
      { to: '/categories', label: 'Categories', icon: FolderTree },
      { to: '/collections', label: 'Collections', icon: Layers },
      { to: '/media', label: 'Media', icon: Image },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/inventory', label: 'Inventory', icon: Boxes },
      { to: '/orders', label: 'Orders', icon: Package, end: true },
    ],
  },
  {
    label: 'Store',
    items: [{ to: '/settings', label: 'Settings', icon: Settings }],
  },
];

const ADVANCED_ITEMS = [
  { to: '/reconciliation', label: 'Order Reconciliation', icon: AlertTriangle },
  { to: '/system', label: 'System Health', icon: Activity },
];

function resolveBreadcrumb(pathname, basePath = '') {
  const rel = stripAdminBase(pathname, basePath);
  if (rel === '/') return 'Dashboard';
  if (rel.startsWith('/products/new') || rel.startsWith('/catalog/products/new')) {
    return 'Products / Add Product';
  }
  if (rel.endsWith('/variants')) return 'Products / Variants';
  if (rel.startsWith('/products/') || rel.startsWith('/catalog/products/')) {
    return 'Products / Edit';
  }
  if (rel.startsWith('/products') || rel.startsWith('/catalog/products')) {
    return 'Products';
  }
  if (rel.startsWith('/categories') || rel.startsWith('/catalog/categories')) {
    return 'Categories';
  }
  if (rel.startsWith('/collections') || rel.startsWith('/catalog/collections')) {
    return 'Collections';
  }
  if (rel.startsWith('/inventory') || rel.startsWith('/catalog/inventory')) {
    return 'Inventory';
  }
  if (rel.startsWith('/media')) return 'Media';
  if (rel.startsWith('/reconciliation') || rel.startsWith('/orders/reconciliation')) {
    return 'Advanced / Order Reconciliation';
  }
  if (rel.startsWith('/system')) return 'Advanced / System Health';
  if (rel.startsWith('/orders/')) return 'Orders / Detail';
  if (rel.startsWith('/orders')) return 'Orders';
  if (rel.startsWith('/customers')) return 'Customers';
  if (rel.startsWith('/settings')) return 'Settings';
  return 'Store Management';
}

function getInitials(name = 'SO') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'SO';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export default function AdminLayout() {
  const { pathname } = useLocation();
  const basePath = useAdminBasePath();
  const adminPath = (subpath = '') => joinAdminPath(basePath, subpath);
  const { administrator, logout } = useAuth();
  const adapter = useCatalogueAdapter();
  const navigate = useNavigate();

  const [drawerOpenPath, setDrawerOpenPath] = useState(null);
  const drawerOpen = drawerOpenPath === pathname;
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [advancedManualOpen, setAdvancedManualOpen] = useState(false);
  const relPath = stripAdminBase(pathname, basePath);
  const isAdvancedRoute =
    relPath.startsWith('/reconciliation') ||
    relPath.startsWith('/orders/reconciliation') ||
    relPath.startsWith('/system');
  const advancedExpanded = advancedManualOpen || isAdvancedRoute;

  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const menuBtnRef = useRef(null);
  const closeBtnRef = useRef(null);
  const railRef = useRef(null);
  const searchInputRef = useRef(null);
  const searchWrapRef = useRef(null);
  const profileWrapRef = useRef(null);

  const setDrawerOpen = (open) => {
    setDrawerOpenPath(open ? pathname : null);
    if (!open) {
      menuBtnRef.current?.focus();
    }
  };

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 0);
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpenPath(null);
        menuBtnRef.current?.focus();
        return;
      }
      if (event.key === 'Tab' && railRef.current) {
        const focusable = Array.from(
          railRef.current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setMobileSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
      } else if (event.key === 'Escape') {
        setProfileOpen(false);
        setSearchOpen(false);
      }
    };
    const onPointerDown = (event) => {
      if (profileWrapRef.current && !profileWrapRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await adapter.listProducts(
          { q: trimmed, page: 1, pageSize: 5 },
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setSearchResults(res?.items || []);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSearchResults([]);
        }
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, adapter]);

  const trimmedSearch = searchQuery.trim();
  const visibleSearchResults = trimmedSearch.length >= 2 ? searchResults : [];
  const matchesOrderUuid = isValidOrderUuid(trimmedSearch);

  const navigateFromSearch = (targetSubpath) => {
    setSearchQuery('');
    setSearchOpen(false);
    setMobileSearchOpen(false);
    navigate(adminPath(targetSubpath));
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    if (matchesOrderUuid) {
      navigateFromSearch(`/orders/${encodeURIComponent(trimmedSearch)}`);
      return;
    }
    if (visibleSearchResults.length > 0) {
      navigateFromSearch(`/products/${encodeURIComponent(visibleSearchResults[0].publicId)}`);
    }
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    navigate(adminPath('/login'), { replace: true });
  };

  const displayName = administrator?.fullName || 'Store Owner';

  return (
    <div className={`${styles.shell} ${railCollapsed ? styles.shellCollapsed : ''}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      {drawerOpen ? (
        <div
          className={styles.drawerBackdrop}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        ref={railRef}
        className={`${styles.rail} ${drawerOpen ? styles.railOpen : ''} ${railCollapsed ? styles.railCollapsed : ''}`}
        aria-label="Admin primary navigation"
      >
        <div className={styles.brandHeader}>
          <div className={styles.brandIdentity}>
            <div className={styles.wordmark} data-brand-mark="">
              {adminBrand.wordmark}
            </div>
            {!railCollapsed ? <div className={styles.descriptor}>Store Management</div> : null}
          </div>

          <button
            type="button"
            className={styles.collapseBtn}
            onClick={() => setRailCollapsed((prev) => !prev)}
            aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!railCollapsed}
            title={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {railCollapsed ? (
              <PanelLeftOpen size={15} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={15} strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>

          <button
            ref={closeBtnRef}
            type="button"
            className={styles.drawerCloseBtn}
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <nav className={styles.nav} aria-label="Workspace sections">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className={styles.navGroup}>
              {!railCollapsed ? <div className={styles.navGroupLabel}>{group.label}</div> : null}
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to || 'dashboard'}
                    to={adminPath(item.to)}
                    end={item.end}
                    title={item.label}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
                    }
                  >
                    <span className={styles.navLinkInner}>
                      <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                      {!railCollapsed ? <span>{item.label}</span> : null}
                    </span>
                  </NavLink>
                );
              })}
            </div>
          ))}

          {ADMIN_NAV_FEATURES.customers || ADMIN_NAV_FEATURES.discounts ? null : null}

          <div className={styles.advancedSection}>
            <button
              type="button"
              className={styles.advancedToggle}
              onClick={() => setAdvancedManualOpen((prev) => !prev)}
              aria-expanded={advancedExpanded}
              title="Advanced"
            >
              {!railCollapsed ? <span>Advanced</span> : null}
              {advancedExpanded ? (
                <ChevronDown size={14} strokeWidth={1.6} aria-hidden="true" />
              ) : (
                <ChevronRight size={14} strokeWidth={1.6} aria-hidden="true" />
              )}
            </button>

            {advancedExpanded ? (
              <div className={styles.navGroup}>
                {ADVANCED_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={adminPath(item.to)}
                      title={item.label}
                      aria-label={item.label}
                      className={({ isActive }) =>
                        `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
                      }
                    >
                      <span className={styles.navLinkInner}>
                        <Icon size={15} strokeWidth={1.5} aria-hidden="true" />
                        {!railCollapsed ? <span>{item.label}</span> : null}
                      </span>
                    </NavLink>
                  );
                })}
              </div>
            ) : null}
          </div>
        </nav>
      </aside>

      <div className={styles.workspace}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              ref={menuBtnRef}
              type="button"
              className={styles.menuBtn}
              onClick={() => setDrawerOpen(true)}
              aria-expanded={drawerOpen}
              aria-label="Open navigation menu"
            >
              <Menu size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Menu</span>
            </button>
            <span className={styles.breadcrumb}>{resolveBreadcrumb(pathname, basePath)}</span>
          </div>

          <div
            ref={searchWrapRef}
            className={`${styles.searchWrap} ${mobileSearchOpen ? styles.searchWrapMobileOpen : ''}`}
          >
            <form onSubmit={handleSearchSubmit} className={styles.searchForm} role="search">
              <Search
                size={14}
                strokeWidth={1.6}
                className={styles.searchIcon}
                aria-hidden="true"
              />
              <label htmlFor="admin-global-search" className="visually-hidden">
                Search products or order ID
              </label>
              <input
                ref={searchInputRef}
                id="admin-global-search"
                type="search"
                className={styles.searchInput}
                placeholder="Search products or order ID…"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
              />
              <kbd className={styles.searchKbd} aria-hidden="true">
                ⌘K
              </kbd>
            </form>

            {searchOpen && trimmedSearch.length >= 2 ? (
              <div
                className={styles.searchDropdown}
                role="region"
                aria-label="Quick search results"
              >
                {matchesOrderUuid ? (
                  <button
                    type="button"
                    className={styles.searchResultBtn}
                    onClick={() =>
                      navigateFromSearch(`/orders/${encodeURIComponent(trimmedSearch)}`)
                    }
                  >
                    <span>Open Order {trimmedSearch.slice(0, 8)}…</span>
                    <span className={styles.searchResultMeta}>Order</span>
                  </button>
                ) : null}

                {visibleSearchResults.map((item) => (
                  <button
                    key={item.publicId}
                    type="button"
                    className={styles.searchResultBtn}
                    onClick={() =>
                      navigateFromSearch(`/products/${encodeURIComponent(item.publicId)}`)
                    }
                  >
                    <span>{item.name}</span>
                    <span className={styles.searchResultMeta}>{item.status}</span>
                  </button>
                ))}

                {!matchesOrderUuid && visibleSearchResults.length === 0 ? (
                  <div className={styles.searchEmpty}>No matching products found.</div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className={styles.topbarRight}>
            <button
              type="button"
              className={styles.mobileSearchBtn}
              aria-label="Toggle search"
              aria-expanded={mobileSearchOpen}
              onClick={() => {
                setMobileSearchOpen((prev) => !prev);
                window.setTimeout(() => searchInputRef.current?.focus(), 0);
              }}
            >
              <Search size={16} strokeWidth={1.6} aria-hidden="true" />
            </button>

            {administrator ? (
              <div ref={profileWrapRef} className={styles.profileWrap}>
                <button
                  type="button"
                  className={styles.profileBtn}
                  onClick={() => setProfileOpen((prev) => !prev)}
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                >
                  <span className={styles.avatar} aria-hidden="true">
                    {getInitials(displayName)}
                  </span>
                  <span className={styles.profileMeta}>
                    <span className={styles.profileName}>{displayName}</span>{' '}
                    <span className={styles.profileRole}>Administrator</span>
                  </span>{' '}
                  <span className="visually-hidden">profile menu</span>
                  <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
                </button>

                {profileOpen ? (
                  <div className={styles.profileMenu} role="menu" aria-label="Account actions">
                    {basePath ? (
                      <Link
                        to="/"
                        role="menuitem"
                        className={styles.profileMenuItem}
                        onClick={() => setProfileOpen(false)}
                      >
                        <ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />
                        <span>View Storefront</span>
                      </Link>
                    ) : null}
                    <Link
                      to={adminPath('/settings')}
                      role="menuitem"
                      className={styles.profileMenuItem}
                      onClick={() => setProfileOpen(false)}
                    >
                      <Settings size={14} strokeWidth={1.5} aria-hidden="true" />
                      <span>Settings</span>
                    </Link>
                    <Link
                      to={adminPath('/system')}
                      role="menuitem"
                      className={styles.profileMenuItem}
                      onClick={() => setProfileOpen(false)}
                    >
                      <Activity size={14} strokeWidth={1.5} aria-hidden="true" />
                      <span>System Health</span>
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.profileMenuItem} ${styles.profileMenuSignOut}`}
                      onClick={handleLogout}
                    >
                      <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </header>

        <main id="main-content" className={styles.content} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
