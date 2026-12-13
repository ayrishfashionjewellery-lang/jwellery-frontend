import { useEffect, useRef } from 'react';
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
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { adminBrand, adminPageTitle } from '../../config/brand.js';
import styles from './SettingsPage.module.css';

const icons = { Bell, CreditCard, FileText, ReceiptText, ShieldCheck, ShoppingBag, Store, Truck };

const directory = [
  {
    id: 'general',
    title: 'General',
    icon: 'Store',
    description: 'Store identity, contact details and regional preferences.',
    status: 'Defaults confirmed',
    tone: 'confirmed',
    groups: [
      {
        title: 'Store details',
        rows: [
          ['Store name', adminBrand.wordmark, 'Confirmed'],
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
          ['Primary market', adminBrand.approvedMarket, 'Confirmed'],
          ['Store currency', `${adminBrand.approvedCurrency} (₹)`, 'Confirmed'],
          ['Timezone'],
        ],
      },
    ],
  },
  {
    id: 'payments',
    title: 'Payments',
    icon: 'CreditCard',
    description: 'Gateway, online payments and cash on delivery.',
    status: 'Payments disabled',
    tone: 'blocked',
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
          ['Online payments', 'Disabled'],
          ['Accepted payment methods', 'Unavailable'],
          ['Cash on delivery', 'Disabled'],
        ],
      },
    ],
  },
  {
    id: 'shipping',
    title: 'Shipping & delivery',
    icon: 'Truck',
    description: 'Rates, delivery areas and fulfilment preferences.',
    status: 'Not configured',
    tone: 'pending',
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
    status: 'Awaiting confirmation',
    tone: 'pending',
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
    status: 'Purchasing disabled',
    tone: 'blocked',
    notice: 'Guest checkout is permitted by store policy. Commercial ordering remains disabled.',
    groups: [
      {
        title: 'Checkout access',
        rows: [
          [
            'Guest checkout',
            adminBrand.guestCheckoutEnabled ? 'Permitted' : 'Disabled',
            'Confirmed',
          ],
          ['Customer account', 'Optional under the guest policy'],
          ['Commercial purchasing', 'Disabled'],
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
    status: 'Delivery unverified',
    tone: 'pending',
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
    status: 'Admin access active',
    tone: 'confirmed',
    groups: [
      {
        title: 'Administrator access',
        rows: [
          ['Sign-in', 'Existing administrator sign-in'],
          ['Access control', 'Administrator role required'],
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
    status: 'Review pending',
    tone: 'pending',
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
];

const readiness = [
  [
    'Payment provider',
    'Approve a provider and verify the integration.',
    'Awaiting approval',
    'payments',
  ],
  [
    'Shipping configuration',
    'Confirm charges, service areas and delivery estimates.',
    'Not configured',
    'shipping',
  ],
  ['Tax treatment', 'Confirm tax and invoice preferences.', 'Unconfirmed', 'taxes'],
  [
    'Transactional email',
    'Confirm the provider and verify email delivery.',
    'Unverified',
    'notifications',
  ],
  ['Commercial policies', 'Review policy terms before publishing.', 'Review pending', 'policies'],
  ['Purchasing readiness', 'Requires commercial release approval.', 'Disabled', 'checkout'],
];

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
  const { search } = useLocation();
  const sectionId = new URLSearchParams(search).get('section');
  const section = directory.find(({ id }) => sectionId === id);
  const previous = useRef(sectionId);
  const heading = useRef(null);

  useEffect(() => {
    document.title = adminPageTitle(section ? section.title + ' settings' : 'Settings');
    if (previous.current !== sectionId) {
      heading.current?.scrollIntoView?.({ block: 'start' });
      heading.current?.focus();
      previous.current = sectionId;
    }
  }, [sectionId, section]);

  if (section) {
    const Icon = icons[section.icon];
    return (
      <div className={styles.settingsRoot}>
        <Link to={{ search: '' }} className={styles.back}>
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
        </div>
      </div>
    );
  }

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
            {adminBrand.wordmark} — {adminBrand.descriptor}
          </h2>
          <p>
            <span>{adminBrand.approvedMarket}</span>
            <span className={styles.divider} aria-hidden="true" />
            <span>{adminBrand.approvedCurrency} (₹)</span>
          </p>
          <div className={styles['operating-mode']}>
            <LockKeyhole size={14} aria-hidden="true" /> Commercial purchasing disabled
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
          {readiness.map(([name, description, status, id]) => (
            <li key={id}>
              <Link className={styles['check-row']} to={{ search: '?section=' + id }}>
                <span className={styles['check-name']}>
                  <strong>{name}</strong>
                  <small>{description}</small>
                </span>
                <Status tone={id === 'checkout' ? 'blocked' : 'pending'}>{status}</Status>
                <ChevronRight size={15} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
