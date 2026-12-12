import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';
import type { Question } from '../../types';
import { restore } from '../dhruv/privacyAdapter';

export default function QuestionsPage() {
  const { questions, setQuestions, maskResult } = useBrief();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const tokenMap = maskResult?.tokenMap ?? {};

  useEffect(() => {
    // No redirect - allow viewing even without questions
  }, [questions.length]);

  function handleAnswerChange(questionId: string, answer: string) {
    setQuestions(
      questions.map((q) =>
        q.id === questionId ? { ...q, answer } : q
      )
    );
  }

  function generateClientMessage(): string {
    const mustQuestions = questions.filter((q) => q.tier === 'must' && !q.answer);
    const shouldQuestions = questions.filter((q) => q.tier === 'should' && !q.answer);

    const lines = [
      'Hi! Thanks for the project request.',
      '',
      'I have a few questions to help me give you an accurate quote and timeline:',
      '',
    ];

    if (mustQuestions.length > 0) {
      lines.push('Important questions:');
      mustQuestions.forEach((q, index) => {
        lines.push(`${index + 1}. ${restore(q.text, tokenMap)}`);
        q.options.forEach((opt) => lines.push(`   - ${restore(opt, tokenMap)}`));
        lines.push('   - Other');
        lines.push('   - Not sure');
        lines.push('');
      });
    }

    if (shouldQuestions.length > 0) {
      if (mustQuestions.length > 0) {
        lines.push('Also helpful to know:');
      }
      shouldQuestions.forEach((q, index) => {
        const num = mustQuestions.length > 0 ? mustQuestions.length + index + 1 : index + 1;
        lines.push(`${num}. ${restore(q.text, tokenMap)}`);
        q.options.forEach((opt) => lines.push(`   - ${restore(opt, tokenMap)}`));
        lines.push('   - Other');
        lines.push('   - Not sure');
        lines.push('');
      });
    }

    lines.push('Looking forward to your reply!');

    return lines.join('\n');
  }

  async function copyMessage() {
    try {
      const message = generateClientMessage();
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  }

  if (questions.length === 0) {
    return (
      <main className="page-content placeholder-page">
        <p className="eyebrow">Step 5 · Questions</p>
        <h1>No questions yet.</h1>
        <p className="intro">Go to home and paste a request, or click the button below to load test data.</p>
        <button className="primary-button" onClick={() => navigate('/test')}>
          Load Test Data
        </button>
      </main>
    );
  }

  const mustQuestions = questions.filter((q) => q.tier === 'must');
  const shouldQuestions = questions.filter((q) => q.tier === 'should');
  const assumeQuestions = questions.filter((q) => q.tier === 'assume');

  return (
    <main className="page-content questions-page">
      <p className="eyebrow">Step 5 · Questions</p>
      <h1>Close the open loops.</h1>
      <p className="intro">
        These questions help you get clearer answers from your client. We've prioritized them by
        impact on cost and timeline.
      </p>

      <div className="questions-container">
        {mustQuestions.length > 0 && (
          <section className="question-tier">
            <h2 className="tier-heading must-heading">
              <span className="tier-badge must-badge">Must Ask</span>
              <span className="tier-description">High impact on cost or timeline</span>
            </h2>
            <div className="questions-list">
              {mustQuestions.map((question) => (
                <QuestionCard
                  key={question.id}
                  question={question}
                  onAnswerChange={handleAnswerChange}
                  tokenMap={tokenMap}
                />
              ))}
            </div>
          </section>
        )}

        {shouldQuestions.length > 0 && (
          <section className="question-tier">
            <h2 className="tier-heading should-heading">
              <span className="tier-badge should-badge">Should Ask</span>
              <span className="tier-description">Helpful for planning</span>
            </h2>
            <div className="questions-list">
              {shouldQuestions.map((question) => (
                <QuestionCard
                  key={question.id}
                  question={question}
                  onAnswerChange={handleAnswerChange}
                  tokenMap={tokenMap}
                />
              ))}
            </div>
          </section>
        )}

        {assumeQuestions.length > 0 && (
          <section className="question-tier">
            <h2 className="tier-heading assume-heading">
              <span className="tier-badge assume-badge">Can Assume</span>
              <span className="tier-description">Low impact, safe assumptions available</span>
            </h2>
            <div className="questions-list">
              {assumeQuestions.map((question) => (
                <QuestionCard
                  key={question.id}
                  question={question}
                  onAnswerChange={handleAnswerChange}
                  tokenMap={tokenMap}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      <div className="questions-actions">
        <button className="copy-message-button" onClick={copyMessage}>
          {copied ? '✓ Copied!' : 'Copy Message for Client'}
        </button>
      </div>

      <p className="helper-text">
        You can copy this message and send it to your client. Update the brief after they reply.
      </p>
    </main>
  );
}

interface QuestionCardProps {
  question: Question;
  onAnswerChange: (questionId: string, answer: string) => void;
  tokenMap: Record<string, string>;
}

function QuestionCard({ question, onAnswerChange, tokenMap }: QuestionCardProps) {
  const allOptions = [...question.options.map((option) => restore(option, tokenMap)), 'Other', 'Not sure'];

  return (
    <div className="question-card">
      <h3 className="question-text">{restore(question.text, tokenMap)}</h3>
      <div className="question-options">
        {allOptions.map((option) => (
          <label key={option} className="option-label">
            <input
              type="radio"
              name={`question-${question.id}`}
              value={option}
              checked={question.answer === option}
              onChange={(e) => onAnswerChange(question.id, e.target.value)}
            />
            <span className="option-text">{option}</span>
          </label>
        ))}
      </div>
      {question.assumption && (
        <p className="question-assumption">
          <strong>Safe assumption:</strong> {restore(question.assumption, tokenMap)}
        </p>
      )}
    </div>
  );
}
