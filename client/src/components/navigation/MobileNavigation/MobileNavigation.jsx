import { BrandLogo } from '@jewellery/shared/brand';
import { useId, useState } from 'react';
import { ArrowRight, Heart, Plus, ShoppingBag, User } from 'lucide-react';
import { Link } from 'react-router';

import { utilityNavigation } from '../../../config/navigation.js';
import { AUTH_STATUS, useOptionalAuth } from '../../../state/authStore.js';
import Drawer from '../../overlays/Drawer.jsx';
import Icon from '../../ui/Icon.jsx';

import styles from './MobileNavigation.module.css';

const UTILITY_ICONS = { account: User, wishlist: Heart, bag: ShoppingBag };

function Group({ item, index, onNavigate }) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  return (
    <li className={styles.item} style={{ '--i': index }}>
      <button
        type="button"
        className={styles.primary}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded((value) => !value)}
      >
        <span>{item.label}</span>
        <Icon icon={Plus} size={18} className={styles.toggleIcon} />
      </button>
      <div
        id={panelId}
        className={styles.sub}
        data-expanded={expanded}
        inert={expanded ? undefined : true}
      >
        <div className={styles.subInner}>
          {item.menu.groups.map((group) => (
            <div key={group.heading} className={styles.subGroup}>
              <p className={styles.subHeading}>{group.heading}</p>
              <ul className={styles.subLinks}>
                {group.links.map((link) => (
                  <li key={link.to}>
                    <Link to={link.to} className={styles.subLink} onClick={onNavigate}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </li>
  );
}

/**
 * Mobile and tablet navigation drawer (start side), built on the shared accessible Drawer:
 * focus trap and restoration, Escape, scroll lock, inert page. Categories with menus expand in
 * place (disclosure buttons); every link closes the drawer.
 */
export default function MobileNavigation({ open, onClose, items }) {
  const featured = items.find((item) => item.menu)?.menu.features.at(-1);
  const signedIn = useOptionalAuth()?.status === AUTH_STATUS.SIGNED_IN;
  return (
    <Drawer
      open={open}
      onClose={onClose}
      side="start"
      ariaLabel="Menu"
      title={<BrandLogo variant="drawer" />}
      width="min(26rem, 88vw)"
      className={styles.drawer}
      testId="mobile-navigation"
    >
      <nav aria-label="Main" className={styles.nav}>
        <ul className={styles.list}>
          {items.map((item, index) =>
            item.menu ? (
              <Group key={item.id} item={item} index={index} onNavigate={onClose} />
            ) : (
              <li key={item.id} className={styles.item} style={{ '--i': index }}>
                <Link to={item.to} className={styles.primary} onClick={onClose}>
                  <span>{item.label}</span>
                  <Icon icon={ArrowRight} size={18} className={styles.linkIcon} />
                </Link>
              </li>
            ),
          )}
        </ul>
      </nav>

      <ul className={styles.utilities} style={{ '--i': items.length }}>
        {utilityNavigation.map((utility) => (
          <li key={utility.id}>
            <Link
              to={utility.to}
              className={styles.utility}
              onClick={onClose}
              aria-label={
                utility.id === 'account' && signedIn ? `${utility.label}, signed in` : undefined
              }
            >
              <Icon icon={UTILITY_ICONS[utility.id]} size={18} />
              {utility.label}
            </Link>
          </li>
        ))}
      </ul>

      {featured && (
        <Link
          to={featured.to}
          className={styles.featured}
          onClick={onClose}
          style={{ '--i': items.length + 1 }}
        >
          <span className={styles.featuredMedia}>
            <img
              src={featured.image}
              alt=""
              width="800"
              height="1000"
              loading="lazy"
              decoding="async"
            />
          </span>
          <span className={styles.featuredText}>
            <span className={styles.featuredEyebrow}>{featured.eyebrow}</span>
            <span className={styles.featuredTitle}>{featured.title}</span>
          </span>
        </Link>
      )}
    </Drawer>
  );
}
