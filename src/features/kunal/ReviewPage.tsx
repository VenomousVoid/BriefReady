import { useNavigate } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';
import { restore } from '../dhruv/privacyAdapter';
import type { AuditItem } from '../../types';

export default function ReviewPage() {
  const { rawText, maskResult, extractResponse, auditItems } = useBrief();
  const navigate = useNavigate();
  const tokenMap = maskResult?.tokenMap ?? {};

  function continueToBrief() {
    navigate('/brief');
  }

  if (!extractResponse) {
    return (
      <main className="page-content placeholder-page">
        <p className="eyebrow">Step 3 · Review</p>
        <h1>No data yet.</h1>
        <p className="intro">Go to home and paste a request, or click the button below to load test data.</p>
        <button className="primary-button" onClick={() => navigate('/test')}>
          Load Test Data
        </button>
      </main>
    );
  }

  const displayItems = auditItems.map((item) => ({
    ...item,
    title: restore(item.title, tokenMap),
    value: item.value === undefined ? undefined : restore(item.value, tokenMap),
    quote: item.quote === undefined ? undefined : restore(item.quote, tokenMap),
  }));
  const confirmed = displayItems.filter((item) => item.label === 'Confirmed');
  const unclear = displayItems.filter((item) => item.label === 'Unclear');
  const missing = displayItems.filter((item) => item.label === 'Missing');

  return (
    <main className="page-content review-page">
      <p className="eyebrow">Step 3 · Review</p>
      <h1>Check the details.</h1>
      <p className="intro">
        Here's what we extracted. Confirmed items have direct quotes from your client's request.
      </p>

      <div className="review-container">
        {/* Original Request */}
        <section className="review-section original-section">
          <h2 className="section-heading">Original Request</h2>
          <div className="original-card">
            <OriginalRequest text={rawText} />
          </div>
        </section>

        {/* Extracted Details */}
        <section className="review-section extracted-section">
          <h2 className="section-heading">Extracted Details</h2>

          {confirmed.length > 0 && (
            <div className="review-group confirmed-group">
              <h3 className="group-label confirmed-label">
                <span className="label-badge">✓</span> Confirmed
              </h3>
              <ul className="review-list">
                {confirmed.map((item) => (
                  <ReviewItem key={item.id} item={item} />
                ))}
              </ul>
            </div>
          )}

          {unclear.length > 0 && (
            <div className="review-group unclear-group">
              <h3 className="group-label unclear-label">
                <span className="label-badge">?</span> Unclear
              </h3>
              <ul className="review-list">
                {unclear.map((item) => (
                  <ReviewItem key={item.id} item={item} />
                ))}
              </ul>
            </div>
          )}

          {missing.length > 0 && (
            <div className="review-group missing-group">
              <h3 className="group-label missing-label">
                <span className="label-badge">—</span> Missing
              </h3>
              <ul className="review-list">
                {missing.map((item) => (
                  <ReviewItem key={item.id} item={item} />
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <div className="review-actions">
        <button className="primary-button" onClick={continueToBrief}>
          Continue to Brief <span aria-hidden="true">→</span>
        </button>
      </div>
    </main>
  );
}

export function OriginalRequest({ text }: { text: string }) {
  return <p className="original-text">{text}</p>;
}

function ReviewItem({ item }: { item: AuditItem }) {
  return (
    <li className="review-item">
      <div className="item-header">
        <strong className="item-title">{item.title}</strong>
      </div>
      {item.value && <p className="item-value">{item.value}</p>}
      {item.quote && (
        <p className="item-quote">
          <span className="quote-label">Quote:</span> "{item.quote}"
        </p>
      )}
    </li>
  );
}
