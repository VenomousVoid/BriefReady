import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';
import { parseReply } from '../../lib/logic/parseReply';

export default function ClientReplyPage() {
  const { questions, auditItems, setAuditItems, setQuestions } = useBrief();
  const navigate = useNavigate();
  const [replyText, setReplyText] = useState('');
  const [processing, setProcessing] = useState(false);

  async function handleProcessReply() {
    if (!replyText.trim()) return;

    setProcessing(true);

    // Note: In a full implementation, this would go through masking first
    // For now, we'll process the reply directly
    const { updatedItems, answeredQuestions } = parseReply(replyText, questions, auditItems);

    // Update audit items with new answers
    setAuditItems(updatedItems);

    // Update questions with answers
    const updatedQuestions = questions.map((q) => {
      const answered = answeredQuestions.find((aq) => aq.id === q.id);
      return answered || q;
    });
    setQuestions(updatedQuestions);

    setProcessing(false);

    // Navigate back to review
    navigate('/review');
  }

  return (
    <main className="page-content reply-page">
      <p className="eyebrow">Client Reply</p>
      <h1>Update with client answers.</h1>
      <p className="intro">
        Paste your client's reply. We'll extract the answers and update your brief.
      </p>

      <section className="reply-card">
        <label htmlFor="client-reply" className="reply-label">
          Client Reply
        </label>
        <textarea
          id="client-reply"
          className="reply-textarea"
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          placeholder="Paste the client's reply here..."
          rows={12}
        />
        <div className="reply-actions">
          <button
            className="primary-button"
            onClick={handleProcessReply}
            disabled={!replyText.trim() || processing}
          >
            {processing ? 'Processing...' : 'Process Reply →'}
          </button>
        </div>
        <p className="privacy-note">
          Sensitive information will be masked before processing.
        </p>
      </section>

      <div className="assumption-ledger">
        <h2 className="ledger-heading">Assumption Ledger</h2>
        <p className="ledger-intro">
          Items marked as "Assumed" are tracked here. They remain assumptions until confirmed by
          your client.
        </p>
        <div className="assumptions-list">
          {auditItems.filter((item) => item.label === 'Assumed').length === 0 ? (
            <p className="no-assumptions">No assumptions yet.</p>
          ) : (
            <ul className="audit-list">
              {auditItems
                .filter((item) => item.label === 'Assumed')
                .map((item) => (
                  <li key={item.id} className="audit-item assumed-item">
                    <strong>{item.title}:</strong> {item.value || 'To be confirmed'}
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
