import type { PipelineStage } from '../../lib/logic/pipeline';
import type { MaskResult } from '../../types';

const STAGE_LABELS: Record<PipelineStage, string> = {
  reading: 'Reading request',
  'checking-quotes': 'Checking quotes',
  'building-questions': 'Building questions',
};

interface ScreenOneProps {
  rawText: string;
  maxLength: number;
  maskAmounts: boolean;
  requestMask: MaskResult;
  revealedTokens: Set<string>;
  customValues: string[];
  selectedText: string;
  loading: boolean;
  progressStage: PipelineStage;
  error: string;
  rateLimited: boolean;
  manualNotes: string;
  onChangeRawText: (value: string) => void;
  onSelectText: (value: string) => void;
  onToggleMaskAmounts: (checked: boolean) => void;
  onHideSelectedText: () => void;
  onToggleRevealToken: (token: string) => void;
  onRemoveCustomValue: (value: string) => void;
  onAnalyze: () => void;
  onCancel: () => void;
  onChangeManualNotes: (value: string) => void;
  onContinueManually: () => void;
}

export function ScreenOne({
  rawText,
  maxLength,
  maskAmounts,
  requestMask,
  revealedTokens,
  customValues,
  selectedText,
  loading,
  progressStage,
  error,
  rateLimited,
  manualNotes,
  onChangeRawText,
  onSelectText,
  onToggleMaskAmounts,
  onHideSelectedText,
  onToggleRevealToken,
  onRemoveCustomValue,
  onAnalyze,
  onCancel,
  onChangeManualNotes,
  onContinueManually,
}: ScreenOneProps) {
  const tokenEntries = Object.entries(requestMask.tokenMap);

  return (
    <div className="screen-one">
      <div className="page-intro">
        <h1 className="page-title">Make it make sense.</h1>
        <p className="page-subtitle">
          Paste your client&apos;s message to see what&apos;s clear, what&apos;s missing and what to ask next. Hidden values stay in your browser; only the masked preview is sent for analysis.
        </p>
      </div>

      <div className="two-col-grid">
        <section className="panel" aria-labelledby="input-heading">
          <h2 id="input-heading" className="panel-title">Client message</h2>
          <label className="field-label" htmlFor="client-request">
            Paste or write the client request
          </label>
          <textarea
            id="client-request"
            className="text-input"
            maxLength={maxLength}
            onChange={(event) => onChangeRawText(event.target.value)}
            onSelect={(event) => {
              const { selectionStart, selectionEnd } = event.currentTarget;
              onSelectText(rawText.slice(selectionStart, selectionEnd));
            }}
            placeholder="Paste an email, chat message, or project request."
            rows={10}
            value={rawText}
          />
          <div className="input-meta">
            <span>{rawText.length.toLocaleString()} / {maxLength.toLocaleString()} characters</span>
            <label className="checkbox-label" htmlFor="mask-amounts-toggle">
              <input
                id="mask-amounts-toggle"
                type="checkbox"
                checked={maskAmounts}
                onChange={(event) => onToggleMaskAmounts(event.target.checked)}
              />
              Also mask amounts
            </label>
          </div>

          {selectedText.trim() && (
            <div className="selection-bar">
              <span>Selected: “{selectedText.trim()}”</span>
              <button className="btn btn-secondary" onClick={onHideSelectedText} type="button">
                Hide selected text
              </button>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="preview-heading">
          <h2 id="preview-heading" className="panel-title">Masked preview</h2>
          <p className="panel-hint">
            Only this masked text is sent for analysis. Select text on the left to hide it, or click a hidden value below to unhide it locally.
          </p>
          <pre className="preview-box" aria-live="polite">
            {requestMask.maskedText || 'The masked preview will appear here as you type.'}
          </pre>

          <div className="hidden-values-section">
            <h3 className="subsection-title">Hidden values ({tokenEntries.length})</h3>
            {tokenEntries.length > 0 ? (
              <ul className="hidden-list">
                {tokenEntries.map(([token, value]) => {
                  const revealed = revealedTokens.has(token);
                  const isCustom = token.startsWith('[[CUSTOM_') && customValues.includes(value);
                  return (
                    <li className="hidden-item" key={token}>
                      <button
                        aria-pressed={revealed}
                        className={`btn btn-secondary chip-btn${revealed ? ' is-revealed' : ''}`}
                        onClick={() => onToggleRevealToken(token)}
                        type="button"
                      >
                        <span className="chip-type">{token.slice(2, token.indexOf('_'))}</span>
                        <span>{revealed ? value : 'Hidden — click to unhide'}</span>
                      </button>
                      {isCustom && (
                        <button
                          className="btn btn-link"
                          onClick={() => onRemoveCustomValue(value)}
                          type="button"
                        >
                          Remove hide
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

      <div className="primary-action-area">
        {loading ? (
          <div className="loading-box" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>{STAGE_LABELS[progressStage]}…</span>
            <button className="btn btn-secondary" onClick={onCancel} type="button">
              Cancel
            </button>
          </div>
        ) : (
          <button
            className="btn btn-primary"
            disabled={!rawText.trim()}
            onClick={onAnalyze}
            type="button"
          >
            Analyze
          </button>
        )}

        {error && (
          <div className="error-box" role="alert">
            <p className="error-title">{rateLimited ? 'Rate limit reached' : 'Could not analyze request'}</p>
            <p>{error}</p>
            <div className="error-actions">
              <button className="btn btn-secondary" disabled={loading} onClick={onAnalyze} type="button">
                Retry
              </button>
            </div>
            {!rateLimited && (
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
                  Continue manually
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
