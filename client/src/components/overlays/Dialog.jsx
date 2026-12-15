import { useRef } from 'react';

import Button from '../ui/Button.jsx';

import { OverlayLayer } from './Modal.jsx';

/**
 * Confirmation dialog (role="alertdialog"). Backdrop clicks do not dismiss it; focus starts on
 * the least destructive action (Cancel). Escape cancels.
 */
export default function Dialog({
  open,
  onCancel,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  closeOnBackdrop = false,
  className = '',
  children,
}) {
  const cancelRef = useRef(null);
  return (
    <OverlayLayer
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      role="alertdialog"
      width="28rem"
      closeOnBackdrop={closeOnBackdrop}
      hideClose
      className={className}
      initialFocusRef={cancelRef}
      footer={
        <>
          <Button ref={cancelRef} variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'primary'}
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </OverlayLayer>
  );
}
