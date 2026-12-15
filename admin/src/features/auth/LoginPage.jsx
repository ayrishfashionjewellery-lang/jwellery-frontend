import { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router';

import heroRingImage from '../../../../client/src/assets/images/hero-slide-01-desktop.webp';
import heroPortraitImage from '../../../../client/src/assets/images/hero-slide-02-desktop.webp';
import curatedFlatlayImage from '../../../../client/src/assets/intro/intro-07.webp';
import sculptedEarringsImage from '../../../../client/src/assets/occasions/occasion-celebrations.webp';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { adminBrand, adminPageTitle } from '../../config/brand.js';
import { useAuth } from '../../hooks/useAuth.js';
import { joinAdminPath, useAdminBasePath } from '../../routes/adminPaths.js';
import { countCodePoints } from '../../utils/formatters.js';

import styles from './LoginPage.module.css';

const REASON_MESSAGES = {
  unauthorized: {
    tone: 'info',
    text: 'Sign in with an administrator account to access Ayrish Jewels Admin.',
  },
  session_expired: {
    tone: 'warning',
    text: 'Your previous administrator session expired after 4 hours. Sign in again to resume.',
  },
  account_unavailable: {
    tone: 'error',
    text: 'This administrator account is currently unavailable or disabled.',
  },
  forbidden: {
    tone: 'error',
    text: 'Your current session does not hold administrator privileges on this origin.',
  },
  service_unavailable: {
    tone: 'error',
    text: 'Authentication service is unavailable right now. Retry when the backend is reachable.',
  },
};

function sanitizeReturnPath(candidate, basePath = '') {
  const homePath = joinAdminPath(basePath, '');
  const loginPath = joinAdminPath(basePath, '/login');
  if (typeof candidate !== 'string') return homePath;
  if (
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.startsWith('/\\') ||
    candidate === loginPath ||
    candidate.startsWith(`${loginPath}/`) ||
    candidate.startsWith(`${loginPath}?`)
  ) {
    return homePath;
  }
  if (basePath && candidate !== homePath && !candidate.startsWith(`${homePath}/`)) {
    return homePath;
  }
  return candidate;
}

export default function LoginPage() {
  const { status, errorReason, errorMessage, signIn, clearAuthError } = useAuth();

  const location = useLocation();
  const navigate = useNavigate();
  const basePath = useAdminBasePath();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    document.title = adminPageTitle('Administrator Sign In');
  }, []);

  const redirectTarget = sanitizeReturnPath(location.state?.from, basePath);
  if (status === 'authenticated') {
    return <Navigate to={redirectTarget} replace />;
  }

  const routeReason = errorReason || location.state?.reason || null;
  const activeBanner = formError
    ? { tone: 'error', text: formError }
    : errorMessage
      ? { tone: REASON_MESSAGES[routeReason]?.tone || 'error', text: errorMessage }
      : routeReason && routeReason !== 'unauthorized' && REASON_MESSAGES[routeReason]
        ? REASON_MESSAGES[routeReason]
        : null;

  const handleSignInSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    clearAuthError();

    const normalizedUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalizedUsername)) {
      setFormError(
        'Enter a valid username using 3–32 letters, numbers, dots, underscores or hyphens.',
      );
      return;
    }

    const cpLen = countCodePoints(password);
    if (cpLen < 1 || cpLen > 128) {
      setFormError('Password must be between 1 and 128 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn({ username: normalizedUsername, password });
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setFormError(
        err?.code === 'INVALID_CREDENTIALS'
          ? 'Username or password was not accepted.'
          : err?.message || 'Sign-in failed. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <a className="skip-link" href="#login-card">
        Skip to log in form
      </a>

      <div className={styles.shell}>
        <main id="login-card" className={styles.authPanel} tabIndex={-1}>
          <div className={styles.brandHeader}>
            <span className={styles.wordmark} data-brand-mark="">
              {adminBrand.wordmark}
            </span>
          </div>

          <div className={styles.mobileBanner} aria-hidden="true">
            <img
              src={heroRingImage}
              alt=""
              className={styles.mobileBannerImage}
              decoding="async"
            />
          </div>

          <div className={styles.authCenter}>
            <div className={styles.eyebrow}>Store Management</div>
            <h1 className={styles.heading}>Welcome back.</h1>
            <p className={styles.supportingText}>Log in to manage your store.</p>

            {activeBanner ? (
              <div className={styles.bannerSlot}>
                <NoticeBanner tone={activeBanner.tone}>{activeBanner.text}</NoticeBanner>
              </div>
            ) : null}

            <form onSubmit={handleSignInSubmit} className={styles.form} noValidate>
              <div className={styles.field}>
                <label htmlFor="admin-username" className={styles.label}>
                  Username
                </label>
                <input
                  id="admin-username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Enter your username"
                  className={styles.input}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  aria-invalid={activeBanner?.tone === 'error' ? true : undefined}
                  required
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="admin-password" className={styles.label}>
                  Password
                </label>
                <div className={styles.passwordWrap}>
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className={styles.input}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={activeBanner?.tone === 'error' ? true : undefined}
                    required
                  />
                  <button
                    type="button"
                    className={styles.togglePwBtn}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <EyeOff size={16} strokeWidth={1.65} aria-hidden="true" />
                    ) : (
                      <Eye size={16} strokeWidth={1.65} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className={styles.submitBtn}
                disabled={submitting}
                aria-busy={submitting || undefined}
              >
                <span>{submitting ? 'Logging in…' : 'Log in'}</span>
                {submitting ? (
                  <span className={styles.spinner} aria-hidden="true" />
                ) : (
                  <ArrowRight
                    size={16}
                    strokeWidth={1.75}
                    className={styles.submitArrow}
                    aria-hidden="true"
                  />
                )}
              </button>
            </form>
          </div>

          <div className={styles.authFooter}>
            <Lock size={13} strokeWidth={1.75} className={styles.lockIcon} aria-hidden="true" />
            <span>Authorized personnel only</span>
          </div>
        </main>

        <aside className={styles.bento} aria-label="Ayrish Jewels editorial showcase">
          <div className={`${styles.tile} ${styles.tileHero}`}>
            <img
              src={heroPortraitImage}
              alt="Editorial portrait featuring Ayrish Jewels solitaire ring, pendant necklace, and pear-drop earrings on warm ivory silk"
              className={styles.tileImage}
              decoding="async"
            />
          </div>

          <div className={`${styles.tile} ${styles.tileGold}`}>
            <span className={styles.tileKicker}>Ayrish Jewels Standards</span>
            <div>
              <p className={styles.tileGoldQuote}>Every detail matters.</p>
              <p className={styles.tileGoldSub}>Thoughtfully curated.</p>
            </div>
          </div>

          <div className={`${styles.tile} ${styles.tileCharcoal}`}>
            <span className={styles.tileKicker}>Operations</span>
            <div>
              <p className={styles.tileCharcoalQuote}>Your store. In harmony.</p>
              <p className={styles.tileCharcoalSub}>One workspace.</p>
            </div>
          </div>

          <div className={`${styles.tile} ${styles.tileRing}`}>
            <img
              src={heroRingImage}
              alt="Ayrish Jewels gold solitaire ring resting on natural travertine stone and ivory silk"
              className={styles.tileImage}
              decoding="async"
            />
          </div>

          <div className={`${styles.tile} ${styles.tileTall}`}>
            <img
              src={sculptedEarringsImage}
              alt="Macro view of Ayrish Jewels sculptural champagne-gold pave twist earrings on ivory silk"
              className={styles.tileImage}
              decoding="async"
            />
          </div>

          <div className={`${styles.tile} ${styles.tileStrip}`}>
            <img
              src={curatedFlatlayImage}
              alt="Curated arrangement of Ayrish Jewels gold necklaces, hoops, cuffs, and rings on ivory silk"
              className={styles.tileImage}
              decoding="async"
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
