import { useEffect, useRef, useState } from 'react';
import { MAX_OTHER_TEXT_LENGTH, type ShareQuestion } from '../../types/contracts';
import {
  isNotSureOption,
  isOtherOption,
  normalizeShareOptions,
} from '../../lib/brief/shareQuestions';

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
  selectedOptionId: string;
  otherText?: string;
}

function getCodePointLength(value: string): number {
  return Array.from(value).length;
}

function clampCodePoints(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : chars.slice(0, max).join('');
}

function normalizeQuestions(questions: ShareQuestion[]): ShareQuestion[] {
  return questions.map((question) => ({
    ...question,
    options: normalizeShareOptions(question.options),
  }));
}

export default function AnswerPage() {
  const [state, setState] = useState<PageState>({ type: 'loading' });
  const [token, setToken] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Map<string, Answer>>(new Map());
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const otherInputRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());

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
          setState({
            type: 'form',
            questions: normalizeQuestions(data.questions),
            expiresAt: data.expiresAt,
          });
        }
      } catch {
        setState({ type: 'invalid' });
      }
    }

    void fetchQuestions();
  }, []);

  function clearError(questionId: string) {
    setErrors((prev) => {
      if (!prev.has(questionId)) return prev;
      const next = new Map(prev);
      next.delete(questionId);
      return next;
    });
  }

  function handleOptionSelect(questionId: string, optionId: string, isOther: boolean) {
    setAnswers((prev) => {
      const next = new Map(prev);
      const existing = prev.get(questionId);
      next.set(questionId, {
        questionId,
        selectedOptionId: optionId,
        ...(isOther
          ? {
              otherText:
                existing?.selectedOptionId === optionId ? (existing.otherText ?? '') : '',
            }
          : {}),
      });
      return next;
    });
    clearError(questionId);

    if (isOther) {
      window.setTimeout(() => {
        otherInputRefs.current.get(questionId)?.focus();
      }, 0);
    }
  }

  function handleOtherTextChange(questionId: string, optionId: string, rawValue: string) {
    const nextText = clampCodePoints(rawValue, MAX_OTHER_TEXT_LENGTH);
    setAnswers((prev) => {
      const next = new Map(prev);
      next.set(questionId, {
        questionId,
        selectedOptionId: optionId,
        otherText: nextText,
      });
      return next;
    });
    if (nextText.trim().length > 0) {
      clearError(questionId);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (state.type !== 'form' || !token) return;

    const nextErrors = new Map<string, string>();
    const submissionAnswers: Array<
      | { questionId: string; optionId: string }
      | { questionId: string; otherText: string }
      | { questionId: string; notSure: true }
    > = [];

    for (const question of state.questions) {
      const answer = answers.get(question.id);
      if (!answer?.selectedOptionId) {
        nextErrors.set(question.id, 'Please choose an option');
        continue;
      }

      const selectedOption = question.options.find((opt) => opt.id === answer.selectedOptionId);
      if (!selectedOption) {
        nextErrors.set(question.id, 'Please choose an option');
        continue;
      }

      if (isOtherOption(selectedOption)) {
        const trimmed = (answer.otherText ?? '').trim();
        if (!trimmed) {
          nextErrors.set(question.id, 'Please tell us what you mean.');
          continue;
        }
        submissionAnswers.push({ questionId: question.id, otherText: trimmed });
      } else if (isNotSureOption(selectedOption)) {
        submissionAnswers.push({ questionId: question.id, notSure: true });
      } else {
        submissionAnswers.push({ questionId: question.id, optionId: selectedOption.id });
      }
    }

    if (nextErrors.size > 0) {
      setErrors(nextErrors);
      const firstInvalidQuestion = state.questions.find((q) => nextErrors.has(q.id));
      if (firstInvalidQuestion) {
        const otherInput = otherInputRefs.current.get(firstInvalidQuestion.id);
        if (otherInput) {
          otherInput.focus();
        }
      }
      return;
    }

    setErrors(new Map());
    setState({ type: 'submitting', questions: state.questions });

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

          <form noValidate onSubmit={handleSubmit}>
            <section className="panel">
              <div className="answer-questions-list">
                {questions.map((question, index) => {
                  const currentAnswer = answers.get(question.id);
                  const questionNumber = index + 1;
                  const radioGroupName = `question-${questionNumber}-${question.id}`;
                  const questionError = errors.get(question.id);
                  const selectedOption = question.options.find(
                    (opt) => opt.id === currentAnswer?.selectedOptionId,
                  );
                  const isOtherSelected = Boolean(selectedOption && isOtherOption(selectedOption));
                  const errorId = `q${questionNumber}-error`;

                  return (
                    <fieldset
                      aria-invalid={questionError ? true : undefined}
                      className="answer-question-fieldset"
                      key={question.id}
                    >
                      <legend className="answer-question-legend">
                        {questionNumber}. {question.text}
                      </legend>

                      <div className="answer-options-list">
                        {question.options.map((option, optionIndex) => {
                          const optionDomId = `q${questionNumber}-opt-${optionIndex}`;
                          const isOther = isOtherOption(option);
                          const isSelected = currentAnswer?.selectedOptionId === option.id;

                          if (isOther) {
                            const otherText = currentAnswer?.otherText ?? '';
                            const charCount = getCodePointLength(otherText);

                            return (
                              <div className="answer-other-wrap" key={option.id}>
                                <label
                                  className={`answer-option-label${isSelected ? ' is-selected' : ''}`}
                                  htmlFor={optionDomId}
                                >
                                  <input
                                    checked={isSelected}
                                    className="answer-option-radio"
                                    disabled={isSubmitting}
                                    id={optionDomId}
                                    name={radioGroupName}
                                    onChange={() =>
                                      handleOptionSelect(question.id, option.id, true)
                                    }
                                    type="radio"
                                    value={option.id}
                                  />
                                  <span className="answer-option-text">{option.label}</span>
                                </label>
                                {isSelected && (
                                  <div className="answer-other-details">
                                    <input
                                      aria-describedby={questionError ? errorId : undefined}
                                      aria-invalid={questionError ? true : undefined}
                                      aria-label={`Other answer for question ${questionNumber}`}
                                      autoFocus
                                      className="text-field answer-other-input"
                                      disabled={isSubmitting}
                                      onChange={(e) =>
                                        handleOtherTextChange(
                                          question.id,
                                          option.id,
                                          e.target.value,
                                        )
                                      }
                                      placeholder="Please specify"
                                      ref={(el) => {
                                        otherInputRefs.current.set(question.id, el);
                                      }}
                                      type="text"
                                      value={otherText}
                                    />
                                    <div className="answer-other-meta">
                                      {questionError ? (
                                        <p className="answer-field-error" id={errorId} role="alert">
                                          {questionError}
                                        </p>
                                      ) : (
                                        <span />
                                      )}
                                      <span className="answer-char-count" aria-live="polite">
                                        {charCount} / {MAX_OTHER_TEXT_LENGTH}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          }

                          return (
                            <label
                              className={`answer-option-label${isSelected ? ' is-selected' : ''}`}
                              htmlFor={optionDomId}
                              key={option.id}
                            >
                              <input
                                checked={isSelected}
                                className="answer-option-radio"
                                disabled={isSubmitting}
                                id={optionDomId}
                                name={radioGroupName}
                                onChange={() =>
                                  handleOptionSelect(question.id, option.id, false)
                                }
                                type="radio"
                                value={option.id}
                              />
                              <span className="answer-option-text">{option.label}</span>
                            </label>
                          );
                        })}
                      </div>

                      {questionError && !isOtherSelected && (
                        <p className="answer-field-error" id={errorId} role="alert">
                          {questionError}
                        </p>
                      )}
                    </fieldset>
                  );
                })}
              </div>

              <div className="answer-submit-wrap">
                <button
                  className="btn btn-primary"
                  disabled={isSubmitting}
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
