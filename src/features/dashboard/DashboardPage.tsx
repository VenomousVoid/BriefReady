import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBrief } from '../../context/BriefContext';
import { restore } from '../dhruv/privacyAdapter';
import {
  buildDashboardBriefSummary,
  buildProjectDescription,
  getAssumedItems,
  getConfirmedDeadline,
  getPendingQuestions,
  hasConfirmedDeadline,
  syncTodoTasks,
  type TodoTask,
} from '../../lib/brief/buildPlan';
import {
  buildExportFilename,
  buildTodoHtmlDocument,
  triggerHtmlDownload,
} from '../../lib/brief/exportTodoHtml';
import {
  findMissingTokens,
  type SavedBriefRecord,
} from '../../lib/briefs/briefPayload';
import { deleteUserBrief, listUserBriefs } from '../../lib/briefs/briefRepository';
import { loadBriefTokenMap } from '../../lib/briefs/tokenMapStorage';
import {
  ArrowRightIcon,
  CheckIcon,
  DownloadIcon,
  FileTextIcon,
  MoreHorizontalIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
  XIcon,
} from '../app/Icons';
import { SiteHeader } from '../app/SiteHeader';
import { useToast } from '../app/Toast';

function formatDateLabel(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Saved';
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function restoreAuditItems(
  items: SavedBriefRecord['audit_items'],
  tokenMap: Record<string, string>,
) {
  return (items ?? []).map((item) => ({
    ...item,
    title: restore(item.title, tokenMap),
    value: item.value === undefined ? undefined : restore(item.value, tokenMap),
    quote: item.quote === undefined ? undefined : restore(item.quote, tokenMap),
  }));
}

function restoreSavedTodoTasks(
  tasks: SavedBriefRecord['todo_tasks'],
  tokenMap: Record<string, string>,
): TodoTask[] | null {
  if (!Array.isArray(tasks)) return null;
  return tasks.map((task) => ({
    id: task.id,
    ...(task.sourceItemId ? { sourceItemId: task.sourceItemId } : {}),
    text: restore(task.text, tokenMap),
    done: Boolean(task.done),
  }));
}

interface DownloadCandidate {
  brief: SavedBriefRecord;
  displayTitle: string;
  tokenMap: Record<string, string>;
}

export function DashboardListView({
  briefs,
  loading,
  error,
  confirmDeleteId,
  deletingId,
  userId,
  initialSearchQuery = '',
  initialSortOrder = 'newest',
  defaultOpenMenuId = null,
  onRetry,
  onNewBrief,
  onDetails,
  onContinue,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  briefs: SavedBriefRecord[];
  loading: boolean;
  error: string;
  confirmDeleteId: string | null;
  deletingId: string | null;
  userId: string;
  initialSearchQuery?: string;
  initialSortOrder?: 'newest' | 'oldest';
  defaultOpenMenuId?: string | null;
  onRetry: () => void;
  onNewBrief: () => void;
  onDetails?: (brief: SavedBriefRecord, hasPending: boolean) => void;
  onContinue: (brief: SavedBriefRecord) => void;
  onRequestDelete: (briefId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (briefId: string) => void;
}) {
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>(initialSortOrder);
  const [openMenuId, setOpenMenuId] = useState<string | null>(defaultOpenMenuId);
  const [downloadCandidate, setDownloadCandidate] = useState<DownloadCandidate | null>(null);

  const listContainerRef = useRef<HTMLUListElement>(null);
  const downloadDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!openMenuId) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      const openWrap = listContainerRef.current?.querySelector(
        `[data-menu-wrap="${openMenuId}"]`,
      );
      if (openWrap && !openWrap.contains(target)) {
        setOpenMenuId(null);
      }
    }

    function handleDocumentKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenMenuId(null);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleDocumentKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleDocumentKey);
    };
  }, [openMenuId]);

  useEffect(() => {
    const dialog = downloadDialogRef.current;
    if (!dialog) return;

    if (downloadCandidate && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLButtonElement>('[data-default-focus="true"]')?.focus();
    } else if (!downloadCandidate && dialog.open) {
      dialog.close();
    }
  }, [downloadCandidate]);

  const enrichedBriefs = useMemo(() => {
    return briefs.map((brief) => {
      const localMap = loadBriefTokenMap(userId, brief.id);
      const tokenMap = localMap ?? {};
      const displayTitle = restore(brief.title, tokenMap);
      const summary = buildDashboardBriefSummary(
        brief.project_type,
        brief.audit_items ?? [],
        brief.extract_response,
        tokenMap,
        restore,
      );
      const missingValues = findMissingTokens(brief, tokenMap).length > 0;
      const pendingQuestions = getPendingQuestions(brief.questions ?? [], brief.audit_items ?? []);
      const deadlineConfirmed = hasConfirmedDeadline(brief.audit_items ?? []);
      const hasPending = pendingQuestions.length > 0 || !deadlineConfirmed;

      return {
        brief,
        tokenMap,
        displayTitle,
        summary,
        missingValues,
        hasPending,
        searchText: [
          displayTitle,
          summary.projectTypeLabel,
          summary.featuresSummary,
          summary.deadlineLabel,
        ]
          .join(' ')
          .toLowerCase(),
      };
    });
  }, [briefs, userId]);

  const visibleBriefs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? enrichedBriefs.filter((entry) => entry.searchText.includes(query))
      : enrichedBriefs;

    return [...filtered].sort((a, b) => {
      const aTime = Date.parse(a.brief.created_at) || 0;
      const bTime = Date.parse(b.brief.created_at) || 0;
      return sortOrder === 'oldest' ? aTime - bTime : bTime - aTime;
    });
  }, [enrichedBriefs, searchQuery, sortOrder]);

  function handleConfirmDownload() {
    if (!downloadCandidate) return;
    const { brief, displayTitle, tokenMap } = downloadCandidate;
    const restoredItems = restoreAuditItems(brief.audit_items, tokenMap);
    const restoredSavedTasks = restoreSavedTodoTasks(brief.todo_tasks, tokenMap);
    const tasks = syncTodoTasks(
      restoredSavedTasks,
      restoredItems,
      brief.dismissed_todo_source_ids ?? [],
    );
    const description = buildProjectDescription(brief.project_type, restoredItems);
    const deadline = getConfirmedDeadline(restoredItems);
    const assumedItems = getAssumedItems(restoredItems);

    const html = buildTodoHtmlDocument({
      title: displayTitle,
      description,
      deadline,
      tasks,
      assumedItems,
      storageId: displayTitle,
    });
    triggerHtmlDownload(buildExportFilename(displayTitle), html);
    setDownloadCandidate(null);
  }

  function handleDownloadDialogKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setDownloadCandidate(null);
    }
  }

  return (
    <main className="main-content">
      <div className="screen-header-row dashboard-header">
        <div>
          <h1 className="page-title">Saved briefs</h1>
          <p className="page-subtitle">
            Open a brief to keep reviewing questions or download its TODO list. Only masked briefs are stored in your account.
          </p>
        </div>
      </div>

      <section className="panel" aria-labelledby="saved-briefs-heading">
        <div className="panel-header-row">
          <h2 id="saved-briefs-heading" className="panel-title">Your briefs</h2>
        </div>

        {!loading && !error && briefs.length > 0 && (
          <div className="dashboard-controls">
            <div className="dashboard-search-wrap">
              <label className="sr-only" htmlFor="dashboard-search">
                Search saved briefs
              </label>
              <span className="dashboard-search-icon" aria-hidden="true">
                <SearchIcon />
              </span>
              <input
                id="dashboard-search"
                className="text-field dashboard-search-input"
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search by name, type, features, or deadline"
                type="search"
                value={searchQuery}
              />
            </div>

            <div className="dashboard-sort-wrap">
              <label className="dashboard-sort-label" htmlFor="dashboard-sort">
                Sort by created
              </label>
              <select
                id="dashboard-sort"
                className="text-field dashboard-sort-select"
                onChange={(event) =>
                  setSortOrder(event.target.value === 'oldest' ? 'oldest' : 'newest')
                }
                value={sortOrder}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>
          </div>
        )}

        {loading && (
          <div className="loading-box dashboard-state" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Loading saved briefs…</span>
          </div>
        )}

        {!loading && error && (
          <div className="error-box dashboard-state" role="alert">
            <p className="error-title">Could not load saved briefs</p>
            <p>{error}</p>
            <div className="error-actions">
              <button className="btn btn-secondary" onClick={onRetry} type="button">
                <RefreshIcon />
                <span>Retry</span>
              </button>
            </div>
          </div>
        )}

        {!loading && !error && briefs.length === 0 && (
          <div className="dashboard-empty">
            <p className="empty-state-title">No saved briefs yet</p>
            <p className="quiet-text">
              Paste a client message to analyze and save your first brief.
            </p>
            <button className="btn btn-secondary" onClick={onNewBrief} type="button">
              <PlusIcon />
              <span>Create your first brief</span>
            </button>
          </div>
        )}

        {!loading && !error && briefs.length > 0 && visibleBriefs.length === 0 && (
          <div className="dashboard-empty">
            <p className="quiet-text">No saved briefs match “{searchQuery.trim()}”.</p>
            <button
              className="btn btn-secondary"
              onClick={() => setSearchQuery('')}
              type="button"
            >
              <XIcon />
              <span>Clear search</span>
            </button>
          </div>
        )}

        {!loading && !error && visibleBriefs.length > 0 && (
          <ul className="dashboard-list" ref={listContainerRef}>
            {visibleBriefs.map((entry) => {
              const { brief, tokenMap, displayTitle, summary, missingValues, hasPending } = entry;
              const isConfirming = confirmDeleteId === brief.id;
              const isDeleting = deletingId === brief.id;
              const isMenuOpen = openMenuId === brief.id;

              return (
                <li className="dashboard-row" key={brief.id}>
                  <div className="dashboard-row-info">
                    <h3 className="dashboard-row-title">{displayTitle}</h3>
                    <p className="dashboard-row-subtitle">{summary.subtitle}</p>
                    <p className="dashboard-row-meta">
                      <span className="tabular-nums">Created {formatDateLabel(brief.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Updated {formatDateLabel(brief.updated_at)}</span>
                      {missingValues && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Hidden values not in this browser</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="dashboard-row-actions">
                    {isConfirming ? (
                      <>
                        <span className="quiet-text">Delete this brief?</span>
                        <button
                          className="btn btn-secondary btn-danger"
                          disabled={isDeleting}
                          onClick={() => onConfirmDelete(brief.id)}
                          type="button"
                        >
                          <CheckIcon />
                          <span>{isDeleting ? 'Deleting…' : 'Confirm delete'}</span>
                        </button>
                        <button
                          className="btn btn-secondary"
                          disabled={isDeleting}
                          onClick={onCancelDelete}
                          type="button"
                        >
                          <XIcon />
                          <span>Cancel</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="btn btn-secondary"
                          onClick={() => {
                            if (onDetails) {
                              onDetails(brief, hasPending);
                            } else {
                              onContinue(brief);
                            }
                          }}
                          type="button"
                        >
                          <FileTextIcon />
                          <span>Details</span>
                        </button>
                        <button
                          className="btn btn-secondary"
                          disabled={hasPending}
                          onClick={() => setDownloadCandidate({ brief, displayTitle, tokenMap })}
                          title={
                            hasPending
                              ? 'Disabled while questions or deadline are pending'
                              : 'Download offline HTML TODO'
                          }
                          type="button"
                        >
                          <DownloadIcon />
                          <span>Download</span>
                        </button>
                        <div className="row-menu-wrap" data-menu-wrap={brief.id}>
                          <button
                            aria-expanded={isMenuOpen}
                            aria-haspopup="menu"
                            aria-label={`More actions for ${displayTitle}`}
                            className="btn btn-secondary btn-icon-only"
                            onClick={() =>
                              setOpenMenuId((current) => (current === brief.id ? null : brief.id))
                            }
                            type="button"
                          >
                            <MoreHorizontalIcon />
                          </button>

                          {isMenuOpen && (
                            <div className="row-menu" role="menu">
                              <button
                                className="btn-subtle row-menu-item"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onContinue(brief);
                                }}
                                role="menuitem"
                                type="button"
                              >
                                <ArrowRightIcon />
                                <span>Continue</span>
                              </button>
                              <button
                                className="btn-subtle row-menu-item row-menu-item-danger"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onRequestDelete(brief.id);
                                }}
                                role="menuitem"
                                type="button"
                              >
                                <TrashIcon />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="floating-cta-wrap">
        <button className="btn btn-primary floating-cta" onClick={onNewBrief} type="button">
          <PlusIcon />
          <span>New brief</span>
        </button>
      </div>

      <dialog
        aria-labelledby="dashboard-download-heading"
        aria-modal="true"
        className="reply-modal"
        onCancel={(event) => {
          event.preventDefault();
          setDownloadCandidate(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            setDownloadCandidate(null);
          }
        }}
        onKeyDown={handleDownloadDialogKeyDown}
        ref={downloadDialogRef}
      >
        <div className="panel-header-row">
          <h2 id="dashboard-download-heading" className="panel-title">Download offline TODO</h2>
          <button
            className="btn btn-secondary"
            onClick={() => setDownloadCandidate(null)}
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
            onClick={() => setDownloadCandidate(null)}
            type="button"
          >
            <XIcon />
            <span>Cancel</span>
          </button>
        </div>
      </dialog>
    </main>
  );
}

export default function DashboardPage() {
  const { isConfigured, loading: authLoading, user } = useAuth();
  const { activeBriefId, resetWorkspace, loadSavedBrief } = useBrief();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [briefs, setBriefs] = useState<SavedBriefRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadBriefs = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const rows = await listUserBriefs(user.id);
      setBriefs(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load saved briefs.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadBriefs();
  }, [authLoading, user, loadBriefs]);

  if (!isConfigured) {
    return <Navigate replace to="/" />;
  }

  if (authLoading) {
    return (
      <div className="app-shell">
        <SiteHeader />
        <main className="main-content">
          <div className="loading-box" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Checking session…</span>
          </div>
        </main>
      </div>
    );
  }

  if (!user) {
    return <Navigate replace to="/" />;
  }

  function handleNewBrief() {
    resetWorkspace();
    navigate('/');
  }

  function handleDetails(brief: SavedBriefRecord, hasPending: boolean) {
    const localMap = loadBriefTokenMap(user!.id, brief.id);
    loadSavedBrief(brief, localMap, hasPending ? 'review' : 'details');
    navigate('/');
  }

  function handleContinue(brief: SavedBriefRecord) {
    const localMap = loadBriefTokenMap(user!.id, brief.id);
    loadSavedBrief(brief, localMap, 'review');
    navigate('/');
  }

  async function handleConfirmDelete(briefId: string) {
    if (!user) return;
    setDeletingId(briefId);
    setError('');
    try {
      await deleteUserBrief(user.id, briefId);
      setBriefs((current) => current.filter((item) => item.id !== briefId));
      setConfirmDeleteId(null);
      if (activeBriefId === briefId) {
        resetWorkspace();
      }
      showToast('Brief deleted', 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete brief.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="app-shell">
      <SiteHeader />
      <DashboardListView
        briefs={briefs}
        confirmDeleteId={confirmDeleteId}
        deletingId={deletingId}
        error={error}
        loading={loading}
        onCancelDelete={() => setConfirmDeleteId(null)}
        onConfirmDelete={(briefId) => {
          void handleConfirmDelete(briefId);
        }}
        onContinue={handleContinue}
        onDetails={handleDetails}
        onNewBrief={handleNewBrief}
        onRequestDelete={setConfirmDeleteId}
        onRetry={() => {
          void loadBriefs();
        }}
        userId={user.id}
      />
    </div>
  );
}
