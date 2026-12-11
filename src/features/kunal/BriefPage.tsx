import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';
import { buildBrief } from '../../lib/brief/buildBrief';

export default function BriefPage() {
  const { auditItems } = useBrief();
  const navigate = useNavigate();
  const [briefText, setBriefText] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (auditItems.length === 0) {
      navigate('/');
      return;
    }

    // Generate brief from audit items
    const generated = buildBrief(auditItems);
    setBriefText(generated);
  }, [auditItems, navigate]);

  async function copyToClipboard() {
    try {
      await navigator.clipboard.writeText(briefText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  }

  function continueToQuestions() {
    navigate('/questions');
  }

  if (!briefText) {
    return (
      <main className="page-content placeholder-page">
        <p className="eyebrow">Step 4 · Brief</p>
        <h1>Generating...</h1>
      </main>
    );
  }

  return (
    <main className="page-content brief-page">
      <p className="eyebrow">Step 4 · Brief</p>
      <h1>Shape the brief.</h1>
      <p className="intro">
        Edit this draft brief. It stays in your browser and you can copy it anytime.
      </p>

      <section className="brief-card">
        <div className="brief-header">
          <label htmlFor="brief-editor" className="brief-label">
            Project Brief (Draft)
          </label>
          <button
            className="copy-button"
            onClick={copyToClipboard}
            aria-label="Copy brief to clipboard"
          >
            {copied ? '✓ Copied!' : 'Copy'}
          </button>
        </div>
        <textarea
          id="brief-editor"
          className="brief-editor"
          value={briefText}
          onChange={(e) => setBriefText(e.target.value)}
          rows={20}
        />
        <p className="brief-footer">
          <strong>Note:</strong> This is a draft, not a contract. Use it as a conversation starter
          with your client.
        </p>
      </section>

      <div className="brief-actions">
        <button className="primary-button" onClick={continueToQuestions}>
          Review Questions <span aria-hidden="true">→</span>
        </button>
      </div>

      <p className="helper-text">
        Make any changes you need. The questions screen will help you fill the gaps.
      </p>
    </main>
  );
}
