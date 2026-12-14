import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveAdminEnv } from '../config/env.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import { DataAdapterProvider } from '../context/DataAdapterContext.jsx';
import { AdminBasePathContext } from '../routes/adminPaths.js';
import { routes as adminRoutes } from '../routes/routes.jsx';
import { apiClient } from '../services/apiClient.js';
import { createAdm03ApiAdapter } from '../services/adapters/adm03ApiAdapter.js';
import { createAdm03PreviewAdapter } from '../services/adapters/adm03PreviewAdapter.js';
import {
  PERMISSION_CAPABILITIES,
  PROPOSED_ROLES,
  sanitizeCustomerRecord,
} from '../services/adapters/adm03Roles.js';
import { DEFAULT_TEST_ADMIN, renderRoute } from './renderWithRouter.jsx';

describe('ADM-03 Business Management workspaces', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('gates Customers, Discounts, and Staff & Access navigation behind explicit enablement', async () => {
    vi.stubEnv('DEV', true);
    vi.stubEnv('PROD', false);
    const previewRender = renderRoute('/customers');
    expect(await screen.findByRole('heading', { name: 'Customers' })).toBeInTheDocument();
    const previewNav = screen.getByRole('navigation', { name: 'Workspace sections' });
    expect(within(previewNav).getByRole('link', { name: 'Customers' })).toBeInTheDocument();
    expect(within(previewNav).getByRole('link', { name: 'Discounts' })).toBeInTheDocument();
    expect(within(previewNav).getByRole('link', { name: 'Staff & Access' })).toBeInTheDocument();
    previewRender.unmount();

    const apiRender = renderRoute('/', { catalogueAdapter: { isPreview: false } });
    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Customers' })).not.toBeInTheDocument();
    apiRender.unmount();

    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_ENABLE_ADM03_NAV', 'true');
    vi.stubEnv('VITE_ADM03_DATA_MODE', 'preview');
    renderRoute('/', { businessAdapter: createAdm03PreviewAdapter() });
    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    const prodNav = screen.getByRole('navigation', { name: 'Workspace sections' });
    expect(within(prodNav).queryByRole('link', { name: 'Customers' })).not.toBeInTheDocument();
    expect(within(prodNav).queryByRole('link', { name: 'Discounts' })).not.toBeInTheDocument();
    expect(within(prodNav).queryByRole('link', { name: 'Staff & Access' })).not.toBeInTheDocument();
  });

  it('can enable business fixtures without enabling mock authentication or catalogue data', () => {
    const env = { VITE_ADMIN_DATA_MODE: 'api', VITE_ADM03_DATA_MODE: 'preview' };
    expect(resolveAdminEnv({ ...env, DEV: true, PROD: false })).toMatchObject({
      dataMode: 'api',
      allowDevPreview: false,
      allowDevBusinessPreview: true,
    });
    expect(resolveAdminEnv({ ...env, DEV: false, PROD: true })).toMatchObject({
      dataMode: 'api',
      allowDevPreview: false,
      allowDevBusinessPreview: false,
    });
  });

  it('supports searching and filtering Customers in preview mode and fails closed in API mode', async () => {
    const user = userEvent.setup();
    const { unmount } = renderRoute('/customers');

    const tableRegion = await screen.findByRole('region', { name: 'Customer table' });
    expect(within(tableRegion).getByText('Ananya Deshmukh')).toBeInTheDocument();
    expect(within(tableRegion).getByText('Kavya Nair')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search name, email or phone/i);
    await user.type(searchInput, 'ananya.deshmukh');
    await waitFor(() => {
      const region = screen.getByRole('region', { name: 'Customer table' });
      expect(within(region).queryByText('Kavya Nair')).not.toBeInTheDocument();
      expect(within(region).getByText('Ananya Deshmukh')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      expect(
        within(screen.getByRole('region', { name: 'Customer table' })).getByText('Kavya Nair'),
      ).toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText('Account status'), 'disabled');
    await waitFor(() => {
      const region = screen.getByRole('region', { name: 'Customer table' });
      expect(within(region).getByText('Diya Chatterjee')).toBeInTheDocument();
      expect(within(region).queryByText('Ananya Deshmukh')).not.toBeInTheDocument();
    });
    unmount();

    renderRoute('/customers', { catalogueAdapter: { isPreview: false } });
    expect(
      await screen.findByRole('heading', { name: 'Customer records unavailable' }),
    ).toBeInTheDocument();
  });

  it('strips sensitive authentication secrets and keeps lifecycle/notes unavailable on customer profile', async () => {
    const leaked = {
      id: 'cust-secret-test',
      fullName: 'Vikram Sethi',
      email: 'vikram@example.test',
      status: 'active',
      passwordHash: '$2b$10$hashvalue',
      googleUid: 'uid-google-123',
      firebaseToken: 'eyJhbGciOiJSUzI1NiJ9',
      sessionId: 'sess-secret-999',
      adminMfaSecret: 'JBSWY3DPEHPK3PXP',
      authVersion: 4,
      orders: [],
      addresses: [],
    };
    const sanitized = sanitizeCustomerRecord(leaked);
    expect(sanitized.passwordHash).toBeUndefined();
    expect(sanitized.googleUid).toBeUndefined();
    expect(sanitized.firebaseToken).toBeUndefined();
    expect(sanitized.sessionId).toBeUndefined();
    expect(sanitized.adminMfaSecret).toBeUndefined();
    expect(sanitized.authVersion).toBeUndefined();
    expect(sanitized.fullName).toBe('Vikram Sethi');

    renderRoute('/customers/cust-01');
    expect(await screen.findByRole('heading', { name: 'Ananya Deshmukh' })).toBeInTheDocument();
    expect(screen.getByText('AYR-2026-0142')).toBeInTheDocument();
    expect(screen.getByText(/14 Bandra West Linking Rd/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deactivate account' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save notes' })).toBeDisabled();
  });

  it('validates and creates a promotion in Discounts preview mode without enabling checkout coupons', async () => {
    const user = userEvent.setup();
    renderRoute('/discounts');

    expect(await screen.findByRole('heading', { name: 'Discounts & Coupons' })).toBeInTheDocument();
    const tableRegion = await screen.findByRole('region', { name: 'Discounts table' });
    expect(within(tableRegion).getByText('WELCOME500')).toBeInTheDocument();
    expect(screen.getByText(/Proposed Capability — Inactive in Checkout/i)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /Create discount/i }));
    expect(await screen.findByRole('heading', { name: 'Create Discount' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create discount' }));
    expect(await screen.findByText('Promotion name is required.')).toBeInTheDocument();
    expect(
      screen.getByText('Coupon code must be 3–40 uppercase letters, numbers, or hyphens.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Promotion name/i), 'Akshaya Gold Offer');
    await user.type(screen.getByLabelText(/Coupon code/i), 'akshaya15');
    expect(
      screen.getByText(/Code AKSHAYA15 offers 15% off on the entire catalogue/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create discount' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Akshaya Gold Offer' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Back to Discounts/i }));
    const updatedTable = await screen.findByRole('region', { name: 'Discounts table' });
    expect(within(updatedTable).getByText('AKSHAYA15')).toBeInTheDocument();
  });

  it('renders Staff & Access roles matrix, keeps mutations gated, and enforces last-owner & self-lockout protections', async () => {
    const user = userEvent.setup();
    renderRoute('/access');

    expect(await screen.findByRole('heading', { name: 'Staff & Access' })).toBeInTheDocument();
    expect(
      screen.getByText(/Proposed RBAC Model — Backend Enforcement Pending/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Roles & Permission Matrix/i }));
    const matrixRegion = await screen.findByRole('region', { name: 'Permission matrix table' });
    const matrixTable = within(matrixRegion).getByRole('table');
    for (const role of PROPOSED_ROLES) {
      expect(within(matrixTable).getByText(role.label)).toBeInTheDocument();
    }
    for (const cap of PERMISSION_CAPABILITIES) {
      expect(within(matrixTable).getByText(cap.label)).toBeInTheDocument();
    }

    await user.click(screen.getByRole('button', { name: /Invite staff/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send invitation' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Close' }));

    const previewAdapter = createAdm03PreviewAdapter();
    await expect(
      previewAdapter.updateStaffMember('staff-01', { status: 'inactive' }),
    ).rejects.toMatchObject({ code: 'LAST_OWNER_PROTECTED', status: 409 });

    await previewAdapter.updateStaffMember('staff-02', { role: 'store_owner' });
    await expect(
      previewAdapter.updateStaffMember('staff-01', { status: 'inactive' }),
    ).rejects.toMatchObject({ code: 'SELF_LOCKOUT_PREVENTED', status: 409 });

    const apiAdapter = createAdm03ApiAdapter();
    expect(Object.values(apiAdapter.capabilities).every((flag) => flag === false)).toBe(true);
    await expect(apiAdapter.listCustomers()).rejects.toMatchObject({ status: 503 });
    await expect(apiAdapter.listDiscounts()).rejects.toMatchObject({ status: 503 });
    await expect(apiAdapter.listAccessData()).rejects.toMatchObject({ status: 503 });
  });

  it('wires production API integration to live capability discovery, fails closed when unavailable, and clears on logout', async () => {
    const user = userEvent.setup();
    vi.stubEnv('DEV', false);
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_ADM03_DATA_MODE', 'preview');

    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path.startsWith('/admin/customers')) {
        return { data: { capabilities: { customersDirectory: true } }, meta: { total: 0 } };
      }
      if (path.startsWith('/admin/discounts')) {
        return {
          data: {
            summary: { total: 0, active: 0, scheduled: 0, expired: 0 },
            items: [],
            capabilities: { management: true },
          },
          meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1, hasNextPage: false },
        };
      }
      if (path.startsWith('/admin/access')) {
        return { data: { capabilities: { staffDirectory: false } }, meta: { total: 0 } };
      }
      if (path.startsWith('/admin/products')) {
        return { data: { items: [] }, meta: { total: 0 } };
      }
      if (path.startsWith('/admin/categories') || path.startsWith('/admin/collections')) {
        return { data: { items: [] } };
      }
      if (path.startsWith('/admin/overview') || path.startsWith('/admin/dashboard')) {
        return { data: {} };
      }
      return { data: {} };
    });

    const authAdapter = {
      getSession: vi.fn().mockResolvedValue({ administrator: DEFAULT_TEST_ADMIN }),
      login: vi.fn(),
      logout: vi.fn().mockResolvedValue({ ok: true }),
    };

    const router = createMemoryRouter(adminRoutes, { initialEntries: ['/'] });
    const rendered = render(
      <AuthProvider initialSession={DEFAULT_TEST_ADMIN} adapter={authAdapter}>
        <DataAdapterProvider>
          <AdminBasePathContext.Provider value="">
            <RouterProvider router={router} />
          </AdminBasePathContext.Provider>
        </DataAdapterProvider>
      </AuthProvider>,
    );

    const nav = await screen.findByRole('navigation', { name: 'Workspace sections' });
    await waitFor(() => {
      expect(within(nav).getByRole('link', { name: 'Customers' })).toBeInTheDocument();
      expect(within(nav).getByRole('link', { name: 'Discounts' })).toBeInTheDocument();
    });
    expect(within(nav).queryByRole('link', { name: 'Staff & Access' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Products' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Media' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Settings' })).toBeInTheDocument();

    const discoveryCallsBefore = getSpy.mock.calls.filter(([p]) =>
      String(p).includes('/admin/customers'),
    ).length;
    await user.click(within(nav).getByRole('link', { name: 'Discounts' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Discounts & Coupons' }),
    ).toBeInTheDocument();
    const discoveryCallsAfter = getSpy.mock.calls.filter(([p]) =>
      String(p).includes('/admin/customers'),
    ).length;
    expect(discoveryCallsAfter).toBe(discoveryCallsBefore);

    await user.click(screen.getByRole('button', { name: /profile menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => {
      expect(authAdapter.logout).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByRole('navigation', { name: 'Workspace sections' }),
      ).not.toBeInTheDocument();
    });
    rendered.unmount();

    const failingClient = {
      get: vi
        .fn()
        .mockRejectedValue(Object.assign(new Error('Service unavailable'), { status: 503 })),
      post: vi.fn(),
      patch: vi.fn(),
      request: vi.fn(),
    };
    const partialRender = renderRoute('/', {
      businessAdapter: createAdm03ApiAdapter(failingClient),
      catalogueAdapter: { isPreview: false },
    });
    const safeNav = await screen.findByRole('navigation', { name: 'Workspace sections' });
    await waitFor(() => {
      expect(failingClient.get).toHaveBeenCalled();
    });
    expect(within(safeNav).queryByRole('link', { name: 'Customers' })).not.toBeInTheDocument();
    expect(within(safeNav).queryByRole('link', { name: 'Discounts' })).not.toBeInTheDocument();
    expect(within(safeNav).queryByRole('link', { name: 'Staff & Access' })).not.toBeInTheDocument();
    expect(within(safeNav).getByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(within(safeNav).getByRole('link', { name: 'Products' })).toBeInTheDocument();
    expect(within(safeNav).getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    partialRender.unmount();
  });
});
