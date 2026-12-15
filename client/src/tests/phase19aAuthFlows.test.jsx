import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../state/AuthContext.jsx';
import { AUTH_STATUS, useAuth } from '../state/authStore.js';
import { addLine, BAG_STORAGE_KEY, serializeBag } from '../state/bagStore.js';

import { fail, installMockApi, ok, SAMPLE_CUSTOMER } from './mockApi.js';
import { renderRoute } from './renderWithRouter.jsx';

/**
 * Phase 19A storefront authentication flows. Every test uses the MOCKED API (`mockApi.js`):
 * they verify client behaviour against the documented Phase 15 contract, not the backend itself
 * (see `client/e2e-live/` for live backend tests).
 */
const TOKEN = 'T'.repeat(43);
const STRONG = 'correct horse battery staple';

function deferred() {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
}

function Probe() {
  const auth = useAuth();
  return (
    <p data-testid="probe">
      {auth.status}|{auth.customer?.email ?? ''}|{String(auth.expired)}
    </p>
  );
}

describe('AuthProvider (MOCKED api)', () => {
  it('restores once under StrictMode and ignores an administrator session', async () => {
    const api = { session: vi.fn(async () => ({ administrator: { id: 'a1' } })) };
    render(
      <StrictMode>
        <AuthProvider api={api}>
          <Probe />
        </AuthProvider>
      </StrictMode>,
    );
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('signed-out||false'));
    expect(api.session).toHaveBeenCalledTimes(1);
  });

  it('a slow restore that finishes after sign-in cannot overwrite the new session', async () => {
    const slow = deferred();
    const api = {
      session: vi.fn(() => slow.promise),
      signIn: vi.fn(async () => ({ customer: SAMPLE_CUSTOMER })),
    };
    const handle = {};
    function Grab() {
      const auth = useAuth();
      useEffect(() => {
        handle.auth = auth;
      });
      return null;
    }
    render(
      <AuthProvider api={api}>
        <Grab />
        <Probe />
      </AuthProvider>,
    );
    await act(() => handle.auth.signIn({ email: 'test@example.com', password: STRONG }));
    await act(async () => slow.resolve({ customer: null }));
    expect(screen.getByTestId('probe')).toHaveTextContent(`signed-in|${SAMPLE_CUSTOMER.email}`);
  });

  it('reports unavailable (not signed out) when the session cannot be checked', async () => {
    const api = { session: vi.fn(async () => Promise.reject(new TypeError('offline'))) };
    render(
      <AuthProvider api={api}>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('probe')).toHaveTextContent(AUTH_STATUS.UNAVAILABLE),
    );
  });

  it('a failed sign-out re-checks and stays signed in honestly', async () => {
    const api = {
      session: vi.fn(async () => ({ customer: SAMPLE_CUSTOMER })),
      signOut: vi.fn(async () => Promise.reject(new TypeError('offline'))),
    };
    const handle = {};
    function Grab() {
      const auth = useAuth();
      useEffect(() => {
        handle.auth = auth;
      });
      return null;
    }
    render(
      <AuthProvider api={api}>
        <Grab />
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('signed-in'));
    await act(() => expect(handle.auth.signOut()).rejects.toBeTruthy());
    expect(api.session).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('probe')).toHaveTextContent('signed-in');
  });

  it('never writes session data to Web Storage', async () => {
    const api = { session: vi.fn(async () => ({ customer: SAMPLE_CUSTOMER })) };
    render(
      <AuthProvider api={api}>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('signed-in'));
    const stored = JSON.stringify({ ...window.localStorage, ...window.sessionStorage });
    expect(stored).not.toContain(SAMPLE_CUSTOMER.email);
    expect(stored).not.toMatch(/session|auth/i);
  });
});

describe('registration and email verification (MOCKED api)', () => {
  it('registration leads to a verification-required state without signing in', async () => {
    const api = installMockApi({ 'POST /auth/register': ok({ accepted: true }, 202) });
    const user = userEvent.setup();
    renderRoute('/account/register');
    await screen.findByRole('heading', { level: 1, name: 'Create Account' });
    await user.type(screen.getByRole('textbox', { name: /Full name/ }), 'Test Customer');
    await user.type(screen.getByRole('textbox', { name: /Email/ }), 'test@example.com');
    await user.type(screen.getByLabelText(/^Password/), STRONG);
    await user.type(screen.getByLabelText(/^Confirm password/), STRONG);
    await user.click(screen.getByRole('button', { name: 'Create Account' }));
    const notice = await screen.findByTestId('verification-required');
    expect(notice).toHaveTextContent('test@example.com');
    expect(notice).not.toHaveTextContent(/has been sent|we sent|delivered/i);
    expect(api.callsTo('POST /auth/login')).toHaveLength(0);
    expect(api.callsTo('GET /auth/session')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument();
  });

  it('removes the token from the URL, confirms with the password and offers sign in', async () => {
    const api = installMockApi({
      'POST /auth/email-verification/confirm': ok({ emailVerified: true }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute(`/account/verify-email#token=${TOKEN}`);
    await screen.findByRole('heading', { level: 1, name: 'Verify Your Email' });
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await user.type(screen.getByLabelText(/^Password/), STRONG);
    await user.click(screen.getByRole('button', { name: 'Verify Email' }));
    expect(await screen.findByTestId('verified')).toBeInTheDocument();
    expect(api.callsTo('POST /auth/email-verification/confirm')[0].body).toEqual({
      token: TOKEN,
      password: STRONG,
    });
    expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain(
      TOKEN,
    );
  });

  it('an invalid, expired or used token is explained and a new link can be requested', async () => {
    const api = installMockApi({
      'POST /auth/email-verification/confirm': fail(400, 'TOKEN_INVALID'),
      'POST /auth/email-verification': ok({ accepted: true }, 202),
    });
    const user = userEvent.setup();
    renderRoute(`/account/verify-email?token=${TOKEN}`);
    await user.type(await screen.findByLabelText(/^Password/), STRONG);
    await user.click(screen.getByRole('button', { name: 'Verify Email' }));
    expect(await screen.findByTestId('verifyEmail-error')).toHaveTextContent(
      /expired or already been used/,
    );
    const resend = screen.getByTestId('resend');
    await user.type(within(resend).getByRole('textbox', { name: /Email/ }), 'test@example.com');
    await user.click(within(resend).getByRole('button', { name: 'Send a New Link' }));
    expect(await screen.findByTestId('resend-accepted')).toHaveTextContent(/If this email/);
    expect(api.callsTo('POST /auth/email-verification')).toHaveLength(1);
  });

  it('a malformed link is rejected without a request', async () => {
    const api = installMockApi();
    renderRoute('/account/verify-email#token=bad');
    expect(await screen.findByTestId('link-invalid')).toBeInTheDocument();
    expect(api.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  });
});

describe('sign in, protected routes and sign out (MOCKED api)', () => {
  it('signs in and returns to a safe protected destination', async () => {
    const api = installMockApi({
      'POST /auth/login': ok({ customer: SAMPLE_CUSTOMER }),
      'GET /me/orders?page=1&pageSize=10': [
        200,
        {
          success: true,
          data: { items: [] },
          meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0, hasNextPage: false },
          requestId: 'req-test',
        },
      ],
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/account/orders');
    await screen.findByRole('heading', { level: 1, name: 'Sign In' });
    expect(router.state.location.search).toBe('?returnTo=%2Faccount%2Forders');
    await user.type(screen.getByRole('textbox', { name: /Email/ }), 'test@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'any-existing-password');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByTestId('orders-empty')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/account/orders');
    expect(api.callsTo('POST /auth/login')[0].body).toEqual({
      email: 'test@example.com',
      password: 'any-existing-password',
    });
    expect(screen.getByRole('link', { name: 'Account, signed in' })).toBeInTheDocument();
  });

  it('ignores an external returnTo', async () => {
    installMockApi({ 'POST /auth/login': ok({ customer: SAMPLE_CUSTOMER }) });
    const user = userEvent.setup();
    const { router } = renderRoute('/account/sign-in?returnTo=//evil.example/x');
    await user.type(await screen.findByRole('textbox', { name: /Email/ }), 'test@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'pw');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/account'));
  });

  it('keeps the guest bag on sign in (no merge endpoint, no merge claimed)', async () => {
    window.localStorage.setItem(
      BAG_STORAGE_KEY,
      serializeBag(
        addLine([], {
          productId: 'demo-ring-01',
          variantId: 'demo-ring-01--yellow-gold--12',
          options: {},
        }).lines,
      ),
    );
    installMockApi({ 'POST /auth/login': ok({ customer: SAMPLE_CUSTOMER }) });
    const user = userEvent.setup();
    renderRoute('/account/sign-in');
    await user.type(await screen.findByRole('textbox', { name: /Email/ }), 'test@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'pw');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    await screen.findByRole('heading', { level: 1, name: SAMPLE_CUSTOMER.fullName });
    expect(window.localStorage.getItem(BAG_STORAGE_KEY)).toContain('demo-ring-01--yellow-gold--12');
    expect(screen.queryByText(/merged/i)).not.toBeInTheDocument();
  });

  it('shows a retry state, not a sign-in redirect, when the session check fails', async () => {
    const api = installMockApi({ 'GET /auth/session': fail(503, 'SERVICE_UNAVAILABLE') });
    const user = userEvent.setup();
    renderRoute('/account');
    expect(await screen.findByTestId('account-unavailable')).toHaveTextContent(
      'temporarily unavailable',
    );
    api.set('GET /auth/session', ok({ customer: SAMPLE_CUSTOMER }));
    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: SAMPLE_CUSTOMER.fullName }),
    ).toBeVisible();
  });

  it('signs out through the server and confirms it', async () => {
    const api = installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'POST /auth/logout': ok({ signedOut: true }),
    });
    const user = userEvent.setup();
    renderRoute('/account');
    await user.click(await screen.findByRole('button', { name: 'Sign Out' }));
    expect(await screen.findByTestId('signed-out')).toBeInTheDocument();
    expect(api.callsTo('POST /auth/logout')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument();
  });

  it('a failed sign-out says the customer is still signed in', async () => {
    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'POST /auth/logout': fail(503, 'SERVICE_UNAVAILABLE'),
    });
    const user = userEvent.setup();
    renderRoute('/account');
    await user.click(await screen.findByRole('button', { name: 'Sign Out' }));
    expect(await screen.findByTestId('sign-out-error')).toHaveTextContent(
      'You are still signed in',
    );
  });

  it('a 401 while saving marks the session expired and asks to sign in again', async () => {
    installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'PATCH /me': fail(401, 'UNAUTHENTICATED'),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/account/profile');
    const name = await screen.findByRole('textbox', { name: /Full name/ });
    await user.clear(name);
    await user.type(name, 'New Name');
    await user.click(screen.getByRole('button', { name: 'Save Profile' }));
    expect(await screen.findByTestId('session-expired')).toBeInTheDocument();
    expect(router.state.location.search).toContain('reason=expired');
  });
});

describe('profile (MOCKED api)', () => {
  it('sends only changed editable fields and shows saved after the API confirms', async () => {
    const api = installMockApi({
      'GET /auth/session': ok({ customer: SAMPLE_CUSTOMER }),
      'PATCH /me': ({ body }) =>
        ok({ customer: { ...SAMPLE_CUSTOMER, mobile: `+91${body.mobile.slice(-10)}` } }),
    });
    const user = userEvent.setup();
    renderRoute('/account/profile');
    await user.type(await screen.findByRole('textbox', { name: /Mobile/ }), '98765 43210');
    await user.click(screen.getByRole('button', { name: 'Save Profile' }));
    expect(await screen.findByTestId('profile-saved')).toBeInTheDocument();
    expect(api.callsTo('PATCH /me')[0].body).toEqual({ mobile: '9876543210' });
    expect(screen.getByRole('textbox', { name: /Mobile/ })).toHaveValue('9876543210');
  });

  it('clears the mobile with null and reports a failed save honestly', async () => {
    const api = installMockApi({
      'GET /auth/session': ok({ customer: { ...SAMPLE_CUSTOMER, mobile: '+919876543210' } }),
      'PATCH /me': fail(503, 'SERVICE_UNAVAILABLE'),
    });
    const user = userEvent.setup();
    renderRoute('/account/profile');
    await user.clear(await screen.findByRole('textbox', { name: /Mobile/ }));
    await user.click(screen.getByRole('button', { name: 'Save Profile' }));
    expect(await screen.findByTestId('profile-error')).toHaveTextContent('Profile not saved');
    expect(api.callsTo('PATCH /me')[0].body).toEqual({ mobile: null });
    expect(screen.queryByTestId('profile-saved')).not.toBeInTheDocument();
  });
});

describe('reset password (MOCKED api)', () => {
  it('changes the password with the link token and ends local session state', async () => {
    const api = installMockApi({
      'POST /auth/password-reset/confirm': ok({ passwordChanged: true }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute(`/account/reset-password#token=${TOKEN}`);
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await user.type(await screen.findByLabelText(/^New password/), STRONG);
    await user.type(screen.getByLabelText(/^Confirm new password/), STRONG);
    await user.click(screen.getByRole('button', { name: 'Reset Password' }));
    expect(await screen.findByTestId('password-changed')).toBeInTheDocument();
    expect(api.callsTo('POST /auth/password-reset/confirm')[0].body).toEqual({
      token: TOKEN,
      password: STRONG,
    });
  });

  it('an unusable token leads to a new-link request', async () => {
    installMockApi({ 'POST /auth/password-reset/confirm': fail(400, 'TOKEN_INVALID') });
    const user = userEvent.setup();
    renderRoute(`/account/reset-password#token=${TOKEN}`);
    await user.type(await screen.findByLabelText(/^New password/), STRONG);
    await user.type(screen.getByLabelText(/^Confirm new password/), STRONG);
    await user.click(screen.getByRole('button', { name: 'Reset Password' }));
    expect(await screen.findByTestId('reset-link-unusable')).toHaveTextContent(/already used/);
    expect(screen.getByRole('link', { name: 'Request a New Link' })).toHaveAttribute(
      'href',
      '/account/forgot-password',
    );
  });
});

describe('checkout requires a customer session (MOCKED api)', () => {
  it('sends a guest who opens checkout to sign in and keeps the destination', async () => {
    installMockApi();
    const { router } = renderRoute('/checkout');
    await screen.findByRole('heading', { level: 1, name: 'Sign In' });
    expect(router.state.location.pathname).toBe('/account/sign-in');
    expect(router.state.location.search).toBe('?returnTo=%2Fcheckout');
  });
});
