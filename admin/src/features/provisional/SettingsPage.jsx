import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  ChevronRight,
  CreditCard,
  FileText,
  ListChecks,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';
import { Link, useBlocker, useLocation } from 'react-router';

import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminBrand, adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import styles from './SettingsPage.module.css';

const icons = { Bell, CreditCard, FileText, ReceiptText, ShieldCheck, ShoppingBag, Store, Truck };

const DEFAULT_SETTINGS = {
  general: {
    revision: 0,
    displayName: `${adminBrand.wordmark} — ${adminBrand.descriptor}`,
    timezone: null,
    market: 'IN',
    currency: 'INR',
    updatedAt: null,
  },
  readiness: {
    payments: 'pending',
    shipping: 'pending',
    taxes: 'pending',
    checkout: 'disabled',
    notifications: 'pending',
    security: 'available',
    policies: 'pending',
    cloudinaryUploads: 'unavailable',
  },
  commercialPurchasingEnabled: false,
  codEnabled: false,
  guestCheckoutPreference: true,
};

const PROPOSAL_SECTIONS = new Set([
  'payments',
  'shipping',
  'taxes',
  'checkout',
  'notifications',
  'policies',
]);

const DEFAULT_PROPOSALS = {
  payments: { provider: 'razorpay', codRequested: false },
  shipping: {
    zoneKey: 'metro-in',
    postalCodesText: '500001, 400001',
    ratePaise: '0',
    minDays: '3',
    maxDays: '5',
  },
  taxes: { registrationId: '', priceTreatment: 'inclusive', invoicePrefix: 'AYR' },
  checkout: { reservationMinutes: '15' },
  notifications: {
    provider: 'postmark',
    senderEmail: 'care@ayra.example.com',
    eventsText: 'order-confirmed',
  },
  policies: { key: 'shipping', revisionReference: 'v1' },
};

function readinessDisplay(value, fallbackLabel, fallbackTone) {
  if (!value) return { label: fallbackLabel, tone: fallbackTone };
  switch (value) {
    case 'configured':
      return { label: 'Configured', tone: 'confirmed' };
    case 'available':
      return { label: 'Admin access active', tone: 'confirmed' };
    case 'disabled':
      return { label: 'Disabled', tone: 'blocked' };
    case 'unavailable':
      return { label: 'Unavailable', tone: 'pending' };
    case 'pending':
      return { label: fallbackLabel, tone: fallbackTone };
    default:
      return { label: fallbackLabel, tone: fallbackTone };
  }
}

function buildDirectory(settings) {
  const general = settings?.general || DEFAULT_SETTINGS.general;
  const readiness = settings?.readiness || DEFAULT_SETTINGS.readiness;
  const marketDisplay =
    general.market === 'IN' ? adminBrand.approvedMarket : general.market || 'IN';
  const currencyDisplay = `${general.currency || adminBrand.approvedCurrency} (₹)`;
  const guestEnabled = settings?.guestCheckoutPreference ?? adminBrand.guestCheckoutEnabled;
  const purchasingLabel = settings?.commercialPurchasingEnabled ? 'Enabled' : 'Disabled';

  return [
    {
      id: 'general',
      title: 'General',
      icon: 'Store',
      description: 'Store identity, contact details and regional preferences.',
      status:
        Number.isSafeInteger(general.revision) && general.revision > 0
          ? `Configured · Rev ${general.revision}`
          : 'Defaults confirmed',
      tone: 'confirmed',
      notice:
        'Only store display name and timezone are editable in this release. Business identity and regional currency remain read-only.',
      groups: [
        {
          title: 'Store details',
          rows: [
            ['Store name', general.displayName || adminBrand.wordmark, 'Confirmed'],
            ['Business name'],
            ['Support email'],
            ['Support phone'],
            ['Business address'],
          ],
        },
        {
          title: 'Regional preferences',
          description: 'Market and currency changes require review before they can be made.',
          rows: [
            ['Primary market', marketDisplay, 'Confirmed'],
            ['Store currency', currencyDisplay, 'Confirmed'],
            ['Timezone', general.timezone || null],
          ],
        },
      ],
    },
    {
      id: 'payments',
      title: 'Payments',
      icon: 'CreditCard',
      description: 'Gateway, online payments and cash on delivery.',
      status: readiness.payments === 'configured' ? 'Configured' : 'Payments disabled',
      tone: readiness.payments === 'configured' ? 'confirmed' : 'blocked',
      notice: 'The storefront is open for browsing. Commercial payments remain disabled.',
      groups: [
        {
          title: 'Payment gateway',
          description:
            'Provider approval and a verified payment integration are required before activation.',
          rows: [
            ['Payment provider', 'Awaiting approval'],
            ['Gateway configuration', 'Unverified'],
          ],
        },
        {
          title: 'Payment availability',
          rows: [
            ['Online payments', purchasingLabel],
            ['Accepted payment methods', 'Unavailable'],
            ['Cash on delivery', settings?.codEnabled ? 'Enabled' : 'Disabled'],
          ],
        },
      ],
    },
    {
      id: 'shipping',
      title: 'Shipping & delivery',
      icon: 'Truck',
      description: 'Rates, delivery areas and fulfilment preferences.',
      ...readinessDisplay(readiness.shipping, 'Not configured', 'pending'),
      labelKey: 'status',
      groups: [
        {
          title: 'Shipping rates',
          description: 'Store shipping amounts will be shown in INR once approved.',
          rows: [['Standard shipping charge'], ['Free shipping threshold']],
        },
        {
          title: 'Delivery and fulfilment',
          description: 'Delivery coverage and estimates will appear once confirmed.',
          rows: [
            ['Delivery regions'],
            ['PIN code serviceability'],
            ['Estimated delivery duration'],
            ['Shipping provider or manual fulfilment'],
            ['Cash on delivery eligibility', 'Unavailable'],
          ],
        },
      ],
    },
    {
      id: 'taxes',
      title: 'Taxes & invoicing',
      icon: 'ReceiptText',
      description: 'Business registration, tax treatment and invoice preferences.',
      ...readinessDisplay(readiness.taxes, 'Awaiting confirmation', 'pending'),
      groups: [
        {
          title: 'Business registration',
          rows: [['GST registration status', 'Unconfirmed'], ['GSTIN'], ['Legal business details']],
        },
        {
          title: 'Tax and invoice preferences',
          rows: [
            ['Tax calculation preferences', 'Unconfirmed'],
            ['Tax-inclusive or tax-exclusive pricing', 'Unconfirmed'],
            ['Invoice preferences'],
          ],
        },
      ],
    },
    {
      id: 'checkout',
      title: 'Checkout',
      icon: 'ShoppingBag',
      description: 'Guest access and commercial purchasing readiness.',
      status: readiness.checkout === 'configured' ? 'Checkout active' : 'Purchasing disabled',
      tone: readiness.checkout === 'configured' ? 'confirmed' : 'blocked',
      notice: 'Guest checkout is permitted by store policy. Commercial ordering remains disabled.',
      groups: [
        {
          title: 'Checkout access',
          rows: [
            ['Guest checkout', guestEnabled ? 'Permitted' : 'Disabled', 'Confirmed'],
            ['Customer account', 'Optional under the guest policy'],
            ['Commercial purchasing', purchasingLabel],
          ],
        },
        {
          title: 'Order preferences',
          rows: [
            ['Order confirmation preferences'],
            ['Inventory reservation settings', 'Unavailable in Settings'],
          ],
        },
      ],
    },
    {
      id: 'notifications',
      title: 'Notifications',
      icon: 'Bell',
      description: 'Customer emails and administrator alerts.',
      ...readinessDisplay(readiness.notifications, 'Delivery unverified', 'pending'),
      notice: 'Email delivery for customer and order updates is awaiting verification.',
      groups: [
        {
          title: 'Email delivery',
          rows: [
            ['Transactional email provider', 'Unverified'],
            ['Email verification', 'Delivery unverified'],
            ['Password reset', 'Delivery unverified'],
          ],
        },
        {
          title: 'Order notifications',
          rows: [
            ['Order confirmation'],
            ['Shipping updates'],
            ['Delivery confirmation'],
            ['Cancellation and refund notifications'],
            ['Administrator order alerts'],
          ],
        },
      ],
    },
    {
      id: 'security',
      title: 'Security & access',
      icon: 'ShieldCheck',
      description: 'Administrator sign-in and staff access.',
      ...readinessDisplay(readiness.security, 'Admin access active', 'confirmed'),
      groups: [
        {
          title: 'Administrator access',
          rows: [
            ['Sign-in', 'Existing administrator sign-in'],
            ['Access control', 'Administrator role required'],
            [
              'Cloudinary media uploads',
              readiness.cloudinaryUploads === 'configured' ? 'Configured' : 'Unavailable',
            ],
          ],
        },
        {
          title: 'Staff and permissions',
          rows: [
            ['Staff management', 'Unavailable in Settings'],
            ['Permission editing', 'Unavailable in Settings'],
          ],
        },
      ],
    },
    {
      id: 'policies',
      title: 'Store policies',
      icon: 'FileText',
      description: 'Storefront policy previews and approval status.',
      ...readinessDisplay(readiness.policies, 'Review pending', 'pending'),
      groups: [
        {
          title: 'Delivery and returns',
          rows: [
            [
              'Shipping policy',
              'Approval unconfirmed',
              ['/shipping-info', 'Preview shipping information'],
            ],
            [
              'Returns & exchanges',
              'Approval unconfirmed',
              ['/returns', 'Preview returns and exchanges'],
            ],
            ['Cancellation policy', 'Unavailable'],
            ['Refund policy', 'Unavailable'],
          ],
        },
        {
          title: 'Legal pages',
          rows: [
            ['Privacy policy', 'Approval unconfirmed', ['/privacy', 'Preview privacy policy']],
            ['Terms & conditions', 'Approval unconfirmed', ['/terms', 'Preview terms']],
          ],
        },
      ],
    },
  ].map((entry) => ({
    ...entry,
    status: entry.status || entry.label || 'Not configured',
    tone: entry.tone || 'pending',
  }));
}

function buildChecklist(settings) {
  const r = settings?.readiness || DEFAULT_SETTINGS.readiness;
  return [
    [
      'Payment provider',
      'Approve a provider and verify the integration.',
      r.payments === 'configured' ? 'Configured' : 'Awaiting approval',
      'payments',
      r.payments === 'configured' ? 'confirmed' : 'pending',
    ],
    [
      'Shipping configuration',
      'Confirm charges, service areas and delivery estimates.',
      r.shipping === 'configured' ? 'Configured' : 'Not configured',
      'shipping',
      r.shipping === 'configured' ? 'confirmed' : 'pending',
    ],
    [
      'Tax treatment',
      'Confirm tax and invoice preferences.',
      r.taxes === 'configured' ? 'Configured' : 'Unconfirmed',
      'taxes',
      r.taxes === 'configured' ? 'confirmed' : 'pending',
    ],
    [
      'Transactional email',
      'Confirm the provider and verify email delivery.',
      r.notifications === 'configured' ? 'Configured' : 'Unverified',
      'notifications',
      r.notifications === 'configured' ? 'confirmed' : 'pending',
    ],
    [
      'Commercial policies',
      'Review policy terms before publishing.',
      r.policies === 'configured' ? 'Configured' : 'Review pending',
      'policies',
      r.policies === 'configured' ? 'confirmed' : 'pending',
    ],
    [
      'Purchasing readiness',
      'Requires commercial release approval.',
      r.checkout === 'configured' ? 'Enabled' : 'Disabled',
      'checkout',
      r.checkout === 'configured' ? 'confirmed' : 'blocked',
    ],
  ];
}

function buildProposalPayload(sectionId, form) {
  switch (sectionId) {
    case 'payments':
      return {
        provider: String(form.provider || '').trim(),
        currency: 'INR',
        codRequested: Boolean(form.codRequested),
      };
    case 'shipping':
      return {
        currency: 'INR',
        zones: [
          {
            key: String(form.zoneKey || '').trim(),
            postalCodes: String(form.postalCodesText || '')
              .split(',')
              .map((p) => p.trim())
              .filter(Boolean),
            ratePaise: Number(form.ratePaise || 0),
            deliveryDays: {
              minimum: Number(form.minDays || 0),
              maximum: Number(form.maxDays || 0),
            },
          },
        ],
      };
    case 'taxes':
      return {
        registrationId: String(form.registrationId || '').trim() || null,
        priceTreatment: form.priceTreatment || 'inclusive',
        invoicePrefix: String(form.invoicePrefix || '').trim() || null,
      };
    case 'notifications':
      return {
        provider: String(form.provider || '').trim(),
        senderEmail: String(form.senderEmail || '').trim(),
        events: String(form.eventsText || '')
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean),
      };
    case 'checkout':
      return {
        reservationMinutes: Number(form.reservationMinutes || 0),
      };
    case 'policies':
      return {
        key: form.key || 'shipping',
        revisionReference: String(form.revisionReference || '').trim(),
      };
    default:
      return {};
  }
}

function Status({ children, tone = 'pending' }) {
  return (
    <span className={`${styles.status} ${styles[tone]}`}>
      <span className={styles.dot} aria-hidden="true" />
      {children}
    </span>
  );
}

function StorefrontLink({ path, children }) {
  return (
    <a className={styles.action} href={path} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight size={15} aria-hidden="true" />
    </a>
  );
}

export default function SettingsPage() {
  const adapter = useCatalogueAdapter();
  const { search } = useLocation();
  const sectionId = new URLSearchParams(search).get('section');
  const previous = useRef(sectionId);
  const heading = useRef(null);

  const hasLiveSettings = typeof adapter?.getSettings === 'function';
  const loadSettings = useCallback(
    async (signal) => {
      if (!hasLiveSettings) return DEFAULT_SETTINGS;
      const res = await adapter.getSettings({ signal });
      if (!res || !res.general) {
        throw new Error('Store settings payload is incomplete.');
      }
      return res;
    },
    [adapter, hasLiveSettings],
  );
  const {
    data: loadedSettings,
    loading,
    error,
    reload,
    setData: setLoadedSettings,
  } = useAsyncResource(loadSettings);

  const settings = loadedSettings || (hasLiveSettings ? null : DEFAULT_SETTINGS);
  const directory = useMemo(() => buildDirectory(settings), [settings]);
  const readiness = useMemo(() => buildChecklist(settings), [settings]);
  const section = directory.find(({ id }) => sectionId === id);

  const [generalDraft, setGeneralDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [generalNotice, setGeneralNotice] = useState(null);
  const [conflictDetected, setConflictDetected] = useState(false);

  const [proposals, setProposals] = useState(DEFAULT_PROPOSALS);
  const [validating, setValidating] = useState(false);
  const [proposalNotice, setProposalNotice] = useState(null);

  const serverDisplayName = settings?.general?.displayName ?? '';
  const serverTimezone = settings?.general?.timezone ?? '';
  const currentRevision = settings?.general?.revision ?? 0;

  const activeDraft =
    generalDraft && generalDraft.revision === currentRevision ? generalDraft : null;
  const displayName = activeDraft ? activeDraft.displayName : serverDisplayName;
  const timezone = activeDraft ? activeDraft.timezone : serverTimezone;

  useEffect(() => {
    document.title = adminPageTitle(section ? section.title + ' settings' : 'Settings');
    if (previous.current !== sectionId) {
      heading.current?.scrollIntoView?.({ block: 'start' });
      heading.current?.focus();
      previous.current = sectionId;
    }
  }, [sectionId, section]);

  const canEditGeneral = hasLiveSettings && typeof adapter?.updateGeneralSettings === 'function';
  const isDirty =
    sectionId === 'general' &&
    canEditGeneral &&
    Boolean(settings?.general) &&
    (displayName !== serverDisplayName || timezone !== serverTimezone);

  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty &&
      currentLocation.pathname + currentLocation.search !==
        nextLocation.pathname + nextLocation.search,
  );

  async function handleSaveGeneral(event) {
    event.preventDefault();
    if (!canEditGeneral || saving) return;
    const trimmedName = displayName.trim();
    const trimmedTz = timezone.trim();
    if (!trimmedName || trimmedName.length > 180) {
      setGeneralNotice({
        tone: 'error',
        text: 'Store display name must be between 1 and 180 characters.',
      });
      return;
    }

    setSaving(true);
    setGeneralNotice(null);
    setConflictDetected(false);
    try {
      const result = await adapter.updateGeneralSettings({
        expectedRevision: currentRevision,
        displayName: trimmedName,
        timezone: trimmedTz || null,
      });
      if (result?.general) {
        setLoadedSettings((prev) => ({
          ...(prev || DEFAULT_SETTINGS),
          general: result.general,
        }));
        setGeneralDraft(null);
      }
      setGeneralNotice({
        tone: result?.isPreviewMutation ? 'warning' : 'success',
        text: result?.isPreviewMutation
          ? `Preview updated (revision ${result?.general?.revision ?? currentRevision + 1}).`
          : `General settings saved (revision ${result?.general?.revision ?? currentRevision + 1}).`,
      });
    } catch (err) {
      const isConflict = err?.status === 409 || err?.code === 'SETTINGS_CONFLICT';
      setConflictDetected(isConflict);
      setGeneralNotice({
        tone: 'error',
        text: isConflict
          ? 'Settings were updated by another administrator session. Reload the latest settings before saving.'
          : err?.message || 'Unable to save general settings.',
      });
    } finally {
      setSaving(false);
    }
  }

  function handleDiscardGeneral() {
    setGeneralDraft(null);
    setGeneralNotice(null);
    setConflictDetected(false);
  }

  function handleReloadLatest() {
    setGeneralDraft(null);
    setGeneralNotice(null);
    setConflictDetected(false);
    reload();
  }

  async function handleValidateProposal(event) {
    event.preventDefault();
    if (!section || typeof adapter?.validateSettingsProposal !== 'function' || validating) return;
    setValidating(true);
    setProposalNotice(null);
    try {
      const proposal = buildProposalPayload(section.id, proposals[section.id] || {});
      const res = await adapter.validateSettingsProposal({
        section: section.id,
        proposal,
      });
      setProposalNotice({
        tone: 'info',
        text:
          res?.validation?.persisted === false
            ? 'Validation only — nothing was saved or enabled (persisted: false).'
            : 'Proposal shape validated.',
      });
    } catch (err) {
      setProposalNotice({
        tone: 'error',
        text: err?.message || 'Proposal validation failed.',
      });
    } finally {
      setValidating(false);
    }
  }

  const updateProposalField = (secId, field, value) => {
    setProposalNotice(null);
    setProposals((prev) => ({
      ...prev,
      [secId]: { ...(prev[secId] || {}), [field]: value },
    }));
  };

  function clearSectionNotices() {
    setGeneralNotice(null);
    setConflictDetected(false);
    setProposalNotice(null);
  }

  if (hasLiveSettings && loading && !loadedSettings) {
    return (
      <div className={styles.settingsRoot}>
        <LoadingState label="Loading store settings…" />
      </div>
    );
  }

  if (hasLiveSettings && error && !loadedSettings) {
    return (
      <div className={styles.settingsRoot}>
        <ErrorState title="Could not load store settings" message={error} onRetry={reload} />
      </div>
    );
  }

  if (section) {
    const Icon = icons[section.icon];
    const isGeneral = section.id === 'general';
    const supportsProposal =
      PROPOSAL_SECTIONS.has(section.id) && typeof adapter?.validateSettingsProposal === 'function';
    const propForm = proposals[section.id] || {};

    return (
      <div className={styles.settingsRoot}>
        <Link to={{ search: '' }} className={styles.back} onClick={clearSectionNotices}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Settings
        </Link>
        <header className={`${styles['page-head']} ${styles['detail-head']}`}>
          <span className={styles['detail-icon']}>
            <Icon size={21} aria-hidden="true" />
          </span>
          <div>
            <h1 tabIndex={-1} ref={heading}>
              {section.title}
            </h1>
            <p>{section.description}</p>
          </div>
          <Status tone={section.tone}>{section.status}</Status>
        </header>
        <div className={styles['detail-note']}>
          <LockKeyhole size={16} aria-hidden="true" />
          <span>{section.notice || 'Editing is unavailable.'}</span>
        </div>

        {isGeneral && generalNotice && (
          <div className={styles['notice-wrap']}>
            <NoticeBanner tone={generalNotice.tone} onDismiss={() => setGeneralNotice(null)}>
              {generalNotice.text}
            </NoticeBanner>
          </div>
        )}

        {isGeneral && canEditGeneral ? (
          <form onSubmit={handleSaveGeneral}>
            <div className={styles.groups}>
              <section className={styles.group}>
                <header>
                  <h2>Store details</h2>
                </header>
                <dl>
                  <div className={styles.field}>
                    <dt>
                      <label htmlFor="general-display-name">Store display name</label>
                    </dt>
                    <dd>
                      <input
                        id="general-display-name"
                        className={styles['field-input']}
                        type="text"
                        maxLength={180}
                        value={displayName}
                        onChange={(event) => {
                          setGeneralDraft({
                            revision: currentRevision,
                            displayName: event.target.value,
                            timezone,
                          });
                          setGeneralNotice(null);
                        }}
                        required
                      />
                    </dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Revision</dt>
                    <dd>
                      Revision {currentRevision}
                      {settings?.general?.updatedAt && (
                        <span className={styles['field-note']}>
                          Updated {new Date(settings.general.updatedAt).toLocaleString()}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Business name</dt>
                    <dd className={styles.missing}>Not configured</dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Support email</dt>
                    <dd className={styles.missing}>Not configured</dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Support phone</dt>
                    <dd className={styles.missing}>Not configured</dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Business address</dt>
                    <dd className={styles.missing}>Not configured</dd>
                  </div>
                </dl>
              </section>

              <section className={styles.group}>
                <header>
                  <h2>Regional preferences</h2>
                  <p>Market and currency changes require review before they can be made.</p>
                </header>
                <dl>
                  <div className={styles.field}>
                    <dt>Primary market</dt>
                    <dd>
                      {settings?.general?.market === 'IN'
                        ? adminBrand.approvedMarket
                        : settings?.general?.market || adminBrand.approvedMarket}
                      <span className={styles['field-note']}>Confirmed</span>
                    </dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Store currency</dt>
                    <dd>
                      {settings?.general?.currency || adminBrand.approvedCurrency} (₹)
                      <span className={styles['field-note']}>Confirmed</span>
                    </dd>
                  </div>
                  <div className={styles.field}>
                    <dt>
                      <label htmlFor="general-timezone">Timezone</label>
                    </dt>
                    <dd>
                      <input
                        id="general-timezone"
                        className={styles['field-input']}
                        type="text"
                        maxLength={100}
                        placeholder="e.g. Asia/Kolkata"
                        value={timezone}
                        onChange={(event) => {
                          setGeneralDraft({
                            revision: currentRevision,
                            displayName,
                            timezone: event.target.value,
                          });
                          setGeneralNotice(null);
                        }}
                      />
                      <span className={styles['field-note']}>
                        Enter an IANA timezone name or leave blank to clear.
                      </span>
                    </dd>
                  </div>
                </dl>
              </section>
            </div>

            <div className={styles['edit-actions']}>
              <button
                type="submit"
                className={styles['btn-primary']}
                disabled={saving || !isDirty || conflictDetected}
              >
                {saving ? 'Saving…' : 'Save general settings'}
              </button>
              {isDirty && (
                <button
                  type="button"
                  className={styles['btn-secondary']}
                  disabled={saving}
                  onClick={handleDiscardGeneral}
                >
                  Discard changes
                </button>
              )}
              {conflictDetected && (
                <button
                  type="button"
                  className={styles['btn-secondary']}
                  disabled={loading}
                  onClick={handleReloadLatest}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Reload latest settings
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className={styles.groups}>
            {section.groups.map(({ title, description, rows }) => (
              <section className={styles.group} key={title}>
                <header>
                  <h2>{title}</h2>
                  {description && <p>{description}</p>}
                </header>
                <dl>
                  {rows.map(([label, value, extra]) => (
                    <div className={styles.field} key={label}>
                      <dt>{label}</dt>
                      <dd className={value ? undefined : styles.missing}>
                        {value || 'Not configured'}
                        {typeof extra === 'string' && (
                          <span className={styles['field-note']}>{extra}</span>
                        )}
                        {Array.isArray(extra) && (
                          <StorefrontLink path={extra[0]}>{extra[1]}</StorefrontLink>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}

            {supportsProposal && (
              <section className={`${styles.group} ${styles['group-wide']}`}>
                <header>
                  <h2>Proposal shape validation (dry run)</h2>
                  <p>
                    Check candidate payload syntax against backend rules. Validation only — nothing
                    is saved or activated.
                  </p>
                </header>
                {proposalNotice && (
                  <div style={{ padding: '12px 17px 0' }}>
                    <NoticeBanner
                      tone={proposalNotice.tone}
                      onDismiss={() => setProposalNotice(null)}
                    >
                      {proposalNotice.text}
                    </NoticeBanner>
                  </div>
                )}
                <form onSubmit={handleValidateProposal}>
                  <dl>
                    {section.id === 'payments' && (
                      <>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-pay-provider">Provider identifier</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-pay-provider"
                              className={styles['field-input']}
                              type="text"
                              value={propForm.provider || ''}
                              onChange={(e) =>
                                updateProposalField('payments', 'provider', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                        <div className={styles.field}>
                          <dt>Cash on delivery requested</dt>
                          <dd>
                            <label className={styles['field-checkbox']}>
                              <input
                                type="checkbox"
                                checked={Boolean(propForm.codRequested)}
                                onChange={(e) =>
                                  updateProposalField('payments', 'codRequested', e.target.checked)
                                }
                              />
                              Request COD eligibility check
                            </label>
                          </dd>
                        </div>
                      </>
                    )}
                    {section.id === 'shipping' && (
                      <>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-ship-zone">Zone identifier</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-ship-zone"
                              className={styles['field-input']}
                              type="text"
                              value={propForm.zoneKey || ''}
                              onChange={(e) =>
                                updateProposalField('shipping', 'zoneKey', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-ship-pins">Postal codes (comma-separated)</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-ship-pins"
                              className={styles['field-input']}
                              type="text"
                              value={propForm.postalCodesText || ''}
                              onChange={(e) =>
                                updateProposalField('shipping', 'postalCodesText', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-ship-rate">Rate (paise)</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-ship-rate"
                              className={styles['field-input']}
                              type="number"
                              min="0"
                              value={propForm.ratePaise || '0'}
                              onChange={(e) =>
                                updateProposalField('shipping', 'ratePaise', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                      </>
                    )}
                    {section.id === 'taxes' && (
                      <>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-tax-treat">Price treatment</label>
                          </dt>
                          <dd>
                            <select
                              id="prop-tax-treat"
                              className={styles['field-select']}
                              value={propForm.priceTreatment || 'inclusive'}
                              onChange={(e) =>
                                updateProposalField('taxes', 'priceTreatment', e.target.value)
                              }
                            >
                              <option value="inclusive">Tax inclusive</option>
                              <option value="exclusive">Tax exclusive</option>
                            </select>
                          </dd>
                        </div>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-tax-gstin">GSTIN (optional)</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-tax-gstin"
                              className={styles['field-input']}
                              type="text"
                              placeholder="27AAAAA0000A1Z5"
                              value={propForm.registrationId || ''}
                              onChange={(e) =>
                                updateProposalField('taxes', 'registrationId', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-tax-prefix">Invoice prefix</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-tax-prefix"
                              className={styles['field-input']}
                              type="text"
                              value={propForm.invoicePrefix || ''}
                              onChange={(e) =>
                                updateProposalField('taxes', 'invoicePrefix', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                      </>
                    )}
                    {section.id === 'checkout' && (
                      <div className={styles.field}>
                        <dt>
                          <label htmlFor="prop-chk-min">Reservation minutes (1–1440)</label>
                        </dt>
                        <dd>
                          <input
                            id="prop-chk-min"
                            className={styles['field-input']}
                            type="number"
                            min="1"
                            max="1440"
                            value={propForm.reservationMinutes || '15'}
                            onChange={(e) =>
                              updateProposalField('checkout', 'reservationMinutes', e.target.value)
                            }
                          />
                        </dd>
                      </div>
                    )}
                    {section.id === 'notifications' && (
                      <>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-notif-provider">Email provider</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-notif-provider"
                              className={styles['field-input']}
                              type="text"
                              value={propForm.provider || ''}
                              onChange={(e) =>
                                updateProposalField('notifications', 'provider', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-notif-sender">Sender email</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-notif-sender"
                              className={styles['field-input']}
                              type="email"
                              value={propForm.senderEmail || ''}
                              onChange={(e) =>
                                updateProposalField('notifications', 'senderEmail', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-notif-events">Event keys (comma-separated)</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-notif-events"
                              className={styles['field-input']}
                              type="text"
                              value={propForm.eventsText || ''}
                              onChange={(e) =>
                                updateProposalField('notifications', 'eventsText', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                      </>
                    )}
                    {section.id === 'policies' && (
                      <>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-pol-key">Policy key</label>
                          </dt>
                          <dd>
                            <select
                              id="prop-pol-key"
                              className={styles['field-select']}
                              value={propForm.key || 'shipping'}
                              onChange={(e) =>
                                updateProposalField('policies', 'key', e.target.value)
                              }
                            >
                              <option value="shipping">Shipping</option>
                              <option value="returns">Returns</option>
                              <option value="privacy">Privacy</option>
                              <option value="terms">Terms</option>
                              <option value="cancellation">Cancellation</option>
                              <option value="refunds">Refunds</option>
                            </select>
                          </dd>
                        </div>
                        <div className={styles.field}>
                          <dt>
                            <label htmlFor="prop-pol-ref">Revision reference</label>
                          </dt>
                          <dd>
                            <input
                              id="prop-pol-ref"
                              className={styles['field-input']}
                              type="text"
                              value={propForm.revisionReference || ''}
                              onChange={(e) =>
                                updateProposalField('policies', 'revisionReference', e.target.value)
                              }
                            />
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                  <div className={styles['group-actions']}>
                    <button type="submit" className={styles['btn-secondary']} disabled={validating}>
                      {validating ? 'Validating…' : 'Validate proposal (dry run)'}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </div>
        )}

        <ConfirmDialog
          open={blocker.state === 'blocked'}
          title="Discard unsaved settings changes?"
          message="You have unsaved changes in General settings. Leaving now will discard them."
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          tone="danger"
          onCancel={() => blocker.reset?.()}
          onConfirm={() => blocker.proceed?.()}
        />
      </div>
    );
  }

  const general = settings?.general || DEFAULT_SETTINGS.general;
  const marketLabel =
    general.market === 'IN'
      ? adminBrand.approvedMarket
      : general.market || adminBrand.approvedMarket;

  return (
    <div className={styles.settingsRoot}>
      <header className={styles['page-head']}>
        <h1 tabIndex={-1} ref={heading}>
          Settings
        </h1>
        <p>Store preferences, policies and launch readiness.</p>
      </header>
      <section className={styles.identity} aria-labelledby="settings-store-name">
        <span className={styles.wordmark} aria-hidden="true">
          {adminBrand.wordmark}
        </span>
        <div className={styles['store-summary']}>
          <h2 id="settings-store-name">
            {general.displayName || `${adminBrand.wordmark} — ${adminBrand.descriptor}`}
          </h2>
          <p>
            <span>{marketLabel}</span>
            <span className={styles.divider} aria-hidden="true" />
            <span>{general.currency || adminBrand.approvedCurrency} (₹)</span>
            {general.timezone && (
              <>
                <span className={styles.divider} aria-hidden="true" />
                <span>{general.timezone}</span>
              </>
            )}
          </p>
          <div className={styles['operating-mode']}>
            <LockKeyhole size={14} aria-hidden="true" />{' '}
            {settings?.commercialPurchasingEnabled
              ? 'Commercial purchasing enabled'
              : 'Commercial purchasing disabled'}
          </div>
        </div>
        <StorefrontLink path="/">View storefront</StorefrontLink>
      </section>
      <section className={styles.directory} aria-labelledby="settings-directory">
        <h2 id="settings-directory">Settings directory</h2>
        <div className={styles.cards}>
          {directory.map(({ id, title, icon, description, status, tone }) => {
            const Icon = icons[icon];
            return (
              <Link
                className={styles.category}
                key={id}
                to={{ search: '?section=' + id }}
                onClick={clearSectionNotices}
                aria-labelledby={'settings-title-' + id}
                aria-describedby={'settings-description-' + id + ' settings-status-' + id}
              >
                <span className={styles['category-icon']}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className={styles['category-info']}>
                  <strong id={'settings-title-' + id}>{title}</strong>
                  <span id={'settings-description-' + id} className={styles.description}>
                    {description}
                  </span>
                  <span id={'settings-status-' + id}>
                    <Status tone={tone}>{status}</Status>
                  </span>
                </span>
                <ChevronRight className={styles.arrow} size={15} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </section>
      <section className={styles.checklist} aria-labelledby="settings-launch">
        <header className={styles['check-header']}>
          <span className={styles['check-icon']}>
            <ListChecks size={19} aria-hidden="true" />
          </span>
          <div>
            <h2 id="settings-launch">Store launch checklist</h2>
            <p>Review the essentials before opening for orders.</p>
          </div>
        </header>
        <ul>
          {readiness.map(([name, description, status, id, tone]) => (
            <li key={id}>
              <Link
                className={styles['check-row']}
                to={{ search: '?section=' + id }}
                onClick={clearSectionNotices}
              >
                <span className={styles['check-name']}>
                  <strong>{name}</strong>
                  <small>{description}</small>
                </span>
                <Status tone={tone || (id === 'checkout' ? 'blocked' : 'pending')}>{status}</Status>
                <ChevronRight size={15} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
