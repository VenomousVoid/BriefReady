import { useEffect, useRef, type KeyboardEvent } from 'react';
import {
  PIPELINE_STAGE_LABELS,
  type AnalysisStatus,
  type PipelineStage,
} from '../../lib/logic/pipeline';
import { clampCodePoints } from '../../lib/logic/normalize';
import type { MaskResult } from '../../types';
import { splitMaskedPreviewSegments } from './maskedPreviewSegments';
import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  RefreshIcon,
  ReplyIcon,
  XIcon,
} from './Icons';

interface ReplyDialogProps {
  open: boolean;
  replyText: string;
  maxLength: number;
  replyMask: MaskResult;
  revealedReplyTokens: Set<string>;
  replyCustomValues?: string[];
  selectedReplyText: string;
  loading: boolean;
  replyStatus?: AnalysisStatus;
  progressStage: PipelineStage;
  error: string;
  rateLimited: boolean;
  returnFocusTo: { current: HTMLButtonElement | null };
  onChangeReplyText: (value: string) => void;
  onSelectReplyText: (value: string) => void;
  onHideSelectedReplyText: () => void;
  onHideAmbiguousValue?: (value: string) => void;
  onRemoveCustomReplyValue?: (value: string) => void;
  onToggleRevealReplyToken: (token: string) => void;
  onSubmit: (answersOnly?: boolean) => void;
  onCancelAnalysis?: () => void;
  onClose: () => void;
}

const ERROR_TITLES: Record<
  Exclude<AnalysisStatus, 'idle' | 'loading' | 'cancelled'>,
  string
> = {
  'rate-limited': 'Rate limit reached',
  'timed-out': 'Timed out',
  failed: 'Failed',
};

export function ReplyDialog({
  open,
  replyText,
  maxLength,
  replyMask,
  revealedReplyTokens,
  replyCustomValues = [],
  selectedReplyText,
  loading,
  replyStatus,
  progressStage,
  error,
  rateLimited,
  returnFocusTo,
  onChangeReplyText,
  onSelectReplyText,
  onHideSelectedReplyText,
  onHideAmbiguousValue,
  onRemoveCustomReplyValue,
  onToggleRevealReplyToken,
  onSubmit,
  onCancelAnalysis,
  onClose,
}: ReplyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wasOpenRef = useRef(false);

  const effectiveStatus: AnalysisStatus =
    replyStatus ??
    (loading ? 'loading' : rateLimited ? 'rate-limited' : error ? 'failed' : 'idle');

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
      if (!loading) {
        onClose();
      }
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

  const showOutcome = !loading && effectiveStatus !== 'idle';

  return (
    <dialog
      aria-labelledby="reply-dialog-heading"
      aria-modal="true"
      className="reply-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!loading) {
          onClose();
        }
      }}
      onClick={(event) => {
        if (!loading && event.target === event.currentTarget) {
          onClose();
        }
      }}
      onClose={() => {
        if (!loading) {
          onClose();
        }
      }}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
    >
      <div className="panel-header-row">
        <h2 id="reply-dialog-heading" className="panel-title">Add client reply</h2>
        <button
          aria-label="Close popup"
          className="btn btn-secondary"
          disabled={loading}
          onClick={onClose}
          type="button"
        >
          <XIcon />
          <span>Close</span>
        </button>
      </div>

      <label className="field-label" htmlFor="client-reply">
        Client reply message
      </label>
      <textarea
        id="client-reply"
        className="text-input"
        disabled={loading}
        onChange={(event) => onChangeReplyText(clampCodePoints(event.target.value, maxLength))}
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
          <button
            className="btn btn-secondary"
            disabled={loading}
            onClick={onHideSelectedReplyText}
            type="button"
          >
            <EyeOffIcon />
            <span>Hide selected text</span>
          </button>
        </div>
      )}

      <div className="reply-preview-section">
        <h3 className="subsection-title">Masked reply preview</h3>
        <pre className="preview-box" aria-live="polite">
          {replyMask.maskedText
            ? (replyMask.ambiguousSuggestions && replyMask.ambiguousSuggestions.length > 0
                ? splitMaskedPreviewSegments(
                    replyMask.maskedText,
                    replyMask.ambiguousSuggestions,
                  ).map((segment, index) => (
                    segment.isAmbiguousSuggestion ? (
                      <button
                        key={`${segment.text}-${index}`}
                        type="button"
                        className="ambiguous-suggestion"
                        disabled={loading}
                        title={`Click to hide "${segment.text}"`}
                        aria-label={`Hide possible name: ${segment.text}`}
                        onClick={() => onHideAmbiguousValue?.(segment.text)}
                      >
                        {segment.text}
                      </button>
                    ) : (
                      segment.text
                    )
                  ))
                : replyMask.maskedText)
            : 'The masked reply preview will appear here.'}
        </pre>
        {replyMask.ambiguousSuggestions && replyMask.ambiguousSuggestions.length > 0 && (
          <p className="quiet-text ambiguous-hint">
            Underlined words might be names — click one to hide it before submitting.
          </p>
        )}
      </div>

      {tokenEntries.length > 0 && (
        <ul className="hidden-list">
          {tokenEntries.map(([token, value]) => {
            const revealed = revealedReplyTokens.has(token);
            const isCustom =
              token.startsWith('[[CUSTOM_') &&
              replyCustomValues.includes(value) &&
              Boolean(onRemoveCustomReplyValue);
            const reason =
              replyMask.tokenReasons?.[token] ??
              replyMask.suggestions.find((suggestion) => suggestion.value === value)?.reason;
            return (
              <li className="hidden-item" key={token}>
                <button
                  aria-pressed={revealed}
                  className={`btn btn-secondary chip-btn${revealed ? ' is-revealed' : ''}`}
                  disabled={loading}
                  onClick={() => onToggleRevealReplyToken(token)}
                  title={reason}
                  type="button"
                >
                  {revealed ? <EyeIcon /> : <EyeOffIcon />}
                  <span className="chip-type">{token.slice(2, token.indexOf('_'))}</span>
                  <span>{revealed ? value : 'Hidden — click to unhide'}</span>
                </button>
                {reason && (
                  <span className="quiet-text chip-reason">{reason}</span>
                )}
                {isCustom && (
                  <button
                    className="btn btn-link"
                    disabled={loading}
                    onClick={() => onRemoveCustomReplyValue?.(value)}
                    type="button"
                  >
                    <XIcon />
                    <span>Remove hide</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {loading && (
        <div className="loading-box reply-loading-box" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>{PIPELINE_STAGE_LABELS[progressStage]}</span>
        </div>
      )}

      {showOutcome && (
        effectiveStatus === 'cancelled' ? (
          <div className="status-box-cancelled reply-status-box" role="status" aria-live="polite">
            <p className="error-title">Cancelled</p>
            <p>{error || 'Reply analysis was cancelled.'}</p>
            <div className="error-actions">
              <button className="btn btn-secondary" onClick={() => onSubmit(false)} type="button">
                <RefreshIcon />
                <span>Retry</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="error-box reply-status-box" role="alert">
            <p className="error-title">
              {ERROR_TITLES[effectiveStatus as Exclude<AnalysisStatus, 'idle' | 'loading' | 'cancelled'>]}
            </p>
            <p>{error}</p>
            <div className="error-actions">
              <button className="btn btn-secondary" onClick={() => onSubmit(false)} type="button">
                <RefreshIcon />
                <span>{error === 'The AI is busy right now. Please try again in a minute.' ? 'Try again' : 'Retry'}</span>
              </button>
              {effectiveStatus !== 'rate-limited' && (
                <button className="btn btn-link" onClick={() => onSubmit(true)} type="button">
                  <CheckIcon />
                  <span>Apply matching answers only</span>
                </button>
              )}
            </div>
          </div>
        )
      )}

      <div className="modal-actions">
        <button
          className="btn btn-primary"
          disabled={!replyText.trim() || loading}
          onClick={() => onSubmit(false)}
          type="button"
        >
          {loading ? <span aria-hidden="true" className="spinner" /> : <ReplyIcon />}
          <span>{loading ? 'Submitting…' : 'Submit'}</span>
        </button>
        <button
          className="btn btn-secondary"
          onClick={loading ? (onCancelAnalysis ?? onClose) : onClose}
          type="button"
        >
          <XIcon />
          <span>Cancel</span>
        </button>
      </div>
    </dialog>
  );
}
