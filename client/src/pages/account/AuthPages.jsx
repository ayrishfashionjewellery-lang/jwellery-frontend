import { BrandLogo } from '@jewellery/shared/brand';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';

import FormMessage from '../../components/account/FormMessage.jsx';
import { GoogleSignIn } from '../../components/account/GoogleAuthentication.jsx';
import { ErrorSummary } from '../../components/checkout';
import { FormField, PasswordInput, TextInput } from '../../components/forms';
import { Container } from '../../components/layout';
import Button from '../../components/ui/Button.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { useFormFields } from '../../hooks/useFormFields.js';
import { authApi, readLinkToken, safeReturnPath } from '../../services/account';
import {
  CONTACT_FIELDS,
  hasErrors,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validators,
} from '../../services/checkout';
import { describeHttpError, fieldErrorsFrom, HTTP_ERROR_CODES } from '../../services/http';
import { AUTH_STATUS, useAuth } from '../../state/authStore.js';

import styles from './account.module.css';

const PASSWORD_HELPER = `Use ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters. Spaces are allowed.`;

const matches = (other, label) => (value, values) =>
  value && value === values[other] ? '' : `${label} must match.`;

const EMAIL = {
  ...CONTACT_FIELDS[1],
  rules: [validators.required('email address'), validators.email],
};
const SIGN_IN_EMAIL = { ...EMAIL, autoComplete: 'username' };
const NEW_PASSWORD = {
  name: 'password',
  label: 'Password',
  password: true,
  autoComplete: 'new-password',
  helper: PASSWORD_HELPER,
  rules: [validators.newPassword],
};
const CONFIRM_PASSWORD = {
  name: 'confirmPassword',
  label: 'Confirm password',
  password: true,
  autoComplete: 'new-password',
  rules: [validators.required('password again'), matches('password', 'Passwords')],
};
const CURRENT_PASSWORD = {
  name: 'password',
  label: 'Password',
  password: true,
  autoComplete: 'current-password',
  rules: [validators.currentPassword],
};

const SERVER_FIELD_MESSAGES = {
  email: 'Enter an email address like name@example.com.',
  password: `Use ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters for your password.`,
  fullName: 'Enter your full name (up to 100 characters).',
};

function AuthShell({ name, title, intro, children, footer }) {
  return (
    <div className={styles.authPage} data-testid={`auth-${name}`}>
      <PageMeta title={title} robots={ROBOTS_PRIVATE} />
      <meta name="robots" content="noindex" />
      <meta name="referrer" content="no-referrer" />
      <Container size="narrow">
        <div className={styles.authCard}>
          <BrandLogo variant="auth" className={styles.authLogo} />
          <p className={styles.eyebrow}>Your account</p>
          <h1 className={styles.title}>{title}</h1>
          {intro && <p className={styles.lede}>{intro}</p>}
          {children}
          {footer && <div className={styles.authFooter}>{footer}</div>}
        </div>
      </Container>
    </div>
  );
}

/** Moves focus to a result message once it renders (announced through its live role). */
function useFocusOnChange(value) {
  const ref = useRef(null);
  useEffect(() => {
    if (value) ref.current?.focus();
  }, [value]);
  return ref;
}

/**
 * A validated form that calls the API once per submission. Duplicate submissions are blocked
 * while a request is pending; passwords are cleared after every attempt; API field errors are
 * mapped to fields; other failures show a neutral message (never raw server text).
 */
function AuthForm({ name, fields, submitLabel, loadingLabel, onSubmit, errorCopy = {}, notice }) {
  const schema = Object.fromEntries(fields.map((field) => [field.name, field.rules]));
  const form = useFormFields({
    initialValues: Object.fromEntries(fields.map((field) => [field.name, ''])),
    schema,
    idPrefix: name,
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const pendingRef = useRef(false);
  const failureRef = useFocusOnChange(failure);

  const clearPasswords = () => {
    const cleared = { ...form.values };
    fields.filter((field) => field.password).forEach((field) => (cleared[field.name] = ''));
    return cleared;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (pendingRef.current) return;
    setFailure(null);
    if (hasErrors(form.submit())) return;
    pendingRef.current = true;
    setPending(true);
    const values = form.values;
    try {
      await onSubmit(values);
    } catch (error) {
      const fieldErrors = fieldErrorsFrom(
        error,
        fields.map((field) => field.name),
        SERVER_FIELD_MESSAGES,
      );
      const passwordsCleared = clearPasswords();
      form.reset(passwordsCleared);
      if (Object.keys(fieldErrors).length) form.setServerErrors(fieldErrors);
      setFailure({ ...describeHttpError(error, errorCopy), at: Date.now() });
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className={styles.form} aria-busy={pending || undefined}>
      {notice}
      <ErrorSummary errors={form.errors} fields={fields} fieldId={form.fieldId} />
      {fields.map((field) => (
        <FormField
          key={field.name}
          id={form.fieldId(field.name)}
          label={field.label}
          helper={field.helper}
          error={form.errors[field.name]}
          required
        >
          {field.password ? (
            <PasswordInput
              name={field.name}
              autoComplete={field.autoComplete}
              value={form.values[field.name]}
              onChange={(event) => form.setValue(field.name, event.target.value)}
            />
          ) : (
            <TextInput
              name={field.name}
              type={field.type ?? 'text'}
              autoComplete={field.autoComplete}
              inputMode={field.inputMode}
              spellCheck={field.type === 'email' ? false : undefined}
              value={form.values[field.name]}
              onChange={(event) => form.setValue(field.name, event.target.value)}
            />
          )}
        </FormField>
      ))}
      <Button type="submit" size="lg" fullWidth loading={pending} loadingLabel={loadingLabel}>
        {submitLabel}
      </Button>
      {failure && (
        <FormMessage ref={failureRef} tone="error" testId={`${name}-error`}>
          <p>{failure.message}</p>
          {failure.reference && <p>Reference: {failure.reference}</p>}
          {errorCopy.extra?.[failure.code]}
        </FormMessage>
      )}
    </form>
  );
}

/* ---------------------------------------------------------------- Sign in */

export function SignInPage() {
  const auth = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const returnTo = safeReturnPath(params.get('returnTo'));
  const reason = params.get('reason');
  const expired = reason === 'expired' || (auth.expired && reason !== 'signed-out');

  if (auth.status === AUTH_STATUS.SIGNED_IN) return <Navigate to={returnTo} replace />;

  return (
    <AuthShell
      name="signIn"
      title="Sign In"
      intro="Sign in to see your account details and saved pieces."
      footer={
        <>
          <Link to="/account/forgot-password">Forgot your password?</Link>
          <span>
            New here?{' '}
            <Link
              to={
                returnTo === '/account'
                  ? '/account/register'
                  : `/account/register?returnTo=${encodeURIComponent(returnTo)}`
              }
            >
              Create an account
            </Link>
          </span>
        </>
      }
    >
      <GoogleSignIn />
      <AuthForm
        name="signIn"
        fields={[SIGN_IN_EMAIL, CURRENT_PASSWORD]}
        submitLabel="Sign In"
        loadingLabel="Signing in"
        notice={
          reason === 'signed-out' ? (
            <FormMessage tone="success" title="You have signed out" testId="signed-out">
              <p>Your session on this device has ended.</p>
            </FormMessage>
          ) : expired ? (
            <FormMessage title="Your session has ended" testId="session-expired">
              <p>For your security, please sign in again.</p>
            </FormMessage>
          ) : null
        }
        onSubmit={async ({ email, password }) => {
          await auth.signIn({ email, password });
          navigate(returnTo, { replace: true });
        }}
        errorCopy={{
          [HTTP_ERROR_CODES.INVALID_CREDENTIALS]:
            'The email or password is incorrect, or this email address has not been verified yet.',
          [HTTP_ERROR_CODES.FORBIDDEN]:
            'This sign-in cannot be used on the storefront. Sign out of other Ayrish Jewels services and try again.',
          extra: {
            [HTTP_ERROR_CODES.INVALID_CREDENTIALS]: (
              <p>
                New account? <Link to="/account/verify-email">Verify your email</Link> first.
              </p>
            ),
          },
        }}
      />
    </AuthShell>
  );
}

/* ---------------------------------------------------------- Verification */

/** Requests a new verification email. Neutral result: it never says whether an email exists. */
function ResendVerification({ initialEmail = '', compact = false }) {
  const [result, setResult] = useState(null);
  const resultRef = useFocusOnChange(result);
  const form = useFormFields({
    initialValues: { email: initialEmail },
    schema: { email: EMAIL.rules },
    idPrefix: 'resend',
  });
  const [pending, setPending] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (pending) return;
    setResult(null);
    if (hasErrors(form.submit())) return;
    setPending(true);
    try {
      await authApi.requestVerification({ email: form.values.email });
      setResult({ ok: true, at: Date.now() });
    } catch (error) {
      setResult({ ok: false, ...describeHttpError(error), at: Date.now() });
    } finally {
      setPending(false);
    }
  };

  return (
    <section aria-labelledby="resend-title" className={styles.form} data-testid="resend">
      <h2 id="resend-title" className={styles.emptyTitle}>
        {compact ? 'Need a new link?' : 'Request a new verification link'}
      </h2>
      <form noValidate onSubmit={submit} className={styles.form}>
        <FormField id={form.fieldId('email')} label="Email" error={form.errors.email} required>
          <TextInput
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            value={form.values.email}
            onChange={(event) => form.setValue('email', event.target.value)}
          />
        </FormField>
        <Button
          type="submit"
          variant="secondary"
          fullWidth
          loading={pending}
          loadingLabel="Requesting a new link"
        >
          Send a New Link
        </Button>
      </form>
      {result &&
        (result.ok ? (
          <FormMessage ref={resultRef} title="Request received" testId="resend-accepted">
            <p>
              If this email address belongs to an account that still needs verifying, a new link has
              been requested. New links can be requested about once a minute.
            </p>
          </FormMessage>
        ) : (
          <FormMessage ref={resultRef} tone="error" testId="resend-error">
            <p>{result.message}</p>
          </FormMessage>
        ))}
    </section>
  );
}

export function RegisterPage() {
  const auth = useAuth();
  const [params] = useSearchParams();
  const returnTo = safeReturnPath(params.get('returnTo'));
  const [registeredEmail, setRegisteredEmail] = useState(null);
  const doneRef = useFocusOnChange(registeredEmail);

  if (auth.status === AUTH_STATUS.SIGNED_IN) return <Navigate to={returnTo} replace />;

  if (registeredEmail) {
    return (
      <AuthShell name="register" title="Verify Your Email">
        <FormMessage ref={doneRef} title="Check your email" testId="verification-required">
          <p>
            We received your registration for <strong>{registeredEmail}</strong>. If this address
            can be used for a new account, a verification link is on its way to it.
          </p>
          <p>
            Open the link, confirm with your password, then sign in. You cannot sign in until your
            email address is verified.
          </p>
        </FormMessage>
        <ResendVerification initialEmail={registeredEmail} compact />
        <div className={styles.authFooter}>
          <Link to="/account/sign-in">Go to Sign In</Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      name="register"
      title="Create Account"
      intro="Create an account to manage your details. You will verify your email address before you sign in."
      footer={
        <span>
          Already have an account?{' '}
          <Link
            to={
              returnTo === '/account'
                ? '/account/sign-in'
                : `/account/sign-in?returnTo=${encodeURIComponent(returnTo)}`
            }
          >
            Sign in
          </Link>
        </span>
      }
    >
      <GoogleSignIn />
      <AuthForm
        name="register"
        fields={[CONTACT_FIELDS[0], EMAIL, NEW_PASSWORD, CONFIRM_PASSWORD]}
        submitLabel="Create Account"
        loadingLabel="Creating your account"
        onSubmit={async ({ fullName, email, password }) => {
          await authApi.register({ fullName, email, password });
          setRegisteredEmail(email.trim());
        }}
      />
    </AuthShell>
  );
}

/** Reads a link token once, keeps it in memory and removes it from the address bar at once. */
function useLinkToken() {
  const location = useLocation();
  const navigate = useNavigate();
  const [link] = useState(() => readLinkToken(location));
  useEffect(() => {
    if (link.cleanedPath) navigate(link.cleanedPath, { replace: true, preventScrollReset: true });
  }, [link, navigate]);
  return link;
}

export function VerifyEmailPage() {
  const link = useLinkToken();
  const [verified, setVerified] = useState(false);
  const doneRef = useFocusOnChange(verified);

  if (verified) {
    return (
      <AuthShell name="verifyEmail" title="Email Verified">
        <FormMessage ref={doneRef} tone="success" title="Your email is verified" testId="verified">
          <p>You can now sign in to your account.</p>
        </FormMessage>
        <Button to="/account/sign-in" size="lg" fullWidth>
          Sign In
        </Button>
      </AuthShell>
    );
  }

  if (!link.token) {
    return (
      <AuthShell
        name="verifyEmail"
        title="Verify Your Email"
        intro={
          link.present
            ? undefined
            : 'Open the verification link from your email to finish creating your account.'
        }
        footer={<Link to="/account/sign-in">Back to Sign In</Link>}
      >
        {link.present && (
          <FormMessage tone="error" testId="link-invalid">
            <p>This verification link is not valid. Request a new link below.</p>
          </FormMessage>
        )}
        <ResendVerification />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      name="verifyEmail"
      title="Verify Your Email"
      intro="Enter the password you chose for this account to confirm it is yours."
      footer={<Link to="/account/sign-in">Back to Sign In</Link>}
    >
      <AuthForm
        name="verifyEmail"
        fields={[CURRENT_PASSWORD]}
        submitLabel="Verify Email"
        loadingLabel="Verifying"
        onSubmit={async ({ password }) => {
          await authApi.confirmVerification({ token: link.token, password });
          setVerified(true);
        }}
        errorCopy={{
          [HTTP_ERROR_CODES.TOKEN_INVALID]:
            'We could not verify your email. The link may have expired or already been used, or the password may be incorrect.',
          extra: {
            [HTTP_ERROR_CODES.TOKEN_INVALID]: (
              <p>Check your password and try again, or request a new link below.</p>
            ),
          },
        }}
      />
      <ResendVerification compact />
    </AuthShell>
  );
}

/* -------------------------------------------------------------- Recovery */

export function ForgotPasswordPage() {
  const [requested, setRequested] = useState(false);
  const doneRef = useFocusOnChange(requested);

  return (
    <AuthShell
      name="requestPasswordReset"
      title="Forgot Password"
      intro={
        requested ? undefined : 'Enter your email address to request a link to reset your password.'
      }
      footer={<Link to="/account/sign-in">Back to Sign In</Link>}
    >
      {requested ? (
        <FormMessage ref={doneRef} title="Request received" testId="reset-requested">
          <p>
            If an account exists for this email address, a password reset link has been requested
            for it. The link works once and expires after a short time.
          </p>
        </FormMessage>
      ) : (
        <AuthForm
          name="requestPasswordReset"
          fields={[EMAIL]}
          submitLabel="Request Reset Link"
          loadingLabel="Requesting a reset link"
          onSubmit={async ({ email }) => {
            await authApi.requestPasswordReset({ email });
            setRequested(true);
          }}
        />
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const auth = useAuth();
  const link = useLinkToken();
  const [state, setState] = useState(link.token ? 'form' : 'missing');
  const doneRef = useFocusOnChange(state === 'done');

  if (state === 'done') {
    return (
      <AuthShell name="resetPassword" title="Password Changed">
        <FormMessage
          ref={doneRef}
          tone="success"
          title="Your password has been changed"
          testId="password-changed"
        >
          <p>
            Sign in with your new password. Any other signed-in sessions for this account have been
            signed out.
          </p>
        </FormMessage>
        <Button to="/account/sign-in" size="lg" fullWidth>
          Sign In
        </Button>
      </AuthShell>
    );
  }

  if (state !== 'form') {
    const used = state === 'invalid';
    return (
      <AuthShell
        name="resetPassword"
        title="Reset Password"
        footer={<Link to="/account/sign-in">Back to Sign In</Link>}
      >
        <FormMessage tone={used || link.present ? 'error' : 'info'} testId="reset-link-unusable">
          <p>
            {used || link.present
              ? 'This reset link is invalid, has expired or was already used.'
              : 'Open the password reset link from your email to choose a new password.'}
          </p>
        </FormMessage>
        <Button to="/account/forgot-password" variant="secondary" fullWidth>
          Request a New Link
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      name="resetPassword"
      title="Reset Password"
      intro="Choose a new password for your account."
      footer={<Link to="/account/sign-in">Back to Sign In</Link>}
    >
      <AuthForm
        name="resetPassword"
        fields={[
          { ...NEW_PASSWORD, label: 'New password' },
          { ...CONFIRM_PASSWORD, label: 'Confirm new password' },
        ]}
        submitLabel="Reset Password"
        loadingLabel="Changing your password"
        onSubmit={async ({ password }) => {
          try {
            await authApi.resetPassword({ token: link.token, password });
          } catch (error) {
            if (error?.code === HTTP_ERROR_CODES.TOKEN_INVALID) {
              setState('invalid');
              return;
            }
            throw error;
          }
          setState('done');
          // A reset ends every session for the account, including one on this device.
          auth.refresh();
        }}
      />
    </AuthShell>
  );
}
