import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { resolveAdminEnv } from '../config/env.js';
import { createAuthAdapter } from '../services/adapters/authAdapter.js';

import { renderRoute } from './renderWithRouter.jsx';

describe('admin authentication & production fail-closed guardrails', () => {
  it('forces API mode and disables preview mode in production builds', () => {
    const prodEnv = resolveAdminEnv({
      PROD: true,
      DEV: false,
      VITE_ADMIN_DATA_MODE: 'preview',
    });
    expect(prodEnv.isProduction).toBe(true);
    expect(prodEnv.dataMode).toBe('api');
    expect(prodEnv.allowDevPreview).toBe(false);
    expect(resolveAdminEnv({ PROD: true, VITE_API_BASE_URL: '/api/v1 ' }).apiBaseUrl).toBe(
      '/api/v1',
    );
    expect(resolveAdminEnv({ PROD: true, VITE_API_BASE_URL: '   ' }).apiBaseUrl).toBe('/api/v1');

    const adapter = createAuthAdapter({
      mode: 'preview',
      isProduction: true,
      apiClient: { get: vi.fn(), request: vi.fn() },
    });
    expect(adapter.mode).toBe('api');
    expect(adapter.isPreviewCapable).toBe(false);
    expect(() => adapter.enterDevPreviewSession()).toThrow(/strictly disabled in production/i);
  });

  it('redirects protected routes to /login when unauthenticated (fail-closed)', async () => {
    const { router } = renderRoute('/catalog/products', { initialSession: null });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(
      await screen.findByRole('button', { name: 'Log in' }),
    ).toBeInTheDocument();
  });

  it('fails closed when server returns a customer session instead of administrator', async () => {
    const apiClient = {
      get: vi
        .fn()
        .mockResolvedValue({ data: { customer: { id: 'cust-1', email: 'c@example.com' } } }),
      request: vi.fn(),
    };
    const authAdapter = createAuthAdapter({ mode: 'api', isProduction: true, apiClient });

    const { router } = renderRoute('/', { initialSession: undefined, authAdapter });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/administrator access/i);
  });

  it('shows invalid credentials and exposes only the requested sign-in controls', async () => {
    const user = userEvent.setup();
    const apiClient = {
      get: vi.fn().mockResolvedValue({ data: { customer: null } }),
      request: vi.fn().mockRejectedValue({
        code: 'INVALID_CREDENTIALS',
        message: 'Email or credentials were not accepted',
      }),
    };
    const authAdapter = createAuthAdapter({ mode: 'api', isProduction: true, apiClient });

    renderRoute('/login', { initialSession: null, authAdapter });

    const usernameInput = await screen.findByLabelText('Username');
    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput).toHaveAttribute('type', 'password');

    await user.type(usernameInput, 'operator-fixture');
    await user.type(passwordInput, 'wrong-passphrase-15chars');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Username or password was not accepted.',
    );
    expect(screen.getByText('Welcome back.')).toBeInTheDocument();
    expect(screen.getByText('Authorized personnel only')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /register|create account|sign up/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /google|github/i })).not.toBeInTheDocument();

    expect(screen.queryByLabelText(/authenticator code/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Forgot password?' })).not.toBeInTheDocument();
  });

  it('ignores URL query params, localStorage, and sessionStorage tampering on protected routes', async () => {
    window.localStorage.setItem('ayra:admin:preview', 'true');
    window.sessionStorage.setItem(
      'ayra:admin:dev-preview-session',
      '{"administrator":{"id":"fake"}}',
    );

    const { router } = renderRoute('/catalog/inventory?preview=1&dataMode=preview', {
      initialSession: null,
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });

    const previewAdapter = createAuthAdapter({ mode: 'preview', isProduction: false });
    previewAdapter.enterDevPreviewSession();
    expect(window.localStorage.length).toBe(1);
    expect(window.sessionStorage.length).toBe(1);

    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('prevents slow stale getSession responses from overwriting a newer sign-in', async () => {
    const user = userEvent.setup();
    let resolveSlowSession;
    const slowSessionPromise = new Promise((resolve) => {
      resolveSlowSession = resolve;
    });

    const apiClient = {
      get: vi.fn().mockReturnValue(slowSessionPromise),
      request: vi.fn().mockResolvedValue({
        data: {
          administrator: {
            id: 'admin-live-1',
            fullName: 'Live Admin',
            username: 'admin-fixture',
          },
        },
      }),
    };
    const authAdapter = createAuthAdapter({ mode: 'api', isProduction: true, apiClient });

    const { router } = renderRoute('/login', { initialSession: undefined, authAdapter });

    await user.type(await screen.findByLabelText('Username'), 'admin-fixture');
    await user.type(screen.getByLabelText('Password'), 'valid-passphrase-15chars');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });

    // Resolve slow anonymous session check AFTER sign-in has completed cleanly.
    resolveSlowSession({ data: { customer: null } });
    await Promise.resolve();
    expect(router.state.location.pathname).toBe('/');
    expect(apiClient.request).toHaveBeenCalledWith(
      '/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: {
          username: 'admin-fixture',
          password: 'valid-passphrase-15chars',
        },
      }),
    );
  });
});
