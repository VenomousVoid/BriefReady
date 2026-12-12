import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBrief } from '../../context/BriefContext';
import { restore } from '../dhruv/privacyAdapter';
import {
  findMissingTokens,
  type SavedBriefRecord,
} from '../../lib/briefs/briefPayload';
import { deleteUserBrief, listUserBriefs } from '../../lib/briefs/briefRepository';
import { loadBriefTokenMap } from '../../lib/briefs/tokenMapStorage';
import type { ProjectType } from '../../types';
import { SiteHeader } from '../app/SiteHeader';

const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  website: 'Website',
  app: 'App',
  logo: 'Logo',
  generic: 'General',
};

function formatUpdatedDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Saved';
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function DashboardListView({
  briefs,
  loading,
  error,
  confirmDeleteId,
  deletingId,
  userId,
  onRetry,
  onNewBrief,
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
  onRetry: () => void;
  onNewBrief: () => void;
  onContinue: (brief: SavedBriefRecord) => void;
  onRequestDelete: (briefId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (briefId: string) => void;
}) {
  return (
    <main className="main-content">
      <div className="screen-header-row dashboard-header">
        <div>
          <h1 className="page-title">Saved briefs</h1>
          <p className="page-subtitle">
            Only masked briefs are stored in your account. Hidden values stay in this browser.
          </p>
        </div>
        <button className="btn btn-primary" onClick={onNewBrief} type="button">
          New brief
        </button>
      </div>

      <section className="panel" aria-labelledby="saved-briefs-heading">
        <h2 id="saved-briefs-heading" className="panel-title">Your briefs</h2>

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
                Retry
              </button>
            </div>
          </div>
        )}

        {!loading && !error && briefs.length === 0 && (
          <div className="dashboard-empty">
            <p className="quiet-text">No saved briefs yet.</p>
            <button className="btn btn-secondary" onClick={onNewBrief} type="button">
              New brief
            </button>
          </div>
        )}

        {!loading && !error && briefs.length > 0 && (
          <ul className="dashboard-list">
            {briefs.map((brief) => {
              const localMap = loadBriefTokenMap(userId, brief.id);
              const tokenMap = localMap ?? {};
              const displayTitle = restore(brief.title, tokenMap);
              const missingValues = findMissingTokens(brief, tokenMap).length > 0;
              const isConfirming = confirmDeleteId === brief.id;
              const isDeleting = deletingId === brief.id;

              return (
                <li className="dashboard-row" key={brief.id}>
                  <div className="dashboard-row-info">
                    <h3 className="dashboard-row-title">{displayTitle}</h3>
                    <p className="dashboard-row-meta">
                      <span>{PROJECT_TYPE_LABELS[brief.project_type] ?? 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Updated {formatUpdatedDate(brief.updated_at)}</span>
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
                          {isDeleting ? 'Deleting…' : 'Confirm delete'}
                        </button>
                        <button
                          className="btn btn-secondary"
                          disabled={isDeleting}
                          onClick={onCancelDelete}
                          type="button"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="btn btn-secondary"
                          onClick={() => onContinue(brief)}
                          type="button"
                        >
                          Continue
                        </button>
                        <button
                          className="btn btn-secondary btn-danger"
                          onClick={() => onRequestDelete(brief.id)}
                          type="button"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function DashboardPage() {
  const { isConfigured, loading: authLoading, user } = useAuth();
  const { activeBriefId, resetWorkspace, loadSavedBrief } = useBrief();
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

  function handleContinue(brief: SavedBriefRecord) {
    const localMap = loadBriefTokenMap(user!.id, brief.id);
    loadSavedBrief(brief, localMap);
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
