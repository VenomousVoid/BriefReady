import { useEffect, useRef, type KeyboardEvent } from 'react';
import { CheckIcon, LogOutIcon, TrashIcon, XIcon } from './Icons';

interface SignOutDialogProps {
  open: boolean;
  savedMapCount: number;
  signingOut: boolean;
  returnFocusTo: { current: HTMLButtonElement | null };
  onConfirm: (removeSavedValues: boolean) => void;
  onClose: () => void;
}

export function SignOutDialog({
  open,
  savedMapCount,
  signingOut,
  returnFocusTo,
  onConfirm,
  onClose,
}: SignOutDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLButtonElement>('[data-default-focus="true"]')?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }

    if (wasOpenRef.current && !open) {
      returnFocusTo.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open, returnFocusTo]);

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key !== 'Tab' || !dialogRef.current) return;

    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0 || element === document.activeElement);

    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <dialog
      aria-labelledby="signout-dialog-heading"
      aria-modal="true"
      className="reply-modal signout-modal"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onClose={onClose}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
    >
      <div className="panel-header-row">
        <h2 id="signout-dialog-heading" className="panel-title">Log out</h2>
        <button
          className="btn btn-secondary"
          disabled={signingOut}
          onClick={onClose}
          type="button"
        >
          <XIcon />
          <span>Close</span>
        </button>
      </div>

      <p className="signout-prompt-text">
        {savedMapCount > 0
          ? `Do you also want to remove saved hidden values (${savedMapCount} ${
              savedMapCount === 1 ? 'brief' : 'briefs'
            }) from this browser? If you remove them, reopening your saved briefs on this device will show placeholders instead of names and contact details.`
          : 'Do you also want to remove any saved hidden values from this browser before logging out?'}
      </p>

      <div className="modal-actions">
        <button
          className="btn btn-primary"
          data-default-focus="true"
          disabled={signingOut}
          onClick={() => onConfirm(false)}
          type="button"
        >
          {signingOut ? <LogOutIcon /> : <CheckIcon />}
          <span>{signingOut ? 'Logging out…' : 'Keep values & log out'}</span>
        </button>
        <button
          className="btn btn-secondary btn-danger"
          disabled={signingOut}
          onClick={() => onConfirm(true)}
          type="button"
        >
          <TrashIcon />
          <span>Remove values &amp; log out</span>
        </button>
        <button
          className="btn btn-link"
          disabled={signingOut}
          onClick={onClose}
          type="button"
        >
          <XIcon />
          <span>Cancel</span>
        </button>
      </div>
    </dialog>
  );
}
