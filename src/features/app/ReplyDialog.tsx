import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { PipelineStage } from '../../lib/logic/pipeline';
import type { MaskResult } from '../../types';

const STAGE_LABELS: Record<PipelineStage, string> = {
  reading: 'Reading reply',
  'checking-quotes': 'Checking quotes',
  'building-questions': 'Updating checklist',
};

interface ReplyDialogProps {
  open: boolean;
  replyText: string;
  maxLength: number;
  replyMask: MaskResult;
  revealedReplyTokens: Set<string>;
  selectedReplyText: string;
  loading: boolean;
  progressStage: PipelineStage;
  error: string;
  rateLimited: boolean;
  returnFocusTo: { current: HTMLButtonElement | null };
  onChangeReplyText: (value: string) => void;
  onSelectReplyText: (value: string) => void;
  onHideSelectedReplyText: () => void;
  onToggleRevealReplyToken: (token: string) => void;
  onSubmit: (answersOnly?: boolean) => void;
  onClose: () => void;
}

export function ReplyDialog({
  open,
  replyText,
  maxLength,
  replyMask,
  revealedReplyTokens,
  selectedReplyText,
  loading,
  progressStage,
  error,
  rateLimited,
  returnFocusTo,
  onChangeReplyText,
  onSelectReplyText,
  onHideSelectedReplyText,
  onToggleRevealReplyToken,
  onSubmit,
  onClose,
}: ReplyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLTextAreaElement>('#client-reply')?.focus();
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

  const tokenEntries = Object.entries(replyMask.tokenMap).filter(([token]) =>
    replyMask.maskedText.includes(token),
  );

  return (
    <dialog
      aria-labelledby="reply-dialog-heading"
      aria-modal="true"
      className="reply-modal"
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
        <h2 id="reply-dialog-heading" className="panel-title">Add client reply</h2>
        <button aria-label="Close popup" className="btn btn-secondary" onClick={onClose} type="button">
          Close
        </button>
      </div>

      <label className="field-label" htmlFor="client-reply">
        Client reply message
      </label>
      <textarea
        id="client-reply"
        className="text-input"
        maxLength={maxLength}
        onChange={(event) => onChangeReplyText(event.target.value)}
        onSelect={(event) => {
          const { selectionStart, selectionEnd } = event.currentTarget;
          onSelectReplyText(replyText.slice(selectionStart, selectionEnd));
        }}
        placeholder="Paste the client's reply, e.g. 1b, 2a or free-text details."
        rows={6}
        value={replyText}
      />

      {selectedReplyText.trim() && (
        <div className="selection-bar">
          <span>Selected: “{selectedReplyText.trim()}”</span>
          <button className="btn btn-secondary" onClick={onHideSelectedReplyText} type="button">
            Hide selected text
          </button>
        </div>
      )}

      <div className="reply-preview-section">
        <h3 className="subsection-title">Masked reply preview</h3>
        <pre className="preview-box" aria-live="polite">
          {replyMask.maskedText || 'The masked reply preview will appear here.'}
        </pre>
      </div>

      {tokenEntries.length > 0 && (
        <ul className="hidden-list">
          {tokenEntries.map(([token, value]) => {
            const revealed = revealedReplyTokens.has(token);
            return (
              <li className="hidden-item" key={token}>
                <button
                  aria-pressed={revealed}
                  className={`btn btn-secondary chip-btn${revealed ? ' is-revealed' : ''}`}
                  onClick={() => onToggleRevealReplyToken(token)}
                  type="button"
                >
                  <span className="chip-type">{token.slice(2, token.indexOf('_'))}</span>
                  <span>{revealed ? value : 'Hidden — click to unhide'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {loading && (
        <div className="loading-box" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>{STAGE_LABELS[progressStage]}…</span>
        </div>
      )}

      {error && (
        <div className="error-box" role="alert">
          <p className="error-title">{rateLimited ? 'Rate limit reached' : 'Could not process reply'}</p>
          <p>{error}</p>
          <div className="error-actions">
            <button className="btn btn-secondary" disabled={loading} onClick={() => onSubmit(false)} type="button">
              Retry
            </button>
            {!rateLimited && (
              <button className="btn btn-link" disabled={loading} onClick={() => onSubmit(true)} type="button">
                Apply matching answers only
              </button>
            )}
          </div>
        </div>
      )}

      <div className="modal-actions">
        <button
          className="btn btn-primary"
          disabled={!replyText.trim() || loading}
          onClick={() => onSubmit(false)}
          type="button"
        >
          Submit
        </button>
        <button className="btn btn-secondary" onClick={onClose} type="button">
          Cancel
        </button>
      </div>
    </dialog>
  );
}
