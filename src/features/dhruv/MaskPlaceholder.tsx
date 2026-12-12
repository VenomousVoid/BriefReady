import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';
import { runPipeline } from '../../lib/logic/pipeline';
import type { MaskResult } from '../../types';
import { mask } from './privacyAdapter';

export default function MaskPlaceholder() {
  const {
    rawText,
    setMaskResult,
    setExtractResponse,
    setAuditItems,
    setQuestions,
  } = useBrief();
  const navigate = useNavigate();
  const [maskAmounts, setMaskAmounts] = useState(false);
  const [customValues, setCustomValues] = useState<string[]>([]);
  const [revealedTokens, setRevealedTokens] = useState<Set<string>>(() => new Set());
  const [customText, setCustomText] = useState('');
  const [selectedText, setSelectedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maskResult = useMemo(() => {
    return mask(rawText, maskAmounts, customValues);
  }, [rawText, maskAmounts, customValues]);

  useEffect(() => {
    setCustomValues([]);
    setRevealedTokens(new Set());
    setCustomText('');
    setSelectedText('');
    setError(null);
  }, [rawText]);

  function addCustomValue(value: string) {
    const trimmed = value.trim();
    if (!trimmed || customValues.includes(trimmed)) return;
    setCustomValues([...customValues, trimmed]);
    setCustomText('');
    setSelectedText('');
  }

  function toggleReveal(token: string) {
    setRevealedTokens((current) => {
      const next = new Set(current);
      if (next.has(token)) next.delete(token);
      else next.add(token);
      return next;
    });
  }

  const previewText = Object.entries(maskResult.tokenMap).reduce(
    (text, [token, value]) => revealedTokens.has(token) ? text.split(token).join(value) : text,
    maskResult.maskedText,
  );

  async function approveAndContinue() {
    if (!rawText.trim()) {
      setError('Please go to home and paste a request first, or use the Load Test Data button.');
      return;
    }

    setLoading(true);
    setError(null);
    setExtractResponse(null);
    setAuditItems([]);
    setQuestions([]);

    try {
      const approvedMask: MaskResult = {
        ...maskResult,
        maskedText: previewText,
      };
      setMaskResult(approvedMask);
      const result = await runPipeline(approvedMask.maskedText);
      setExtractResponse(result.extractResponse);
      setAuditItems(result.auditItems);
      setQuestions(result.questions);
      navigate('/review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page-content placeholder-page">
      <p className="eyebrow">Step 2 · Privacy</p>
      <h1>Review what gets hidden.</h1>
      <p className="intro">
        Review the masked text before anything is sent for extraction. Hidden values stay in this browser.
      </p>

      {error && (
        <div style={{ marginTop: '1rem', padding: '1rem', background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '8px', color: '#b91c1c' }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {!rawText.trim() ? (
        <button className="primary-button" onClick={() => navigate('/')}>← Go to Home</button>
      ) : (
        <section className="mask-card">
          <label className="mask-toggle">
            <input
              type="checkbox"
              checked={maskAmounts}
              onChange={(event) => setMaskAmounts(event.target.checked)}
            />
            Also mask money amounts
          </label>

          <label className="mask-label" htmlFor="mask-preview">Request (select text to hide it)</label>
          <textarea
            id="mask-preview"
            className="mask-source"
            readOnly
            value={rawText}
            onSelect={(event) => {
              const { selectionStart, selectionEnd } = event.currentTarget;
              setSelectedText(rawText.slice(selectionStart, selectionEnd));
            }}
          />
          <button
            className="secondary-button"
            disabled={!selectedText.trim()}
            onClick={() => addCustomValue(selectedText)}
          >
            Hide selected text
          </button>
          <div className="custom-mask-controls">
            <label className="mask-label" htmlFor="custom-mask">Text to hide</label>
            <div className="custom-mask-row">
              <input
                id="custom-mask"
                value={customText}
                onChange={(event) => setCustomText(event.target.value)}
                placeholder="Type a name, phrase, or other value"
              />
              <button className="secondary-button" onClick={() => addCustomValue(customText)}>
                Hide all
              </button>
            </div>
          </div>

          <h2 className="mask-section-heading">Masked preview</h2>
          <pre className="masked-preview">{previewText}</pre>

          <h2 className="mask-section-heading">Hidden values</h2>
          {Object.entries(maskResult.tokenMap).length === 0 ? (
            <p className="mask-empty">No sensitive values detected. You can still select or type text to hide.</p>
          ) : (
            <ul className="hidden-values">
              {Object.entries(maskResult.tokenMap).map(([token, value]) => (
                <li key={token}>
                  <code>{token}</code>
                  <span>{value}</span>
                  <button className="text-button" onClick={() => toggleReveal(token)}>
                    {revealedTokens.has(token) ? 'Hide' : 'Unhide'}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button className="primary-button mask-approve" onClick={approveAndContinue} disabled={loading}>
            {loading ? 'Processing…' : 'Approve masked text & continue →'}
          </button>
        </section>
      )}

      {!rawText.trim() && (
        <p className="helper-text">
          <button className="text-button" onClick={() => navigate('/test')}>Load test data</button>
        </p>
      )}
    </main>
  );
}
