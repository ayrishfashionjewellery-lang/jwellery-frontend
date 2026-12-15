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
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { adminBrand } from '../../config/brand.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useBusinessAdapter } from '../../hooks/useBusinessAdapter.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { joinAdminPath, stripAdminBase, useAdminBasePath } from '../../routes/adminPaths.js';
import { isValidOrderUuid } from '../../services/adapters/ordersAdapter.js';

import styles from './AdminLayout.module.css';

const SIDEBAR_STORAGE_KEY = 'ayra:admin:sidebar-collapsed';

function resolveNavFeatures(businessAdapter) {
  const enabled = Boolean(
    import.meta.env.DEV && !import.meta.env.PROD && businessAdapter?.isPreview,
  );
  return {
    customers: enabled,
    discounts: enabled,
    access: enabled,
  };
}

const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      {
        to: '',
        label: 'Overview',
        icon: LayoutDashboard,
        match: (rel) => rel === '/' || rel === '',
      },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      {
        to: '/products',
        label: 'Products',
        icon: Gem,
        match: (rel) => rel.startsWith('/products') || rel.startsWith('/catalog/products'),
      },
      {
        to: '/categories',
        label: 'Categories',
        icon: FolderTree,
        match: (rel) => rel.startsWith('/categories') || rel.startsWith('/catalog/categories'),
      },
      {
        to: '/collections',
        label: 'Collections',
        icon: Layers,
        match: (rel) => rel.startsWith('/collections') || rel.startsWith('/catalog/collections'),
      },
      {
        to: '/media',
        label: 'Media',
        icon: Image,
        match: (rel) => rel.startsWith('/media'),
      },
    ],
  },
  {
    label: 'Operations',
    items: [
      {
        to: '/inventory',
        label: 'Inventory',
        icon: Boxes,
        match: (rel) => rel.startsWith('/inventory') || rel.startsWith('/catalog/inventory'),
      },
      {
        to: '/orders',
        label: 'Orders',
        icon: Package,
        match: (rel) => rel.startsWith('/orders') && !rel.startsWith('/orders/reconciliation'),
      },
    ],
  },
  {
    label: 'Business',
    items: [
      {
        to: '/customers',
        label: 'Customers',
        icon: Users,
        feature: 'customers',
        match: (rel) => rel.startsWith('/customers'),
      },
      {
        to: '/discounts',
        label: 'Discounts',
        icon: Tag,
        feature: 'discounts',
        match: (rel) => rel.startsWith('/discounts'),
      },
    ],
  },
  {
    label: 'Store',
    items: [
      {
        to: '/settings',
        label: 'Settings',
        icon: Settings,
        match: (rel) => rel.startsWith('/settings'),
      },
      {
        to: '/access',
        label: 'Staff & Access',
        icon: ShieldCheck,
        feature: 'access',
        match: (rel) => rel.startsWith('/access'),
      },
    ],
  },
];

const ADVANCED_ITEMS = [
  {
    to: '/reconciliation',
    label: 'Order Reconciliation',
    icon: AlertTriangle,
    match: (rel) => rel.startsWith('/reconciliation') || rel.startsWith('/orders/reconciliation'),
  },
  {
    to: '/system',
    label: 'System Health',
    icon: Activity,
    match: (rel) => rel.startsWith('/system'),
  },
];

function resolveBreadcrumbSegments(pathname, basePath = '') {
  const rel = stripAdminBase(pathname, basePath);
  if (rel === '/' || rel === '') return ['Workspace', 'Overview'];
  if (rel.startsWith('/products/new') || rel.startsWith('/catalog/products/new')) {
    return ['Catalogue', 'Products', 'Create product'];
  }
  if (rel.endsWith('/variants')) return ['Catalogue', 'Products', 'Variants'];
  if (rel.startsWith('/products/') || rel.startsWith('/catalog/products/')) {
    return ['Catalogue', 'Products', 'Edit product'];
  }
  if (rel.startsWith('/products') || rel.startsWith('/catalog/products')) {
    return ['Catalogue', 'Products'];
  }
  if (rel.startsWith('/categories') || rel.startsWith('/catalog/categories')) {
    return ['Catalogue', 'Categories'];
  }
  if (rel.startsWith('/collections') || rel.startsWith('/catalog/collections')) {
    return ['Catalogue', 'Collections'];
  }
  if (rel.startsWith('/media')) return ['Catalogue', 'Media'];
  if (rel.startsWith('/inventory') || rel.startsWith('/catalog/inventory')) {
    return ['Operations', 'Inventory'];
  }
  if (rel.startsWith('/reconciliation') || rel.startsWith('/orders/reconciliation')) {
    return ['Advanced', 'Order Reconciliation'];
  }
  if (rel.startsWith('/system')) return ['Advanced', 'System Health'];
  if (rel.startsWith('/orders/')) return ['Operations', 'Orders', 'Order detail'];
  if (rel.startsWith('/orders')) return ['Operations', 'Orders'];
  if (rel.startsWith('/customers/')) return ['Business', 'Customers', 'Customer profile'];
  if (rel.startsWith('/customers')) return ['Business', 'Customers'];
  if (rel.startsWith('/discounts/new')) return ['Business', 'Discounts', 'New promotion'];
  if (rel.startsWith('/discounts/')) return ['Business', 'Discounts', 'Promotion details'];
  if (rel.startsWith('/discounts')) return ['Business', 'Discounts'];
  if (rel.startsWith('/access')) return ['Store', 'Staff & Access'];
  if (rel.startsWith('/settings')) return ['Store', 'Settings'];
  return ['Workspace', 'Store administration'];
}

function getInitials(name = 'AO') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'AO';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

function readInitialSidebarCollapsed() {
  try {
    return window.localStorage?.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function AdminLayout() {
  const { pathname } = useLocation();
  const basePath = useAdminBasePath();
  const adminPath = (subpath = '') => joinAdminPath(basePath, subpath);
  const { administrator, logout } = useAuth();
  const adapter = useCatalogueAdapter();
  const businessAdapter = useBusinessAdapter();
  const [liveNavigation, setLiveNavigation] = useState(null);
  useEffect(() => {
    if (!businessAdapter.isIntegrated || !administrator?.id) {
      Promise.resolve().then(() => setLiveNavigation((prev) => (prev ? null : prev)));
      return undefined;
    }
    const controller = new AbortController();
    businessAdapter
      .discoverNavigation({ signal: controller.signal })
      .then((features) => {
        if (!controller.signal.aborted) {
          setLiveNavigation({ features, id: administrator.id });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLiveNavigation({ features: {}, id: administrator.id });
        }
      });
    return () => controller.abort();
  }, [businessAdapter, administrator?.id]);
  const navFeatures = !administrator?.id
    ? { customers: false, discounts: false, access: false }
    : businessAdapter.isIntegrated
      ? liveNavigation?.id === administrator.id
        ? (liveNavigation?.features ?? {})
        : { customers: false, discounts: false, access: false }
      : resolveNavFeatures(businessAdapter);
  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.feature || navFeatures[item.feature]),
  })).filter((group) => group.items.length > 0);
  const navigate = useNavigate();

  const [drawerOpenPath, setDrawerOpenPath] = useState(null);
  const drawerOpen = drawerOpenPath === pathname;
  const [railCollapsed, setRailCollapsed] = useState(readInitialSidebarCollapsed);
  const [advancedManualOpen, setAdvancedManualOpen] = useState(false);
  const relPath = stripAdminBase(pathname, basePath);
  const isAdvancedRoute =
    relPath.startsWith('/reconciliation') ||
    relPath.startsWith('/orders/reconciliation') ||
    relPath.startsWith('/system');
  const advancedExpanded = advancedManualOpen || isAdvancedRoute;

  const [tooltip, setTooltip] = useState(null);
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
  const profileBtnRef = useRef(null);
  const profileMenuRef = useRef(null);

  const toggleRailCollapsed = () => {
    setRailCollapsed((prev) => {
      const next = !prev;
      setTooltip(null);
      try {
        window.localStorage?.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage restriction
      }
      return next;
    });
  };

  const setDrawerOpen = (open) => {
    setDrawerOpenPath(open ? pathname : null);
    if (!open) {
      menuBtnRef.current?.focus();
    }
  };

  const showCollapsedTooltip = (event, label) => {
    if (!railCollapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 10,
    });
  };

  const hideCollapsedTooltip = () => {
    setTooltip(null);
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
        if (profileOpen) {
          setProfileOpen(false);
          profileBtnRef.current?.focus();
        }
        setSearchOpen(false);
        setTooltip(null);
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
  }, [profileOpen]);

  useEffect(() => {
    if (!profileOpen) return undefined;
    const timer = window.setTimeout(() => {
      profileMenuRef.current?.querySelector('[role="menuitem"]')?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [profileOpen]);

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

  const handleProfileMenuKeyDown = (event) => {
    if (!profileMenuRef.current) return;
    const items = Array.from(profileMenuRef.current.querySelectorAll('[role="menuitem"]'));
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setProfileOpen(false);
    }
  };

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
    setLiveNavigation(null);
    await logout();
    navigate(adminPath('/login'), { replace: true });
  };

  const displayName = administrator?.fullName || 'Store Owner';
  const roleLabel = administrator?.role || 'Administrator';
  const breadcrumbSegments = resolveBreadcrumbSegments(pathname, basePath);
  const monogram = adminBrand.wordmark?.slice(0, 1) || 'A';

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
          {railCollapsed ? (
            <span className={styles.monogramBadge} aria-label={adminBrand.wordmark}>
              {monogram}
            </span>
          ) : (
            <div className={styles.brandIdentity}>
              <div className={styles.wordmark} data-brand-mark="">
                {adminBrand.wordmark}
              </div>
              <div className={styles.descriptor}>Store Atelier</div>
            </div>
          )}

          <button
            type="button"
            className={styles.collapseBtn}
            onClick={toggleRailCollapsed}
            aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!railCollapsed}
            title={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {railCollapsed ? (
              <PanelLeftOpen size={15} strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={15} strokeWidth={1.6} aria-hidden="true" />
            )}
          </button>

          <button
            ref={closeBtnRef}
            type="button"
            className={styles.drawerCloseBtn}
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={16} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>

        <nav className={styles.nav} aria-label="Workspace sections">
          {visibleNavGroups.map((group) => (
            <div key={group.label} className={styles.navGroup}>
              {!railCollapsed ? <div className={styles.navGroupLabel}>{group.label}</div> : null}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = item.match(relPath);
                return (
                  <NavLink
                    key={item.to || 'overview'}
                    to={adminPath(item.to)}
                    end={item.to === ''}
                    title={railCollapsed ? item.label : undefined}
                    aria-label={item.label}
                    onMouseEnter={(e) => showCollapsedTooltip(e, item.label)}
                    onMouseLeave={hideCollapsedTooltip}
                    onFocus={(e) => showCollapsedTooltip(e, item.label)}
                    onBlur={hideCollapsedTooltip}
                    className={() => `${styles.navLink} ${active ? styles.navLinkActive : ''}`}
                  >
                    <span className={styles.navLinkInner}>
                      <Icon
                        size={18}
                        strokeWidth={1.6}
                        className={styles.navIcon}
                        aria-hidden="true"
                      />
                      {!railCollapsed ? (
                        <span className={styles.navLabel}>{item.label}</span>
                      ) : null}
                    </span>
                  </NavLink>
                );
              })}
            </div>
          ))}

          <div className={styles.advancedSection}>
            <button
              type="button"
              className={styles.advancedToggle}
              onClick={() => setAdvancedManualOpen((prev) => !prev)}
              aria-expanded={advancedExpanded}
              aria-label="Advanced"
              title={railCollapsed ? 'Advanced' : undefined}
              onMouseEnter={(e) => showCollapsedTooltip(e, 'Advanced')}
              onMouseLeave={hideCollapsedTooltip}
              onFocus={(e) => showCollapsedTooltip(e, 'Advanced')}
              onBlur={hideCollapsedTooltip}
            >
              <span className={styles.advancedToggleLeft}>
                <SlidersHorizontal size={16} strokeWidth={1.6} aria-hidden="true" />
                {!railCollapsed ? <span>Advanced</span> : null}
              </span>
              {!railCollapsed ? (
                advancedExpanded ? (
                  <ChevronDown size={14} strokeWidth={1.6} aria-hidden="true" />
                ) : (
                  <ChevronRight size={14} strokeWidth={1.6} aria-hidden="true" />
                )
              ) : null}
            </button>

            {advancedExpanded ? (
              <div className={styles.navGroup}>
                {ADVANCED_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = item.match(relPath);
                  return (
                    <NavLink
                      key={item.to}
                      to={adminPath(item.to)}
                      title={railCollapsed ? item.label : undefined}
                      aria-label={item.label}
                      onMouseEnter={(e) => showCollapsedTooltip(e, item.label)}
                      onMouseLeave={hideCollapsedTooltip}
                      onFocus={(e) => showCollapsedTooltip(e, item.label)}
                      onBlur={hideCollapsedTooltip}
                      className={() => `${styles.navLink} ${active ? styles.navLinkActive : ''}`}
                    >
                      <span className={styles.navLinkInner}>
                        <Icon
                          size={17}
                          strokeWidth={1.6}
                          className={styles.navIcon}
                          aria-hidden="true"
                        />
                        {!railCollapsed ? (
                          <span className={styles.navLabel}>{item.label}</span>
                        ) : null}
                      </span>
                    </NavLink>
                  );
                })}
              </div>
            ) : null}
          </div>
        </nav>

        <div className={styles.sidebarFooter}>
          <span className={styles.footerMonogram} aria-hidden="true">
            {monogram}
          </span>
          {!railCollapsed ? (
            <div className={styles.footerMeta}>
              <span className={styles.footerTitle}>Ayrish Jewels Admin</span>
              <span className={styles.footerSub}>Store administration</span>
            </div>
          ) : null}
        </div>

        {railCollapsed && tooltip ? (
          <div
            role="tooltip"
            className={styles.collapsedTooltip}
            style={{ top: `${tooltip.top}px`, left: `${tooltip.left}px` }}
          >
            {tooltip.label}
          </div>
        ) : null}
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
              <Menu size={16} strokeWidth={1.6} aria-hidden="true" />
              <span>Menu</span>
            </button>

            <nav aria-label="Breadcrumb" className={styles.breadcrumbNav}>
              <ol className={styles.breadcrumbList}>
                {breadcrumbSegments.map((segment, index) => {
                  const isLast = index === breadcrumbSegments.length - 1;
                  return (
                    <li key={`${segment}-${index}`} className={styles.breadcrumbItem}>
                      {index > 0 ? (
                        <span className={styles.breadcrumbSep} aria-hidden="true">
                          /
                        </span>
                      ) : null}
                      <span
                        className={isLast ? styles.breadcrumbCurrent : styles.breadcrumbParent}
                        aria-current={isLast ? 'page' : undefined}
                      >
                        {segment}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </nav>
          </div>

          <div
            ref={searchWrapRef}
            className={`${styles.searchWrap} ${mobileSearchOpen ? styles.searchWrapMobileOpen : ''}`}
          >
            <form onSubmit={handleSearchSubmit} className={styles.searchForm} role="search">
              <Search
                size={15}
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
                  ref={profileBtnRef}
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
                    <span className={styles.profileRole}>{roleLabel}</span>
                  </span>{' '}
                  <span className="visually-hidden">profile menu</span>
                  <ChevronDown
                    size={14}
                    strokeWidth={1.6}
                    className={styles.profileChevron}
                    aria-hidden="true"
                  />
                </button>

                {profileOpen ? (
                  <div
                    ref={profileMenuRef}
                    className={styles.profileMenu}
                    role="menu"
                    aria-label="Account actions"
                    onKeyDown={handleProfileMenuKeyDown}
                  >
                    <div className={styles.profileMenuHeader}>
                      <span className={styles.avatar} aria-hidden="true">
                        {getInitials(displayName)}
                      </span>
                      <div className={styles.profileMenuIdentity}>
                        <span className={styles.profileMenuName}>{displayName}</span>
                        <span className={styles.profileMenuSub}>
                          {administrator.email || roleLabel}
                        </span>
                      </div>
                    </div>

                    {basePath ? (
                      <Link
                        to="/"
                        role="menuitem"
                        className={styles.profileMenuItem}
                        onClick={() => setProfileOpen(false)}
                      >
                        <ExternalLink size={14} strokeWidth={1.6} aria-hidden="true" />
                        <span>View Storefront</span>
                      </Link>
                    ) : null}
                    <Link
                      to={adminPath('/settings')}
                      role="menuitem"
                      className={styles.profileMenuItem}
                      onClick={() => setProfileOpen(false)}
                    >
                      <Settings size={14} strokeWidth={1.6} aria-hidden="true" />
                      <span>Settings</span>
                    </Link>
                    <Link
                      to={adminPath('/system')}
                      role="menuitem"
                      className={styles.profileMenuItem}
                      onClick={() => setProfileOpen(false)}
                    >
                      <Activity size={14} strokeWidth={1.6} aria-hidden="true" />
                      <span>System Health</span>
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.profileMenuItem} ${styles.profileMenuSignOut}`}
                      onClick={handleLogout}
                    >
                      <LogOut size={14} strokeWidth={1.6} aria-hidden="true" />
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
