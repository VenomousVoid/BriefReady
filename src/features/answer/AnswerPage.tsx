import { useEffect, useState } from 'react';
import type { ShareQuestion } from '../../types/contracts';

type PageState =
  | { type: 'loading' }
  | { type: 'invalid' }
  | { type: 'expired' }
  | { type: 'alreadyAnswered' }
  | { type: 'form'; questions: ShareQuestion[]; expiresAt: string }
  | { type: 'submitting'; questions: ShareQuestion[] }
  | { type: 'thankYou' };

interface Answer {
  questionId: string;
  selectedOptionId?: string;
  otherText?: string;
  notSure?: boolean;
}

export default function AnswerPage() {
  const [state, setState] = useState<PageState>({ type: 'loading' });
  const [token, setToken] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Map<string, Answer>>(new Map());

  useEffect(() => {
    document.title = 'Answer questions · BriefReady';

    const metaRobots = document.createElement('meta');
    metaRobots.name = 'robots';
    metaRobots.content = 'noindex';
    document.head.appendChild(metaRobots);

    return () => {
      document.head.removeChild(metaRobots);
    };
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || hash.length < 2) {
      setState({ type: 'invalid' });
      return;
    }

    const extractedToken = hash.slice(1);
    setToken(extractedToken);

    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    async function fetchQuestions() {
      try {
        const response = await fetch('/api/client-answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get', token: extractedToken }),
        });

        if (response.status === 404) {
          setState({ type: 'invalid' });
          return;
        }

        if (response.status === 410) {
          setState({ type: 'expired' });
          return;
        }

        if (!response.ok) {
          setState({ type: 'invalid' });
          return;
        }

        const data = await response.json() as {
          questions: ShareQuestion[];
          expiresAt: string;
          alreadySubmitted: boolean;
        };

        if (data.alreadySubmitted) {
          setState({ type: 'alreadyAnswered' });
        } else {
          setState({ type: 'form', questions: data.questions, expiresAt: data.expiresAt });
        }
      } catch {
        setState({ type: 'invalid' });
      }
    }

    void fetchQuestions();
  }, []);

  function handleAnswerChange(questionId: string, answer: Answer) {
    setAnswers((prev) => {
      const next = new Map(prev);
      next.set(questionId, answer);
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (state.type !== 'form' || !token) return;

    setState({ type: 'submitting', questions: state.questions });

    const submissionAnswers = Array.from(answers.values()).map((answer) => {
      if (answer.notSure) {
        return { questionId: answer.questionId, notSure: true as const };
      }
      if (answer.otherText) {
        return { questionId: answer.questionId, otherText: answer.otherText };
      }
      if (answer.selectedOptionId) {
        return { questionId: answer.questionId, optionId: answer.selectedOptionId };
      }
      return { questionId: answer.questionId, notSure: true as const };
    });

    try {
      const response = await fetch('/api/client-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit',
          token,
          answers: submissionAnswers,
        }),
      });

      if (response.status === 409) {
        setState({ type: 'alreadyAnswered' });
        return;
      }

      if (!response.ok) {
        setState({ type: 'invalid' });
        return;
      }

      setState({ type: 'thankYou' });
    } catch {
      setState({ type: 'invalid' });
    }
  }

  if (state.type === 'loading') {
    return (
      <div className="app-shell">
        <main className="main-content">
          <div className="loading-box" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Loading questions…</span>
          </div>
        </main>
      </div>
    );
  }

  if (state.type === 'invalid') {
    return (
      <div className="app-shell">
        <main className="main-content">
          <div className="screen-header-row">
            <h1 className="page-title">Link not found</h1>
          </div>
          <section className="panel">
            <p>This link is unknown or no longer valid.</p>
            <p className="quiet-text">
              If you received this link recently, check with the person who sent it.
            </p>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'expired') {
    return (
      <div className="app-shell">
        <main className="main-content">
          <div className="screen-header-row">
            <h1 className="page-title">Link expired</h1>
          </div>
          <section className="panel">
            <p>This link has expired or been revoked.</p>
            <p className="quiet-text">
              Contact the person who sent you this link if you need a new one.
            </p>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'alreadyAnswered') {
    return (
      <div className="app-shell">
        <main className="main-content">
          <div className="screen-header-row">
            <h1 className="page-title">Already answered</h1>
          </div>
          <section className="panel">
            <p>Your answers have already been recorded for this link.</p>
            <p className="quiet-text">
              You can only submit answers once. If you need to make changes, contact the person who sent you this link.
            </p>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'thankYou') {
    return (
      <div className="app-shell">
        <main className="main-content">
          <div className="screen-header-row">
            <h1 className="page-title">Thank you</h1>
          </div>
          <section className="panel">
            <p>Your answers have been recorded.</p>
            <p className="quiet-text">
              The person who sent you this link will review your responses.
            </p>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'form' || state.type === 'submitting') {
    const { questions } = state;
    const isSubmitting = state.type === 'submitting';

    return (
      <div className="app-shell">
        <main className="main-content">
          <div className="screen-header-row">
            <h1 className="page-title">Answer questions</h1>
            <p className="page-subtitle">
              Your responses will help finalize the project details.
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            <section className="panel">
              <div className="answer-questions-list">
                {questions.map((question, index) => {
                  const currentAnswer = answers.get(question.id);
                  const questionNumber = index + 1;

                  return (
                    <fieldset key={question.id} className="answer-question-fieldset">
                      <legend className="answer-question-legend">
                        {questionNumber}. {question.text}
                      </legend>

                      <div className="answer-options-list">
                        {question.options.map((option) => {
                          const optionId = `q${questionNumber}-${option.id}`;
                          const isSelected =
                            currentAnswer?.selectedOptionId === option.id &&
                            !currentAnswer?.notSure &&
                            !currentAnswer?.otherText;

                          return (
                            <label key={option.id} className="answer-option-label">
                              <input
                                checked={isSelected}
                                className="answer-option-radio"
                                disabled={isSubmitting}
                                id={optionId}
                                name={`question-${question.id}`}
                                onChange={() =>
                                  handleAnswerChange(question.id, {
                                    questionId: question.id,
                                    selectedOptionId: option.id,
                                  })
                                }
                                type="radio"
                                value={option.id}
                              />
                              <span className="answer-option-text">{option.label}</span>
                            </label>
                          );
                        })}

                        <div className="answer-other-wrap">
                          <label className="answer-option-label">
                            <input
                              checked={Boolean(currentAnswer?.otherText)}
                              className="answer-option-radio"
                              disabled={isSubmitting}
                              id={`q${questionNumber}-other`}
                              name={`question-${question.id}`}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  handleAnswerChange(question.id, {
                                    questionId: question.id,
                                    otherText: '',
                                  });
                                }
                              }}
                              type="radio"
                            />
                            <span className="answer-option-text">Other</span>
                          </label>
                          {currentAnswer?.otherText !== undefined && (
                            <input
                              aria-label={`Other answer for question ${questionNumber}`}
                              className="text-field answer-other-input"
                              disabled={isSubmitting}
                              maxLength={500}
                              onChange={(e) =>
                                handleAnswerChange(question.id, {
                                  questionId: question.id,
                                  otherText: e.target.value,
                                })
                              }
                              placeholder="Please specify"
                              type="text"
                              value={currentAnswer.otherText}
                            />
                          )}
                        </div>

                        <label className="answer-option-label">
                          <input
                            checked={Boolean(currentAnswer?.notSure)}
                            className="answer-option-radio"
                            disabled={isSubmitting}
                            id={`q${questionNumber}-notsure`}
                            name={`question-${question.id}`}
                            onChange={() =>
                              handleAnswerChange(question.id, {
                                questionId: question.id,
                                notSure: true,
                              })
                            }
                            type="radio"
                          />
                          <span className="answer-option-text">Not sure</span>
                        </label>
                      </div>
                    </fieldset>
                  );
                })}
              </div>

              <div className="answer-submit-wrap">
                <button
                  className="btn btn-primary"
                  disabled={isSubmitting || answers.size === 0}
                  type="submit"
                >
                  {isSubmitting ? 'Submitting…' : 'Submit answers'}
                </button>
              </div>
            </section>
          </form>
        </main>
      </div>
    );
  }

  return null;
}
