import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AssumedSummaryItem, TodoTask } from '../../lib/brief/buildPlan';
import { hasConfirmedDateOrDuration } from '../../lib/logic/deadline';
import type { Question } from '../../types';
import {
  buildExportFilename,
  buildTodoHtmlDocument,
  triggerHtmlDownload,
} from '../../lib/brief/exportTodoHtml';
import { isMostlyDevanagari } from '../../lib/logic/languageDetect';
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CircleIcon,
  DownloadIcon,
  EditIcon,
  PlusIcon,
  TrashIcon,
  UndoIcon,
  XIcon,
} from './Icons';
import { Tooltip } from './Tooltip';

interface TodoPageProps {
  title: string;
  description: string;
  deadline: string;
  tasks: TodoTask[];
  assumedItems: AssumedSummaryItem[];
  pendingCount: number;
  deadlineConfirmed: boolean;
  timelineQuestion?: Question;
  timelineDraftAnswer?: string;
  onBackToAnalysis: () => void;
  onViewDetails?: () => void;
  onSelectDeadline?: (questionId: string, value: string) => void;
  onConfirmDeadline?: (question: Question, value: string) => void;
  onToggleTask: (taskId: string) => void;
  onEditTask: (taskId: string, nextText: string) => void;
  onAddTask: (text: string) => void;
  onRemoveTask: (taskId: string) => void;
  onMoveTask: (index: number, direction: -1 | 1) => void;
  onUndoAssumption?: (itemId: string) => void;
}

export function TodoPage({
  title,
  description,
  deadline,
  tasks,
  assumedItems,
  pendingCount,
  deadlineConfirmed,
  timelineQuestion,
  timelineDraftAnswer = '',
  onBackToAnalysis,
  onViewDetails,
  onSelectDeadline,
  onConfirmDeadline,
  onToggleTask,
  onEditTask,
  onAddTask,
  onRemoveTask,
  onMoveTask,
  onUndoAssumption,
}: TodoPageProps) {
  const [newTaskText, setNewTaskText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const downloadDialogRef = useRef<HTMLDialogElement>(null);
  const downloadButtonRef = useRef<HTMLButtonElement>(null);
  const wasConfirmOpenRef = useRef(false);

  const isDisabled = pendingCount > 0 || !deadlineConfirmed;
  const disabledReason = !deadlineConfirmed
    ? 'TODO is disabled until a confirmed deadline is required.'
    : `TODO is disabled while ${pendingCount} ${pendingQuestionsWord(pendingCount)} pending.`;

  useEffect(() => {
    const dialog = downloadDialogRef.current;
    if (!dialog) return;

    if (confirmOpen && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLButtonElement>('[data-default-focus="true"]')?.focus();
    } else if (!confirmOpen && dialog.open) {
      dialog.close();
    }

    if (wasConfirmOpenRef.current && !confirmOpen) {
      downloadButtonRef.current?.focus();
    }
    wasConfirmOpenRef.current = confirmOpen;
  }, [confirmOpen]);

  function handleAddSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newTaskText.trim();
    if (!trimmed || isDisabled) return;
    onAddTask(trimmed);
    setNewTaskText('');
  }

  function startEditing(task: TodoTask) {
    setEditingId(task.id);
    setEditingText(task.text);
  }

  function saveEdit(taskId: string) {
    const trimmed = editingText.trim();
    if (trimmed) {
      onEditTask(taskId, trimmed);
    }
    setEditingId(null);
    setEditingText('');
  }

  function cancelEdit() {
    setEditingId(null);
    setEditingText('');
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setConfirmOpen(false);
    }
  }

  function handleConfirmDownload() {
    const html = buildTodoHtmlDocument({
      title,
      description,
      deadline,
      tasks,
      assumedItems,
      storageId: title,
    });
    triggerHtmlDownload(buildExportFilename(title), html);
    setConfirmOpen(false);
  }

  const completedCount = tasks.filter((task) => task.done).length;

  return (
    <div className="todo-page">
      <div className="screen-top-nav-row">
        {isDisabled ? (
          <button className="btn-subtle" onClick={onBackToAnalysis} type="button">
            <ArrowLeftIcon />
            <span>Analysis</span>
          </button>
        ) : (
          <button className="btn-subtle" onClick={onViewDetails} type="button">
            <ArrowLeftIcon />
            <span>Details</span>
          </button>
        )}
      </div>

      <div className="screen-header-row">
        <div>
          <h1 className="page-title">Project TODO</h1>
          <p className="page-subtitle">
            {isDisabled
              ? 'Finish settling the remaining questions to unlock your checklist.'
              : 'Check off confirmed tasks as you work, then download an offline copy.'}
          </p>
        </div>
        {!isDisabled && (
          <span className="quiet-text tabular-nums">
            {completedCount} of {tasks.length} done
          </span>
        )}
      </div>

      {isDisabled ? (
        <section className="panel todo-disabled-panel" aria-labelledby="todo-locked-heading">
          <h2 id="todo-locked-heading" className="panel-title">TODO locked</h2>
          {!deadlineConfirmed && timelineQuestion ? (
            <div className="deadline-confirm-control">
              {timelineQuestion.options.map((option) => (
                <button
                  aria-pressed={timelineDraftAnswer === option}
                  className={`btn btn-option${timelineDraftAnswer === option ? ' is-selected' : ''}`}
                  key={option}
                  onClick={() => onSelectDeadline?.(timelineQuestion.id, option)}
                  type="button"
                >
                  {timelineDraftAnswer === option ? <CheckIcon /> : <CircleIcon />}
                  <span>{option}</span>
                </button>
              ))}
              {timelineQuestion.suggestedDate && (
                <button
                  aria-pressed={timelineDraftAnswer === timelineQuestion.suggestedDate}
                  className={`btn btn-option${timelineDraftAnswer === timelineQuestion.suggestedDate ? ' is-selected' : ''}`}
                  onClick={() => onSelectDeadline?.(timelineQuestion.id, timelineQuestion.suggestedDate!)}
                  type="button"
                >
                  {timelineDraftAnswer === timelineQuestion.suggestedDate ? <CheckIcon /> : <CircleIcon />}
                  <span>
                    Assumed from &ldquo;{timelineQuestion.suggestedDateLabel}&rdquo;: {timelineQuestion.suggestedDate} (confirm with client)
                  </span>
                </button>
              )}
              <label className="field-label" htmlFor="todo-deadline-date">
                Or enter a target date
              </label>
              <input
                id="todo-deadline-date"
                className="text-field date-field"
                onChange={(event) => onSelectDeadline?.(timelineQuestion.id, event.target.value)}
                type="date"
                value={/^\d{4}-\d{2}-\d{2}$/.test(timelineDraftAnswer) ? timelineDraftAnswer : ''}
              />
              {timelineDraftAnswer &&
                !timelineDraftAnswer.toLowerCase().includes('not sure') &&
                !hasConfirmedDateOrDuration(timelineDraftAnswer) && (
                  <p className="quiet-text deadline-hint">
                    Enter a specific date or duration (e.g. 2 weeks or 2026-12-20).
                  </p>
                )}
              <button
                className="btn btn-secondary"
                disabled={
                  !timelineDraftAnswer ||
                  timelineDraftAnswer.toLowerCase().includes('not sure') ||
                  !hasConfirmedDateOrDuration(timelineDraftAnswer)
                }
                onClick={() => onConfirmDeadline?.(timelineQuestion, timelineDraftAnswer)}
                type="button"
              >
                <CheckIcon />
                <span>Confirm deadline</span>
              </button>
            </div>
          ) : (
            <>
              <p className="quiet-text">{disabledReason}</p>
              <div className="todo-locked-actions">
                <button className="btn btn-secondary" onClick={onBackToAnalysis} type="button">
                  <ArrowLeftIcon />
                  <span>Return to Analysis</span>
                </button>
              </div>
            </>
          )}
        </section>
      ) : (
        <div className="details-stack">
          <div className="two-col-grid todo-summary-grid">
            <section className="panel" aria-labelledby="todo-deadline-heading">
              <h2 id="todo-deadline-heading" className="panel-title">Deadline</h2>
              <p className="todo-deadline-text" lang={isMostlyDevanagari(deadline) ? 'hi' : undefined}>{deadline}</p>
            </section>

            <section className="panel" aria-labelledby="todo-desc-heading">
              <h2 id="todo-desc-heading" className="panel-title">Project description</h2>
              <p className="detail-description-text" lang={isMostlyDevanagari(description) ? 'hi' : undefined}>{description}</p>
            </section>
          </div>

          <section className="panel" aria-labelledby="todo-tasks-heading">
            <div className="panel-header-row">
              <div>
                <h2 id="todo-tasks-heading" className="panel-title">Confirmed tasks</h2>
                <p className="panel-hint">
                  Generated from confirmed items only. Check, edit, add, remove, or reorder tasks.
                </p>
              </div>
            </div>

            <form className="todo-add-form" onSubmit={handleAddSubmit}>
              <label className="sr-only" htmlFor="new-todo-task">
                Add a task
              </label>
              <input
                id="new-todo-task"
                className="text-field todo-add-input"
                onChange={(event) => setNewTaskText(event.target.value)}
                placeholder="Add a task"
                type="text"
                value={newTaskText}
              />
              <button
                className="btn btn-secondary"
                disabled={!newTaskText.trim()}
                type="submit"
              >
                <PlusIcon />
                <span>Add task</span>
              </button>
            </form>

            {tasks.length > 0 ? (
              <ul className="todo-list">
                {tasks.map((task, index) => {
                  const isEditing = editingId === task.id;
                  return (
                    <li
                      className={`todo-row${task.done ? ' is-done' : ''}`}
                      key={task.id}
                    >
                      {isEditing ? (
                        <div className="todo-edit-row">
                          <label className="sr-only" htmlFor={`edit-task-${task.id}`}>
                            Edit task text
                          </label>
                          <input
                            id={`edit-task-${task.id}`}
                            className="text-field todo-edit-input"
                            onChange={(event) => setEditingText(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                saveEdit(task.id);
                              } else if (event.key === 'Escape') {
                                event.preventDefault();
                                cancelEdit();
                              }
                            }}
                            type="text"
                            value={editingText}
                          />
                          <div className="todo-row-actions">
                            <button
                              className="btn btn-secondary btn-confirm-ready"
                              disabled={!editingText.trim()}
                              onClick={() => saveEdit(task.id)}
                              type="button"
                            >
                              <CheckIcon />
                              <span>Save</span>
                            </button>
                            <button
                              className="btn btn-secondary"
                              onClick={cancelEdit}
                              type="button"
                            >
                              <XIcon />
                              <span>Cancel</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="todo-view-row">
                          <label className="todo-checkbox-label" htmlFor={`todo-check-${task.id}`}>
                            <input
                              checked={task.done}
                              id={`todo-check-${task.id}`}
                              onChange={() => onToggleTask(task.id)}
                              type="checkbox"
                            />
                            <span
                              className="todo-task-text"
                              lang={isMostlyDevanagari(task.text) ? 'hi' : undefined}
                            >
                              {task.text}
                            </span>
                          </label>

                          <div className="todo-row-actions">
                            <button
                              aria-label={`Edit ${task.text}`}
                              className="btn btn-secondary btn-compact"
                              onClick={() => startEditing(task)}
                              type="button"
                            >
                              <EditIcon />
                              <span>Edit</span>
                            </button>
                            <button
                              aria-label={`Move ${task.text} up`}
                              className="btn btn-secondary btn-compact"
                              disabled={index === 0}
                              onClick={() => onMoveTask(index, -1)}
                              type="button"
                            >
                              <ChevronUpIcon />
                              <span>Up</span>
                            </button>
                            <button
                              aria-label={`Move ${task.text} down`}
                              className="btn btn-secondary btn-compact"
                              disabled={index === tasks.length - 1}
                              onClick={() => onMoveTask(index, 1)}
                              type="button"
                            >
                              <ChevronDownIcon />
                              <span>Down</span>
                            </button>
                            <button
                              aria-label={`Remove ${task.text}`}
                              className="btn btn-secondary btn-danger btn-compact"
                              onClick={() => onRemoveTask(task.id)}
                              type="button"
                            >
                              <TrashIcon />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="quiet-text">No tasks yet. Add one above.</p>
            )}
          </section>

          {assumedItems.length > 0 && (
            <section className="panel" aria-labelledby="todo-assumed-heading">
              <h2 id="todo-assumed-heading" className="panel-title">Assumed</h2>
              <p className="panel-hint">
                Listed separately from confirmed tasks until the client confirms them.
              </p>
              <ul className="detail-list assumed-list">
                {assumedItems.map((item) => (
                  <li className="assumed-item-row" key={item.id}>
                    <div className="assumed-item-text">
                      <Tooltip content="A working assumption used until the client confirms it.">
                        <span className="assumed-tag" tabIndex={0}>Assumed</span>
                      </Tooltip>{' '}
                      <span>{item.title}: {item.value}</span>
                    </div>
                    {onUndoAssumption && (
                      <button
                        aria-label={`Undo assumption: ${item.title}`}
                        className="btn btn-secondary btn-compact"
                        onClick={() => onUndoAssumption(item.id)}
                        type="button"
                      >
                        <UndoIcon />
                        <span>Undo</span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="todo-privacy-notice" role="note">
            Before downloading: this file contains real names and numbers from this browser.
          </div>
        </div>
      )}

      <div className="floating-cta-wrap">
        <button
          className="btn btn-primary floating-cta"
          disabled={isDisabled}
          onClick={() => setConfirmOpen(true)}
          ref={downloadButtonRef}
          type="button"
        >
          <DownloadIcon />
          <span>Download</span>
        </button>
      </div>

      <dialog
        aria-labelledby="download-dialog-heading"
        aria-modal="true"
        className="reply-modal"
        onCancel={(event) => {
          event.preventDefault();
          setConfirmOpen(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            setConfirmOpen(false);
          }
        }}
        onKeyDown={handleDialogKeyDown}
        ref={downloadDialogRef}
      >
        <div className="panel-header-row">
          <h2 id="download-dialog-heading" className="panel-title">Download offline TODO</h2>
          <button
            className="btn btn-secondary"
            onClick={() => setConfirmOpen(false)}
            type="button"
          >
            <XIcon />
            <span>Close</span>
          </button>
        </div>

        <p className="signout-prompt-text">
          This file contains real names and numbers from this browser. Only save or share it where those details belong.
        </p>

        <div className="modal-actions">
          <button
            className="btn btn-primary"
            data-default-focus="true"
            onClick={handleConfirmDownload}
            type="button"
          >
            <DownloadIcon />
            <span>Download HTML</span>
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => setConfirmOpen(false)}
            type="button"
          >
            <XIcon />
            <span>Cancel</span>
          </button>
        </div>
      </dialog>
    </div>
  );
}

function pendingQuestionsWord(count: number): string {
  return count === 1 ? 'question is' : 'questions are';
}
