import { useRef, useState } from 'react';
import { Link } from 'react-router';

import FormMessage from '../../components/account/FormMessage.jsx';
import { GoogleLink } from '../../components/account/GoogleAuthentication.jsx';
import { ErrorSummary, FormFields } from '../../components/checkout';
import Button from '../../components/ui/Button.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { useFormFields } from '../../hooks/useFormFields.js';
import { authApi } from '../../services/account';
import {
  CONTACT_FIELDS,
  hasErrors,
  normalizeMobile,
  schemaFor,
  validators,
} from '../../services/checkout';
import { describeHttpError, fieldErrorsFrom, HTTP_ERROR_CODES } from '../../services/http';
import { firstName, useAuth } from '../../state/authStore.js';

import styles from './account.module.css';

function SectionHeader({ eyebrow, title, children }) {
  return (
    <header className={styles.sectionHeader}>
      {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
      <h1 className={styles.title}>{title}</h1>
      {children && <p className={styles.lede}>{children}</p>}
    </header>
  );
}

export function AccountOverview() {
  const { customer } = useAuth();
  const name = firstName(customer);
  return (
    <>
      <PageMeta title={'Your Account'} robots={ROBOTS_PRIVATE} />
      <SectionHeader eyebrow="Your account" title="Your Account.">
        {name ? `Welcome, ${name}. ` : ''}Signed in as {customer.email}.
      </SectionHeader>
      <ul className={styles.cards}>
        {[
          ['/account/profile', 'Profile', 'Your name and mobile number.'],
          ['/account/addresses', 'Addresses', 'Saved delivery addresses for checkout.'],
          ['/account/orders', 'Orders', 'Orders placed on your account.'],
          ['/wishlist', 'Wishlist', 'Pieces you have saved on this device.'],
        ].map(([to, label, text]) => (
          <li key={to}>
            <Link to={to} className={styles.card}>
              <span className={styles.cardTitle}>{label}</span>
              <span className={styles.cardText}>{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** E.164 `+91XXXXXXXXXX` from the API → the 10 digits the form shows; null → ''. */
function displayMobile(mobile) {
  return typeof mobile === 'string' ? mobile.replace(/^\+91/, '') : '';
}

const PROFILE_FIELDS = [
  CONTACT_FIELDS[0],
  {
    ...CONTACT_FIELDS[1],
    readOnly: true,
    helper: 'Changing your email address is not available yet.',
    rules: [],
  },
  {
    ...CONTACT_FIELDS[2],
    optional: true,
    helper: '10-digit Indian mobile number. Leave empty to remove it.',
    rules: [(value) => (String(value ?? '').trim() ? validators.mobile(value) : '')],
  },
];

/**
 * Profile (Phase 19A): `GET` comes from the restored session (`/auth/session` and `/me` return
 * the same customer), `PATCH /me` sends only changed editable fields (`fullName`, `mobile`;
 * `mobile: null` clears it). Email is read-only (no verified change flow yet); identifiers, role
 * and verification state are never part of the form. "Saved" appears only after the API
 * confirms and returns the updated customer.
 */
export function ProfileSection() {
  const auth = useAuth();
  const { customer } = auth;
  const initial = {
    fullName: customer.fullName ?? '',
    email: customer.email ?? '',
    mobile: displayMobile(customer.mobile),
  };
  const form = useFormFields({
    initialValues: initial,
    schema: schemaFor(PROFILE_FIELDS),
    idPrefix: 'profile',
  });
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState(null);
  const pendingRef = useRef(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (pendingRef.current) return;
    setResult(null);
    if (hasErrors(form.submit())) return;

    const changes = {};
    const fullName = form.values.fullName.trim();
    if (fullName !== customer.fullName) changes.fullName = fullName;
    const mobileDigits = form.values.mobile.trim() ? normalizeMobile(form.values.mobile) : '';
    if (mobileDigits !== displayMobile(customer.mobile)) changes.mobile = mobileDigits || null;
    if (!Object.keys(changes).length) {
      setResult({ tone: 'info', title: 'No changes to save' });
      return;
    }

    pendingRef.current = true;
    setPending(true);
    try {
      const data = await auth.withSession(() => authApi.updateProfile(changes));
      if (!data?.customer) throw new Error('No customer in response');
      form.reset({
        fullName: data.customer.fullName ?? '',
        email: data.customer.email ?? '',
        mobile: displayMobile(data.customer.mobile),
      });
      setResult({ tone: 'success', title: 'Profile saved' });
      auth.updateCustomer(data.customer);
    } catch (error) {
      if (error?.code === HTTP_ERROR_CODES.UNAUTHENTICATED) return;
      const fieldErrors = fieldErrorsFrom(error, ['fullName', 'mobile'], {
        fullName: 'Enter your full name (up to 100 characters).',
        mobile: 'Enter a 10-digit Indian mobile number, for example 98765 43210.',
      });
      if (Object.keys(fieldErrors).length) form.setServerErrors(fieldErrors);
      setResult({
        tone: 'error',
        title: 'Profile not saved',
        message: describeHttpError(error).message,
      });
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <>
      <PageMeta title={'Profile'} robots={ROBOTS_PRIVATE} />
      <SectionHeader title="Profile">Your name and mobile number.</SectionHeader>
      <form
        noValidate
        onSubmit={onSubmit}
        className={`${styles.form} ${styles.profileForm}`}
        aria-busy={pending || undefined}
      >
        <ErrorSummary errors={form.errors} fields={PROFILE_FIELDS} fieldId={form.fieldId} />
        <FormFields fields={PROFILE_FIELDS} form={form} columns={1} />
        <div className={styles.formActions}>
          <Button type="submit" loading={pending} loadingLabel="Saving your profile">
            Save Profile
          </Button>
        </div>
        <div aria-live="polite">
          {result && (
            <FormMessage
              tone={result.tone}
              title={result.title}
              testId={result.tone === 'success' ? 'profile-saved' : `profile-${result.tone}`}
            >
              {result.message && <p>{result.message}</p>}
            </FormMessage>
          )}
        </div>
      </form>
      <GoogleLink key={customer.id} />
    </>
  );
}
