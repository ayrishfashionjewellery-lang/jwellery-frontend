import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { signInPath } from '../../services/account/returnPath.js';
import { AUTH_STATUS, useOptionalAuth } from '../../state/authStore.js';
import Dialog from '../overlays/Dialog.jsx';
import Button from '../ui/Button.jsx';

import styles from './checkoutProceed.module.css';

const CHECKOUT = { pathname: '/checkout' };

/**
 * Shopping-bag checkout control. Guests keep the bag; continuing requires the existing customer
 * session. Signed-in customers go straight to checkout. Purchasing stays disabled there.
 */
export default function CheckoutProceed({ ready, size, fullWidth = true, onNavigate }) {
  const auth = useOptionalAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [armed, setArmed] = useState(false);
  const [notice, setNotice] = useState('');
  const signedIn = auth?.status === AUTH_STATUS.SIGNED_IN;

  useEffect(() => {
    if (!armed || auth?.status === AUTH_STATUS.UNKNOWN) return;
    setArmed(false);
    setChecking(false);
    if (auth?.status === AUTH_STATUS.SIGNED_IN) {
      onNavigate?.();
      navigate('/checkout');
      return;
    }
    if (auth?.status === AUTH_STATUS.SIGNED_OUT) {
      setOpen(true);
      return;
    }
    setNotice('We could not check your sign-in. Your bag is unchanged.');
  }, [armed, auth?.status, navigate, onNavigate]);

  if (!ready) {
    return (
      <Button size={size} fullWidth={fullWidth} disabled>
        Proceed to Checkout
      </Button>
    );
  }

  if (signedIn) {
    return (
      <Button to="/checkout" size={size} fullWidth={fullWidth} onClick={onNavigate}>
        Proceed to Checkout
      </Button>
    );
  }

  const start = async () => {
    setNotice('');
    if (auth?.status === AUTH_STATUS.SIGNED_OUT) {
      setOpen(true);
      return;
    }
    setChecking(true);
    setArmed(true);
    try {
      await auth?.refresh();
    } catch {
      setChecking(false);
      setArmed(false);
      setNotice('We could not check your sign-in. Your bag is unchanged.');
    }
  };

  return (
    <>
      <Button size={size} fullWidth={fullWidth} loading={checking} onClick={start}>
        Proceed to Checkout
      </Button>
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      <Dialog
        open={open}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          onNavigate?.();
          navigate(signInPath(CHECKOUT));
        }}
        title="Sign in to continue"
        description="Please sign in to continue with your shopping bag. Your selected pieces will be saved."
        confirmLabel="Sign In"
        cancelLabel="Not Now"
        className={styles.dialog}
      />
    </>
  );
}
