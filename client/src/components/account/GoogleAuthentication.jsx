import { useEffect, useId, useRef, useState } from 'react';

import { authApi } from '../../services/account/authService.js';
import { googleEnabled } from '../../services/account/googleConfig.js';
import { useAuth } from '../../state/authStore.js';
import { FormField, PasswordInput } from '../forms';
import Button from '../ui/Button.jsx';
import FormMessage from './FormMessage.jsx';
import styles from './googleAuthentication.module.css';

const messages = {
  'auth/popup-closed-by-user': 'Google sign-in was cancelled. You can try again.',
  'auth/cancelled-popup-request': 'Google sign-in was cancelled. You can try again.',
  'auth/popup-blocked':
    'Your browser blocked the Google sign-in window. Allow popups or use your email.',
  'auth/network-request-failed': 'Could not reach Google. Check your connection and try again.',
  'auth/user-disabled': 'This Google or Ayrish Jewels account cannot sign in.',
  NETWORK_ERROR: 'Could not reach Ayrish Jewels. Check your connection and try again.',
  TIMEOUT: 'Ayrish Jewels took too long to respond. Please try again.',
  GOOGLE_LINK_REQUIRED:
    'Sign in with your Ayrish Jewels password first, then link Google from your profile.',
  GOOGLE_LINK_CONFLICT:
    'Choose the same Google email as your Ayrish Jewels account. An already linked Google account cannot be replaced here.',
  GOOGLE_TOKEN_INVALID: 'Your Google sign-in expired or could not be verified. Please try again.',
  GOOGLE_ACCOUNT_DISABLED: 'This Google or Ayrish Jewels account cannot sign in.',
  GOOGLE_UNAVAILABLE:
    'Google sign-in is temporarily unavailable. You can still sign in with email.',
  SERVICE_UNAVAILABLE:
    'Google sign-in is temporarily unavailable. You can still sign in with email.',
  INVALID_CREDENTIALS: 'Your current Ayrish Jewels password was not accepted.',
  RATE_LIMITED: 'Too many attempts. Wait a few minutes before trying again.',
  GOOGLE_BUSY: 'Another Google sign-in is in progress.',
  AUTH_BUSY: 'Another sign-in is in progress.',
};

function describe(error) {
  if (error?.status === 429) return messages.RATE_LIMITED;
  return (
    messages[error?.code] ??
    (error?.status === 503 || error?.code?.startsWith('auth/')
      ? messages.GOOGLE_UNAVAILABLE
      : 'Ayrish Jewels could not complete Google sign-in. Please try again.')
  );
}

function GoogleMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className={styles.logo}
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function useGoogleAttempt() {
  const attempt = useRef(null);
  const [state, setState] = useState({});
  useEffect(() => () => attempt.current?.abort(), []);
  const run = async (handle) => {
    if (attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setState({ busy: true });
    try {
      await handle(async (exchange) => {
        const { withGoogleToken } = await import('../../services/account/googleFirebase.js');
        return withGoogleToken(exchange, controller.signal);
      }, controller.signal);
      if (!controller.signal.aborted) setState({ success: true });
    } catch (error) {
      if (!controller.signal.aborted) {
        setState({ message: describe(error) });
      }
    } finally {
      attempt.current = null;
    }
  };
  return { ...state, run };
}

export function GoogleSignIn() {
  const auth = useAuth();
  const state = useGoogleAttempt();
  if (!googleEnabled()) return null;
  return (
    <div className={styles.provider}>
      <Button
        type="button"
        fullWidth
        size="lg"
        variant="secondary"
        className={styles.button}
        disabled={state.busy}
        loading={state.busy}
        loadingLabel="Connecting to Google"
        onClick={() => state.run(auth.signInGoogle)}
      >
        <GoogleMark />
        Continue with Google
      </Button>
      {state.message && (
        <FormMessage tone="error" testId="google-auth-error">
          <p>{state.message}</p>
        </FormMessage>
      )}
      <p className={styles.divider}>or</p>
    </div>
  );
}

export function GoogleLink() {
  const auth = useAuth();
  const state = useGoogleAttempt();
  const id = useId();
  if (!googleEnabled()) return null;

  return (
    <section aria-labelledby={id} className={styles.linkSection}>
      <h2 id={id} className={styles.linkTitle}>
        Link Google
      </h2>
      <p className={styles.linkIntro}>
        Confirm your Ayrish Jewels password and choose the Google account with the same email address.
      </p>
      <form
        className={styles.provider}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const password = new FormData(form).get('password');
          if (typeof password !== 'string' || !password) return;
          form.reset();
          void state.run((authorize, signal) =>
            authorize((idToken) =>
              auth.withSession(() => authApi.linkGoogle({ idToken, password }, { signal })),
            ),
          );
        }}
      >
        <FormField id={id + '-password'} label="Current Ayrish Jewels password" required>
          <PasswordInput
            autoComplete="current-password"
            name="password"
            required
            disabled={state.busy}
          />
        </FormField>
        <Button
          type="submit"
          variant="secondary"
          disabled={state.busy}
          loading={state.busy}
          loadingLabel="Connecting to Google"
        >
          Link Google
        </Button>
      </form>
      {state.message && (
        <FormMessage tone="error" testId="google-link-error">
          <p>{state.message}</p>
        </FormMessage>
      )}
      {state.success && (
        <FormMessage tone="success" testId="google-link-success">
          <p>Google has been linked to your Ayrish Jewels account.</p>
        </FormMessage>
      )}
    </section>
  );
}
