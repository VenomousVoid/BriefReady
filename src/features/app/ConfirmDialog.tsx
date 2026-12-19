import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { XIcon } from './Icons';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  busyLabel?: string;
  returnFocusTo?: { current: HTMLElement | null };
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  busyLabel,
  returnFocusTo,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const headingId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      cancelButtonRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }

    if (wasOpenRef.current && !open) {
      returnFocusTo?.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open, returnFocusTo]);

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!busy) onCancel();
      return;
    }

    if (event.key !== 'Tab' || !dialogRef.current) return;

    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
      aria-describedby={descriptionId}
      aria-labelledby={headingId}
      aria-modal="true"
      className="reply-modal confirm-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) {
          onCancel();
        }
      }}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
    >
      <div className="panel-header-row">
        <h2 className="panel-title" id={headingId}>{title}</h2>
        <button
          aria-label="Close popup"
          className="btn btn-secondary"
          disabled={busy}
          onClick={onCancel}
          type="button"
        >
          <XIcon />
          <span>Close</span>
        </button>
      </div>

      <p className="signout-prompt-text" id={descriptionId}>
        {description}
      </p>

      <div className="modal-actions">
        <button
          className={destructive ? 'btn btn-danger-solid' : 'btn btn-primary'}
          disabled={busy}
          onClick={onConfirm}
          type="button"
        >
          <span>{busy ? (busyLabel ?? 'Working…') : confirmLabel}</span>
        </button>
        <button
          className="btn btn-secondary"
          disabled={busy}
          onClick={onCancel}
          ref={cancelButtonRef}
          type="button"
        >
          <span>{cancelLabel}</span>
        </button>
      </div>
    </dialog>
  );
}
