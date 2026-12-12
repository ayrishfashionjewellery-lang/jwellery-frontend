import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { authApi as defaultAuthApi } from '../services/account/authService.js';
import { HTTP_ERROR_CODES, HttpError } from '../services/http/httpClient.js';
import { clearRecentlyViewed } from '../services/product/recentlyViewed.js';

import { AUTH_CHANNEL, AUTH_STATUS, AuthContext } from './authStore.js';

const RECHECK_AFTER_MS = 60_000;

function customerFrom(data) {
  return data && typeof data === 'object' && data.customer && typeof data.customer === 'object'
    ? data.customer
    : null;
}

function openChannel() {
  try {
    return typeof BroadcastChannel === 'function' ? new BroadcastChannel(AUTH_CHANNEL) : null;
  } catch {
    return null;
  }
}

/**
 * The one customer authentication provider. Behaviour:
 * - Restores once per document (a ref guard survives React StrictMode's effect replay), and
 *   concurrent `refresh()` calls share one request.
 * - Every state change bumps a version; a response that arrives after a newer change (for
 *   example a slow restore finishing after sign-out) is ignored, so it cannot restore a session.
 * - Other tabs are told only "changed" over a BroadcastChannel (no data) and re-check the API;
 *   a tab returning to the foreground re-checks at most once a minute.
 */
export function AuthProvider({ children, api = defaultAuthApi }) {
  const [state, setState] = useState({
    status: AUTH_STATUS.UNKNOWN,
    customer: null,
    expired: false,
    error: null,
  });
  const versionRef = useRef(0);
  const changingSession = useRef(false);
  // Counts sign-ins completed in this tab. Commerce uses it to merge guest data only after an
  // explicit sign-in here — never on a session restore or another tab's sign-in.
  const [signInSerial, setSignInSerial] = useState(0);
  const inflightRef = useRef(null);
  const startedRef = useRef(false);
  const checkedAtRef = useRef(0);
  const channelRef = useRef(null);
  const statusRef = useRef(state.status);
  // Phase 20B: a signed-in customer's recently viewed pieces never carry over to whoever uses
  // the tab next (sign-out, expiry or a switch to another account).
  const signedInCustomerRef = useRef(null);
  const customerKey = state.status === AUTH_STATUS.SIGNED_IN ? (state.customer?.id ?? '') : null;
  useEffect(() => {
    if (state.status === AUTH_STATUS.UNKNOWN || state.status === AUTH_STATUS.UNAVAILABLE) return;
    const previous = signedInCustomerRef.current;
    if (previous !== null && previous !== customerKey) clearRecentlyViewed();
    signedInCustomerRef.current = customerKey;
  }, [state.status, customerKey]);

  useEffect(() => {
    statusRef.current = state.status;
  }, [state.status]);

  const announce = useCallback(() => {
    try {
      channelRef.current?.postMessage('changed');
    } catch {
      // channel closed: other tabs re-check on focus
    }
  }, []);

  const refresh = useCallback(() => {
    if (inflightRef.current) return inflightRef.current;
    const version = versionRef.current;
    const pending = api
      .session()
      .then(
        (data) => {
          if (versionRef.current !== version) return;
          checkedAtRef.current = Date.now();
          const customer = customerFrom(data);
          setState((previous) => ({
            status: customer ? AUTH_STATUS.SIGNED_IN : AUTH_STATUS.SIGNED_OUT,
            customer,
            expired: !customer && previous.status === AUTH_STATUS.SIGNED_IN,
            error: null,
          }));
        },
        (error) => {
          if (versionRef.current !== version) return;
          setState((previous) => ({
            ...previous,
            status:
              previous.status === AUTH_STATUS.SIGNED_IN
                ? AUTH_STATUS.SIGNED_IN
                : AUTH_STATUS.UNAVAILABLE,
            error,
          }));
        },
      )
      .finally(() => {
        if (inflightRef.current === pending) inflightRef.current = null;
      });
    inflightRef.current = pending;
    return pending;
  }, [api]);

  const settle = useCallback((next) => {
    versionRef.current += 1;
    inflightRef.current = null;
    checkedAtRef.current = Date.now();
    setState(next);
  }, []);

  const changeSession = useCallback(async (operation) => {
    if (changingSession.current) {
      throw new HttpError({ message: 'An authentication request is pending', code: 'AUTH_BUSY' });
    }
    changingSession.current = true;
    try {
      return await operation();
    } finally {
      changingSession.current = false;
    }
  }, []);

  const completeSignIn = useCallback(
    (send) =>
      changeSession(async () => {
        const version = versionRef.current;
        const data = await send();
        const customer = customerFrom(data);
        if (!customer || (customer.role !== undefined && customer.role !== 'customer')) {
          // Not a customer session (e.g. an administrator response): never grant account access.
          throw new HttpError({
            message: 'Not a customer account',
            status: 403,
            code: 'FORBIDDEN',
          });
        }
        if (versionRef.current !== version) return null;
        settle({ status: AUTH_STATUS.SIGNED_IN, customer, expired: false, error: null });
        setSignInSerial((value) => value + 1);
        announce();
        return customer;
      }),
    [changeSession, settle, announce],
  );

  const signIn = useCallback(
    ({ email, password }) => completeSignIn(() => api.signIn({ email, password })),
    [api, completeSignIn],
  );

  const signInGoogle = useCallback(
    (authorize, signal) =>
      completeSignIn(() => authorize((idToken) => api.signInGoogle({ idToken }, { signal }))),
    [api, completeSignIn],
  );

  const signOut = useCallback(
    () =>
      changeSession(async () => {
        try {
          await api.signOut();
        } catch (error) {
          // The server did not confirm revocation: re-check rather than pretend.
          await refresh();
          throw error;
        }
        settle({ status: AUTH_STATUS.SIGNED_OUT, customer: null, expired: false, error: null });
        announce();
      }),
    [changeSession, api, settle, announce, refresh],
  );

  /** Called when an authenticated request answers 401: the session ended while in use. */
  const markExpired = useCallback(() => {
    settle({ status: AUTH_STATUS.SIGNED_OUT, customer: null, expired: true, error: null });
    announce();
  }, [settle, announce]);

  const updateCustomer = useCallback(
    (customer) => {
      if (!customer) return;
      settle({ status: AUTH_STATUS.SIGNED_IN, customer, expired: false, error: null });
      announce();
    },
    [settle, announce],
  );

  /** Runs an authenticated call; a 401 marks the session expired before rethrowing. */
  const withSession = useCallback(
    async (call) => {
      try {
        return await call();
      } catch (error) {
        if (error instanceof HttpError && error.code === HTTP_ERROR_CODES.UNAUTHENTICATED) {
          markExpired();
        }
        throw error;
      }
    },
    [markExpired],
  );

  useEffect(() => {
    if (!startedRef.current) {
      startedRef.current = true;
      refresh();
    }
  }, [refresh]);

  useEffect(() => {
    const channel = openChannel();
    channelRef.current = channel;
    if (channel) channel.onmessage = () => refresh();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (statusRef.current === AUTH_STATUS.UNKNOWN) return;
      if (Date.now() - checkedAtRef.current < RECHECK_AFTER_MS) return;
      refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      channel?.close();
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [refresh]);

  const value = useMemo(
    () => ({
      ...state,
      signInSerial,
      refresh,
      signIn,
      signInGoogle,
      signOut,
      markExpired,
      updateCustomer,
      withSession,
    }),
    [
      state,
      signInSerial,
      refresh,
      signIn,
      signInGoogle,
      signOut,
      markExpired,
      updateCustomer,
      withSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
