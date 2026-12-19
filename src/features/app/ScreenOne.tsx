import { useEffect, useRef } from 'react';
import {
  PIPELINE_STAGE_LABELS,
  type AnalysisStatus,
  type PipelineStage,
} from '../../lib/logic/pipeline';
import { detectInputLanguage } from '../../lib/logic/languageDetect';
import { clampCodePoints, countCodePoints } from '../../lib/logic/normalize';
import type { MaskResult } from '../../types';
import { splitMaskedPreviewSegments } from './maskedPreviewSegments';
import {
  ArrowRightIcon,
  ChecklistIcon,
  EyeIcon,
  EyeOffIcon,
  RefreshIcon,
  XIcon,
} from './Icons';

interface ScreenOneProps {
  rawText: string;
  maxLength: number;
  maskAmounts: boolean;
  requestMask: MaskResult;
  revealedTokens: Set<string>;
  customValues: string[];
  selectedText: string;
  loading: boolean;
  requestStatus?: AnalysisStatus;
  progressStage: PipelineStage;
  error: string;
  rateLimited: boolean;
  manualNotes: string;
  authConfigured?: boolean;
  isSignedIn?: boolean;
  onChangeRawText: (value: string) => void;
  onSelectText: (value: string) => void;
  onToggleMaskAmounts: (checked: boolean) => void;
  onHideSelectedText: () => void;
  onHideAmbiguousValue?: (value: string) => void;
  onToggleRevealToken: (token: string) => void;
  onRemoveCustomValue: (value: string) => void;
  onAnalyze: () => void;
  onCancel: () => void;
  onChangeManualNotes: (value: string) => void;
  onContinueManually: () => void;
}

const ERROR_TITLES: Record<
  Exclude<AnalysisStatus, 'idle' | 'loading' | 'cancelled'>,
  string
> = {
  'rate-limited': 'Rate limit reached',
  'timed-out': 'Timed out',
  failed: 'Failed',
};

export const ENGLISH_SAMPLE_MESSAGE =
  'Hi, I am Priya Sharma from Roast & Bean Cafe. We need a website for our cafe soon with a menu, photo gallery, table booking form, and Google Maps location. Warm minimal style is preferred. Budget is around $1,200 and up to 2 rounds of revisions. Call me at 555-014-8820 or email priya@roastbean.example.';

export const HINGLISH_SAMPLE_MESSAGE =
  'Namaste, mera naam Rohit Verma hai. Hamari bakery ke liye ek website banana hai jaldi. Menu, photo gallery aur contact form chahiye, colours dark aur premium type rakhna. Budget flexible hai aur 3 revisions tak theek hai. 9876543210 pe WhatsApp ya call karna.';

export function ScreenOne({
  rawText,
  maxLength,
  maskAmounts,
  requestMask,
  revealedTokens,
  customValues,
  selectedText,
  loading,
  requestStatus,
  progressStage,
  error,
  rateLimited,
  manualNotes,
  authConfigured = false,
  isSignedIn = false,
  onChangeRawText,
  onSelectText,
  onToggleMaskAmounts,
  onHideSelectedText,
  onHideAmbiguousValue,
  onToggleRevealToken,
  onRemoveCustomValue,
  onAnalyze,
  onCancel,
  onChangeManualNotes,
  onContinueManually,
}: ScreenOneProps) {
  const tokenEntries = Object.entries(requestMask.tokenMap);
  const cancelOverlayBtnRef = useRef<HTMLButtonElement>(null);
  const wasLoadingRef = useRef(false);

  const effectiveStatus: AnalysisStatus =
    requestStatus ??
    (loading ? 'loading' : rateLimited ? 'rate-limited' : error ? 'failed' : 'idle');

  const hasAnalyzableText = /[\p{L}\p{N}]/u.test(rawText);
  const showEmptyInputMessage = rawText.length > 0 && !hasAnalyzableText && effectiveStatus === 'idle';

  useEffect(() => {
    if (loading && !wasLoadingRef.current) {
      cancelOverlayBtnRef.current?.focus();
    }
    wasLoadingRef.current = loading;
  }, [loading]);

  const showOutcome = !loading && effectiveStatus !== 'idle';
  const showManualFallback =
    effectiveStatus === 'failed' || effectiveStatus === 'timed-out';
  const detectedLanguage = detectInputLanguage(rawText);

  return (
    <div className="screen-one">
      <div
        aria-hidden={loading ? true : undefined}
        className={`screen-one-body${loading ? ' is-screen-blurred' : ''}`}
      >
        <div className="page-intro">
          <h1 className="page-title">Make it make sense.</h1>
          <p className="page-subtitle">
            Paste your client&apos;s message below, review what gets hidden, and click Analyze to turn it into a clear brief and checklist.
          </p>
          {authConfigured && !isSignedIn && (
            <p className="guest-save-line">Log in to save your work.</p>
          )}
        </div>

        <div className="two-col-grid screen-one-grid">
          <section className="panel screen-one-panel" aria-labelledby="input-heading">
            <h2 id="input-heading" className="panel-title">Client message</h2>
            <div className="field-label-row">
              <label className="field-label" htmlFor="client-request">
                Paste or write the client request
              </label>
              <div className="sample-buttons-row">
                <button
                  className="btn btn-secondary btn-compact"
                  disabled={loading}
                  onClick={() => onChangeRawText(ENGLISH_SAMPLE_MESSAGE)}
                  type="button"
                >
                  Try a sample message
                </button>
                <button
                  className="btn btn-secondary btn-compact"
                  disabled={loading}
                  onClick={() => onChangeRawText(HINGLISH_SAMPLE_MESSAGE)}
                  type="button"
                >
                  Try a Hinglish sample
                </button>
              </div>
            </div>
            <textarea
              id="client-request"
              className="text-input screen-one-textarea"
              disabled={loading}
              onChange={(event) => onChangeRawText(clampCodePoints(event.target.value, maxLength))}
              onSelect={(event) => {
                const { selectionStart, selectionEnd } = event.currentTarget;
                onSelectText(rawText.slice(selectionStart, selectionEnd));
              }}
              placeholder='Paste an email, chat message, or project request — e.g. "bhai mera naam Rohit hai, cafe ka website banana hai jaldi."'
              rows={10}
              value={rawText}
            />
            {showEmptyInputMessage && (
              <p className="quiet-text" role="status">Paste a request before analyzing it.</p>
            )}
            <div className="input-meta">
              <div className="input-meta-left">
                <span className="tabular-nums">
                  {countCodePoints(rawText).toLocaleString()} / {maxLength.toLocaleString()} characters
                </span>
                <span
                  aria-label="Detected message language"
                  className={`question-tier-tag ${detectedLanguage === 'hinglish' ? 'is-tier-assume' : 'is-tier-should'}`}
                >
                  {detectedLanguage === 'hinglish' ? 'Hinglish detected' : 'English'}
                </span>
              </div>
              <label className="checkbox-label" htmlFor="mask-amounts-toggle">
                <input
                  id="mask-amounts-toggle"
                  type="checkbox"
                  checked={maskAmounts}
                  disabled={loading}
                  onChange={(event) => onToggleMaskAmounts(event.target.checked)}
                />
                Also mask amounts
              </label>
            </div>

            {selectedText.trim() && (
              <div className="selection-bar">
                <span>Selected: “{selectedText.trim()}”</span>
                <button
                  className="btn btn-secondary"
                  disabled={loading}
                  onClick={onHideSelectedText}
                  type="button"
                >
                  <EyeOffIcon />
                  <span>Hide selected text</span>
                </button>
              </div>
            )}
          </section>

          <section className="panel screen-one-panel" aria-labelledby="preview-heading">
            <h2 id="preview-heading" className="panel-title">Masked preview</h2>
            <p className="panel-hint">
              Only this masked text is sent for analysis. Select text on the left to hide it, or click a hidden value below to unhide it locally.
            </p>
            <pre className="preview-box screen-one-preview" aria-live="polite">
              {requestMask.maskedText
                ? (requestMask.ambiguousSuggestions && requestMask.ambiguousSuggestions.length > 0
                    ? splitMaskedPreviewSegments(
                        requestMask.maskedText,
                        requestMask.ambiguousSuggestions,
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
                    : requestMask.maskedText)
                : 'The masked preview will appear here as you type.'}
            </pre>
            {requestMask.ambiguousSuggestions && requestMask.ambiguousSuggestions.length > 0 && (
              <p className="quiet-text ambiguous-hint">
                Underlined words might be names — click one to hide it before analyzing.
              </p>
            )}

            <div className="hidden-values-section">
              <h3 className="subsection-title">Hidden values ({tokenEntries.length})</h3>
              {tokenEntries.length > 0 ? (
                <ul className="hidden-list">
                  {tokenEntries.map(([token, value]) => {
                    const revealed = revealedTokens.has(token);
                    const isCustom = token.startsWith('[[CUSTOM_') && customValues.includes(value);
                    const reason =
                      requestMask.tokenReasons?.[token] ??
                      requestMask.suggestions.find((suggestion) => suggestion.value === value)?.reason;
                    return (
                      <li className="hidden-item" key={token}>
                        <button
                          aria-pressed={revealed}
                          className={`btn btn-secondary chip-btn${revealed ? ' is-revealed' : ''}`}
                          disabled={loading}
                          onClick={() => onToggleRevealToken(token)}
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
                            onClick={() => onRemoveCustomValue(value)}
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
              ) : (
                <p className="quiet-text">No sensitive values detected yet.</p>
              )}
            </div>
          </section>
        </div>

        {showOutcome && (
          <div className="screen-one-status-area">
            {effectiveStatus === 'cancelled' ? (
              <div className="status-box-cancelled" role="status" aria-live="polite">
                <p className="error-title">Cancelled</p>
                <p>{error || 'Analysis was cancelled. Your message is still here.'}</p>
                <div className="error-actions">
                  <button className="btn btn-secondary" onClick={onAnalyze} type="button">
                    <RefreshIcon />
                    <span>{error === 'The AI is busy right now. Please try again in a minute.' ? 'Try again' : 'Retry'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="error-box" role="alert">
                <p className="error-title">
                  {ERROR_TITLES[effectiveStatus as Exclude<AnalysisStatus, 'idle' | 'loading' | 'cancelled'>]}
                </p>
                <p>{error}</p>
                <div className="error-actions">
                  <button className="btn btn-secondary" onClick={onAnalyze} type="button">
                    <RefreshIcon />
                    <span>{error === 'The AI is busy right now. Please try again in a minute.' ? 'Try again' : 'Retry'}</span>
                  </button>
                </div>
                {showManualFallback && (
                  <div className="manual-fallback">
                    <label className="field-label" htmlFor="manual-notes">
                      Manual fallback notes (optional)
                    </label>
                    <textarea
                      id="manual-notes"
                      className="text-input manual-notes-input"
                      onChange={(event) => onChangeManualNotes(event.target.value)}
                      placeholder="Add one project detail per line. These stay in your browser."
                      rows={3}
                      value={manualNotes}
                    />
                    <button className="btn btn-secondary" onClick={onContinueManually} type="button">
                      <ChecklistIcon />
                      <span>Continue manually</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="floating-cta-wrap">
          <button
            className="btn btn-primary floating-cta"
            disabled={!hasAnalyzableText || loading}
            onClick={onAnalyze}
            type="button"
          >
            {loading && <span aria-hidden="true" className="spinner" />}
            <span>{loading ? 'Analyzing…' : 'Analyze'}</span>
            {!loading && <ArrowRightIcon />}
          </button>
        </div>
      </div>

      {loading && (
        <div
          aria-labelledby="analyze-overlay-heading"
          aria-modal="true"
          className="analysis-overlay"
          role="dialog"
        >
          <div className="analysis-overlay-card" role="status" aria-live="polite">
            <span className="spinner spinner-lg" aria-hidden="true" />
            <h2 id="analyze-overlay-heading" className="panel-title">
              {PIPELINE_STAGE_LABELS[progressStage]}
            </h2>
            <p className="quiet-text">Only the masked preview was sent.</p>
            <button
              className="btn btn-secondary"
              onClick={onCancel}
              ref={cancelOverlayBtnRef}
              type="button"
            >
              <XIcon />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
