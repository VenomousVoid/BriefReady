import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_OTHER_TEXT_LENGTH, type ShareQuestion } from '../../types/contracts';
import {
  isNotSureOption,
  isOtherOption,
  normalizeShareOptions,
} from '../../lib/brief/shareQuestions';
import { mask } from '../dhruv/privacyAdapter';
import { RefreshIcon } from '../app/Icons';

type PageState =
  | { type: 'loading' }
  | { type: 'invalid' }
  | { type: 'expired' }
  | { type: 'revoked' }
  | { type: 'error'; message: string }
  | { type: 'alreadyAnswered' }
  | { type: 'form'; questions: ShareQuestion[]; expiresAt: string }
  | { type: 'submitting'; questions: ShareQuestion[]; expiresAt: string }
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
  const [submitError, setSubmitError] = useState('');
  const otherInputRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());
  const submittingRef = useRef(false);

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

  const fetchQuestions = useCallback(async (extractedToken: string) => {
    setState({ type: 'loading' });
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
        const code = await response.json().catch(() => null);
        const errorCode =
          code && typeof code === 'object' && 'error' in code
            ? (code as { error?: { code?: string } }).error?.code
            : undefined;
        if (errorCode === 'LINK_REVOKED') setState({ type: 'revoked' });
        else if (errorCode === 'ALREADY_ANSWERED') setState({ type: 'alreadyAnswered' });
        else setState({ type: 'expired' });
        return;
      }

      if (!response.ok) {
        setState({
          type: 'error',
          message:
            response.status === 502 || response.status === 503
              ? 'The service is busy right now, please try again.'
              : 'Could not load the questions right now. Please try again.',
        });
        return;
      }

      const data = (await response.json()) as {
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
      setState({
        type: 'error',
        message: 'Network error while loading questions. Check your connection and try again.',
      });
    }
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

    void fetchQuestions(extractedToken);
  }, [fetchQuestions]);

  function clearError(questionId: string) {
    setErrors((prev) => {
      if (!prev.has(questionId)) return prev;
      const next = new Map(prev);
      next.delete(questionId);
      return next;
    });
  }

  function handleOptionSelect(questionId: string, optionId: string, isOther: boolean) {
    setSubmitError('');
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
    setSubmitError('');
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

    if (state.type !== 'form' || !token || submittingRef.current) return;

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
        submissionAnswers.push({
          questionId: question.id,
          otherText: mask(trimmed).maskedText,
        });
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
    setSubmitError('');
    submittingRef.current = true;
    const { questions, expiresAt } = state;
    setState({ type: 'submitting', questions, expiresAt });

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

      if (response.status === 404) {
        setState({ type: 'invalid' });
        return;
      }

      if (response.status === 410) {
        const code = await response.json().catch(() => null);
        const errorCode =
          code && typeof code === 'object' && 'error' in code
            ? (code as { error?: { code?: string } }).error?.code
            : undefined;
        if (errorCode === 'LINK_REVOKED') setState({ type: 'revoked' });
        else if (errorCode === 'ALREADY_ANSWERED') setState({ type: 'alreadyAnswered' });
        else setState({ type: 'expired' });
        return;
      }

      if (!response.ok) {
        setState({ type: 'form', questions, expiresAt });
        setSubmitError(
          response.status === 502 || response.status === 503
            ? 'The service is busy right now. Your answers are still here — please try again.'
            : 'Could not save your answers right now. Your selections are still here — please try again.',
        );
        return;
      }

      setState({ type: 'thankYou' });
    } catch {
      setState({ type: 'form', questions, expiresAt });
      setSubmitError('Network error while submitting. Your selections are still here — please try again.');
    } finally {
      submittingRef.current = false;
    }
  }

  if (state.type === 'loading') {
    return (
      <div className="app-shell">
        <div className="answer-brand">BriefReady</div>
        <main className="main-content">
          <div className="loading-box" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Loading questions…</span>
          </div>
        </main>
      </div>
    );
  }

  if (state.type === 'error') {
    return (
      <div className="app-shell">
        <div className="answer-brand">BriefReady</div>
        <main className="main-content">
          <div className="screen-header-row">
            <div>
              <h1 className="page-title">Couldn&apos;t load questions</h1>
              <p className="page-subtitle">Please try again in a moment.</p>
            </div>
          </div>
          <section className="panel">
            <div className="error-box" role="alert">
              <p className="error-title">Something went wrong</p>
              <p>{state.message}</p>
              {token && (
                <div className="error-actions">
                  <button
                    className="btn btn-primary"
                    onClick={() => void fetchQuestions(token)}
                    type="button"
                  >
                    <RefreshIcon />
                    <span>Retry</span>
                  </button>
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'invalid') {
    return (
      <div className="app-shell">
        <div className="answer-brand">BriefReady</div>
        <main className="main-content">
          <div className="screen-header-row">
            <div>
              <h1 className="page-title">Link not found</h1>
              <p className="page-subtitle">Check that you opened the full link from the message.</p>
            </div>
          </div>
          <section className="panel">
            <p>This link was not found. Please ask the sender for a new one.</p>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'expired') {
    return (
      <div className="app-shell">
        <div className="answer-brand">BriefReady</div>
        <main className="main-content">
          <div className="screen-header-row">
            <div>
              <h1 className="page-title">Link expired</h1>
              <p className="page-subtitle">Client links expire after 24 hours for privacy.</p>
            </div>
          </div>
          <section className="panel">
            <p>This link has expired. Please ask the sender for a new one.</p>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'revoked') {
    return (
      <div className="app-shell">
        <div className="answer-brand">BriefReady</div>
        <main className="main-content">
          <div className="screen-header-row">
            <div>
              <h1 className="page-title">Link revoked</h1>
            </div>
          </div>
          <section className="panel">
            <p>This link has been revoked. Please ask the sender for a new one.</p>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'alreadyAnswered') {
    return (
      <div className="app-shell">
        <div className="answer-brand">BriefReady</div>
        <main className="main-content">
          <div className="screen-header-row">
            <div>
              <h1 className="page-title">Already answered</h1>
              <p className="page-subtitle">No further action is needed from you.</p>
            </div>
          </div>
          <section className="panel">
            <p>This link has already been answered.</p>
          </section>
        </main>
      </div>
    );
  }

  if (state.type === 'thankYou') {
    return (
      <div className="app-shell">
        <div className="answer-brand">BriefReady</div>
        <main className="main-content">
          <div className="screen-header-row">
            <div>
              <h1 className="page-title">Thank you</h1>
              <p className="page-subtitle">You can safely close this tab now.</p>
            </div>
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
        <div className="answer-brand">BriefReady</div>
        <main className="main-content">
          <div className="screen-header-row">
            <div>
              <h1 className="page-title">Answer questions</h1>
              <p className="page-subtitle">
                Pick the option that fits best for each question below, then click Submit answers.
              </p>
            </div>
          </div>

          <form noValidate onSubmit={handleSubmit}>
            <section className="panel">
              {submitError && (
                <div className="error-box answer-submit-error" role="alert">
                  <p className="error-title">Couldn&apos;t submit your answers</p>
                  <p>{submitError}</p>
                </div>
              )}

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
                                    <p className="quiet-text">
                                      Please don&apos;t include phone numbers, emails or other personal details.
                                    </p>
                                    <div className="answer-other-meta">
                                      {questionError ? (
                                        <p className="answer-field-error" id={errorId} role="alert">
                                          {questionError}
                                        </p>
                                      ) : (
                                        <span />
                                      )}
                                      <span className="answer-char-count tabular-nums" aria-live="polite">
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
                  {isSubmitting && <span aria-hidden="true" className="spinner" />}
                  <span>{isSubmitting ? 'Submitting your answers…' : submitError ? 'Try again' : 'Submit answers'}</span>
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
