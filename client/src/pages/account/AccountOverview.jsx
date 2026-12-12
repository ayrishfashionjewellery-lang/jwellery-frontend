import {
  ArrowRight,
  ArrowUpRight,
  Headphones,
  Heart,
  MapPin,
  ShoppingBag,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router';

import PageMeta from '../../components/seo/PageMeta.jsx';
import Icon from '../../components/ui/Icon.jsx';
import { brand } from '../../config/brand.js';
import { ROBOTS_PRIVATE } from '../../config/site.js';

import styles from './account.module.css';

const OVERVIEW_CARDS = [
  {
    to: '/account/profile',
    title: 'Personal Details',
    description: 'Manage your name and contact details.',
    icon: UserRound,
  },
  {
    to: '/account/addresses',
    title: 'Saved Addresses',
    description: 'Manage where your pieces are delivered.',
    icon: MapPin,
  },
  {
    to: '/account/orders',
    title: 'My Orders',
    description: 'View your orders and their details.',
    icon: ShoppingBag,
  },
  {
    to: '/wishlist',
    title: 'Your Wishlist',
    description: 'Revisit the pieces you’ve saved.',
    icon: Heart,
  },
];

export function AccountWelcome({ fullName }) {
  const name = fullName?.trim();
  const parts = name ? name.split(/\s+/) : [];
  const initials = (parts.length > 1 ? [parts[0], parts.at(-1)] : parts)
    .map((part) => Array.from(part.normalize())[0].toLocaleUpperCase())
    .join('');

  return (
    <header className={styles.welcome}>
      <div className={styles.welcomeTop}>
        <p className={styles.welcomeEyebrow}>Your personal space.</p>
        <span className={styles.welcomeWordmark} aria-hidden="true">
          {brand.wordmark}
        </span>
      </div>
      <div className={styles.welcomeBody}>
        <span className={styles.avatar} aria-hidden="true">
          {initials || <Icon icon={UserRound} size={26} />}
        </span>
        <div className={styles.welcomeCopy}>
          <p>Welcome back,</p>
          <h1 className={styles.customerName}>{name || 'Your account'}</h1>
          <p>A little space, exclusively yours.</p>
        </div>
        <Link to="/account/profile" className={styles.editProfile}>
          Edit Profile
          <Icon icon={ArrowUpRight} size={15} />
        </Link>
      </div>
    </header>
  );
}

export function AccountOverview() {
  return (
    <>
      <PageMeta title="Your Account" robots={ROBOTS_PRIVATE} />
      <ul className={styles.cards}>
        {OVERVIEW_CARDS.map(({ to, title, description, icon }) => (
          <li key={to}>
            <Link to={to} className={styles.card}>
              <span className={styles.cardIcon} aria-hidden="true">
                <Icon icon={icon} />
              </span>
              <div className={styles.cardCopy}>
                <h2 className={styles.cardTitle}>{title}</h2>
                <p className={styles.cardText}>{description}</p>
              </div>
              <Icon icon={ArrowRight} className={styles.cardArrow} size={18} />
            </Link>
          </li>
        ))}
      </ul>
      <Link to="/assistance" className={styles.assistance}>
        <Icon icon={Headphones} className={styles.assistanceIcon} size={21} />
        <div>
          <h2>Client Assistance</h2>
          <p>Here to help with your account or your pieces.</p>
        </div>
        <Icon icon={ArrowRight} className={styles.assistanceArrow} size={18} />
      </Link>
    </>
  );
}
