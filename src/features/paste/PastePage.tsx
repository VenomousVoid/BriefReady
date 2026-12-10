import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';

const MAX_LENGTH = 5000;

export default function PastePage() {
  const { rawText, setRawText } = useBrief();
  const navigate = useNavigate();
  const [submitted, setSubmitted] = useState(false);

  function continueToMasking() {
    setSubmitted(true);
    if (rawText.trim()) {
      navigate('/mask');
    }
  }

  return (
    <main className="page-content paste-page">
      <p className="eyebrow">From request to ready</p>
      <h1>Make the ask<br /><span>make sense.</span></h1>
      <p className="intro">
        Paste what your client sent. We’ll help shape it into a clear brief,
        without losing the details that matter.
      </p>
      <section className="paste-card" aria-labelledby="paste-heading">
        <label id="paste-heading" htmlFor="client-request">Client request</label>
        <textarea
          id="client-request"
          maxLength={MAX_LENGTH}
          onChange={(event) => {
            setRawText(event.target.value);
            setSubmitted(false);
          }}
          placeholder="Paste an email, message, or project request…"
          value={rawText}
        />
        <div className="field-footer">
          {submitted && !rawText.trim()
            ? <span className="error-message" role="alert">Paste a request to continue.</span>
            : <span className="privacy-note">Your original text stays in this browser.</span>}
          <span className="character-count" aria-live="polite">
            {rawText.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}
          </span>
        </div>
        <button className="primary-button" disabled={!rawText.trim()} onClick={continueToMasking}>
          Continue <span aria-hidden="true">→</span>
        </button>
      </section>
      <p className="helper-text">No need to tidy it up first. Keep it exactly as you received it.</p>
    </main>
  );
}
