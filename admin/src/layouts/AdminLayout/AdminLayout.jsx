import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  FolderTree,
  Gem,
  Image,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Package,
  Plus,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { adminBrand } from '../../config/brand.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { joinAdminPath, stripAdminBase, useAdminBasePath } from '../../routes/adminPaths.js';

import styles from './AdminLayout.module.css';

const NAV_GROUPS = [
  {
    label: 'Operations',
    items: [
      { to: '', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/orders', label: 'Orders', icon: Package, end: true, badge: 'Read-Only' },
      { to: '/reconciliation', label: 'Reconciliation', icon: AlertTriangle },
      { to: '/inventory', label: 'Inventory', icon: Boxes },
    ],
  },
  {
    label: 'Catalogue (Phase 14)',
    items: [
      { to: '/products', label: 'Products', icon: Gem },
      { to: '/categories', label: 'Categories', icon: FolderTree },
      { to: '/collections', label: 'Collections', icon: Layers },
      { to: '/media', label: 'Media Library', icon: Image },
    ],
  },
  {
    label: 'Client & House',
    items: [
      { to: '/customers', label: 'Customers', icon: Users, badge: 'Phase 17' },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

function resolveBreadcrumb(pathname, basePath = '') {
  const rel = stripAdminBase(pathname, basePath);
  if (rel === '/') return 'Admin / Overview';
  if (rel.startsWith('/products/new') || rel.startsWith('/catalog/products/new')) {
    return 'Admin / Products / New Draft';
  }
  if (rel.endsWith('/variants')) return 'Admin / Products / Variant Matrix';
  if (rel.startsWith('/products/') || rel.startsWith('/catalog/products/')) {
    return 'Admin / Products / Editor';
  }
  if (rel.startsWith('/products') || rel.startsWith('/catalog/products')) {
    return 'Admin / Products';
  }
  if (rel.startsWith('/categories') || rel.startsWith('/catalog/categories')) {
    return 'Admin / Categories';
  }
  if (rel.startsWith('/collections') || rel.startsWith('/catalog/collections')) {
    return 'Admin / Collections';
  }
  if (rel.startsWith('/inventory') || rel.startsWith('/catalog/inventory')) {
    return 'Admin / Inventory';
  }
  if (rel.startsWith('/media')) return 'Admin / Media Library';
  if (rel.startsWith('/reconciliation') || rel.startsWith('/orders/reconciliation')) {
    return 'Admin / Orders / Reconciliation';
  }
  if (rel.startsWith('/orders/')) return 'Admin / Orders / Detail';
  if (rel.startsWith('/orders')) return 'Admin / Orders';
  if (rel.startsWith('/customers')) return 'Admin / Customers';
  if (rel.startsWith('/settings')) return 'Admin / Settings';
  return 'Admin';
}

export default function AdminLayout() {
  const { pathname } = useLocation();
  const basePath = useAdminBasePath();
  const adminPath = (subpath = '') => joinAdminPath(basePath, subpath);
  const [drawerOpenPath, setDrawerOpenPath] = useState(null);
  const drawerOpen = drawerOpenPath === pathname;
  const menuBtnRef = useRef(null);
  const closeBtnRef = useRef(null);
  const railRef = useRef(null);
  const restoreFocusToMenu = () => {
    menuBtnRef.current?.focus();
  };
  const setDrawerOpen = (open) => {
    setDrawerOpenPath(open ? pathname : null);
    if (!open) {
      restoreFocusToMenu();
    }
  };
  const { administrator, logout } = useAuth();
  const adapter = useCatalogueAdapter();
  const navigate = useNavigate();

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

  const handleLogout = async () => {
    await logout();
    navigate(adminPath('/login'), { replace: true });
  };

  return (
    <div className={styles.shell}>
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
        className={`${styles.rail} ${drawerOpen ? styles.railOpen : ''}`}
        aria-label="Admin primary navigation"
      >
        <div className={styles.brandHeader}>
          <div>
            <div className={styles.wordmark} data-brand-mark="">
              {adminBrand.wordmark}
            </div>
            <div className={styles.descriptor}>{adminBrand.descriptor}</div>
          </div>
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
              <div className={styles.navGroupLabel}>{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to || 'overview'}
                    to={adminPath(item.to)}
                    end={item.end}
                    className={({ isActive }) =>
                      `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
                    }
                  >
                    <span className={styles.navLinkInner}>
                      <Icon size={15} strokeWidth={1.5} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge ? <span className={styles.navBadge}>{item.badge}</span> : null}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className={styles.railFooter}>
          <strong>{adapter.isPreview ? 'Dev Preview Adapter' : 'API Adapter Mode'}</strong>
          <p className={styles.railFooterNote}>
            {adapter.isPreview
              ? 'Local sample fixtures only. Zero live MongoDB persistence.'
              : 'Connected to /api/v1 boundary. Mock fallback disabled.'}
          </p>
        </div>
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

          <div className={styles.topbarRight}>
            <span className={adapter.isPreview ? styles.modePillPreview : styles.modePillApi}>
              {adapter.isPreview ? 'Dev Preview · Non-Connected' : 'Production API Boundary'}
            </span>

            <Link to={adminPath('/products/new')} className={styles.quickCreateBtn}>
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>New Product</span>
            </Link>

            {administrator ? (
              <div className={styles.accountCluster}>
                <span className={styles.accountLabel} title={administrator.username}>
                  {administrator.fullName}
                </span>
                <button
                  type="button"
                  className={styles.logoutBtn}
                  onClick={handleLogout}
                  aria-label="Sign out"
                >
                  <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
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
