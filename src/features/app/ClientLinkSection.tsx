import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../../context/AuthContext';
import { getOpenQuestions } from '../../lib/brief/buildPlan';
import type { AuditItem, Question } from '../../types';
import type { ShareQuestion, ClientAnswer } from '../../types/contracts';
import { CheckIcon, LinkIcon, RefreshIcon, XIcon } from './Icons';

interface ClientLinkSectionProps {
  briefId: string | null;
  questions: Question[];
  auditItems: AuditItem[];
  onMergeAnswers: (linkId: string, answers: ClientAnswer[], storedQuestions: ShareQuestion[]) => Promise<void>;
}

type LinkState =
  | { type: 'idle' }
  | { type: 'creating' }
  | { type: 'created'; token: string; linkId: string; expiresAt: string }
  | { type: 'checking' }
  | { type: 'active'; linkId: string; expiresAt: string }
  | { type: 'expired'; linkId: string }
  | { type: 'revoked'; linkId: string }
  | { type: 'submitted'; linkId: string; expiresAt: string }
  | { type: 'merged'; linkId: string }
  | { type: 'error'; message: string };

type Operation = 'extend' | 'revoke' | 'merge' | null;

export function ClientLinkSection({
  briefId,
  questions,
  auditItems,
  onMergeAnswers,
}: ClientLinkSectionProps) {
  const { user, loading: authLoading } = useAuth();
  const [state, setState] = useState<LinkState>({ type: 'idle' });
  const [operating, setOperating] = useState<Operation>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);

  // Use the same function as the UI: only truly open questions
  const openQuestions = getOpenQuestions(questions, auditItems);

  useEffect(() => {
    if (!supabase || !user) {
      setSessionToken(null);
      return;
    }
    
    void (async () => {
      const { data } = await supabase.auth.getSession();
      setSessionToken(data?.session?.access_token ?? null);
    })();
  }, [user]);

  useEffect(() => {
    if (!user || !briefId || !sessionToken) return;
    void checkLinkStatus();
  }, [briefId, user, sessionToken]);

  async function checkLinkStatus() {
    if (!briefId || !sessionToken) return;

    setState({ type: 'checking' });
    try {
      const response = await fetch('/api/client-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ action: 'status', briefId }),
      });

      if (!response.ok) {
        setState({ type: 'idle' });
        return;
      }

      const data = await response.json() as {
        state: 'active' | 'expired' | 'revoked' | 'submitted' | 'merged' | null;
        linkId?: string;
        expiresAt?: string;
      };

      if (!data.state || !data.linkId) {
        setState({ type: 'idle' });
        return;
      }

      switch (data.state) {
        case 'active':
          setState({ type: 'active', linkId: data.linkId, expiresAt: data.expiresAt ?? '' });
          break;
        case 'expired':
          setState({ type: 'expired', linkId: data.linkId });
          break;
        case 'revoked':
          setState({ type: 'revoked', linkId: data.linkId });
          break;
        case 'submitted':
          setState({ type: 'submitted', linkId: data.linkId, expiresAt: data.expiresAt ?? '' });
          break;
        case 'merged':
          setState({ type: 'merged', linkId: data.linkId });
          break;
        default:
          setState({ type: 'idle' });
      }
    } catch (error) {
      console.error('Link status check failed:', error);
      setState({ type: 'idle' });
    }
  }

  async function createLink() {
    if (!briefId || !sessionToken || openQuestions.length === 0) return;

    // Revoke any existing active link first
    if (state.type === 'active' && state.linkId) {
      await revokeLink(state.linkId);
    }

    setState({ type: 'creating' });
    try {
      // Snapshot the MASKED questions (stable ids, text, options)
      const shareQuestions: ShareQuestion[] = openQuestions.map((q) => ({
        id: q.id, // Stable: uses item.id from audit or 'timeline'
        text: q.text, // Already masked
        options: [
          ...q.options.map((opt) => ({ id: opt, label: opt })), // Already masked options
          { id: 'other', label: 'Other' },
          { id: 'not-sure', label: 'Not sure' },
        ],
      }));

      console.log('[ClientLinkSection] Creating link with briefId:', briefId);

      const response = await fetch('/api/client-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          action: 'create',
          briefId,
          questions: shareQuestions,
        }),
      });

      if (!response.ok) {
        let errorCode = 'UNKNOWN';
        let errorMessage = `Could not create link (status ${response.status})`;

        try {
          const errorData = await response.json();
          if (errorData?.error?.code) {
            errorCode = errorData.error.code;
            if (errorCode === 'BRIEF_NOT_FOUND') {
              errorMessage = `Could not create link (brief_not_found, ${response.status})`;
            } else if (errorCode === 'FORBIDDEN') {
              errorMessage = 'You do not have permission to create a link for this brief.';
            } else if (errorCode === 'UNAUTHORIZED') {
              errorMessage = `Could not create link (unauthorized, ${response.status})`;
            } else if (errorCode === 'DB_ERROR') {
              errorMessage = `Could not create link (db_error, ${response.status})`;
            } else if (errorCode === 'MISSING_ENV') {
              errorMessage = `Could not create link (missing_env, ${response.status})`;
            } else {
              errorMessage = `Could not create link (${errorCode.toLowerCase()}, ${response.status})`;
            }
          }
        } catch {
          errorMessage = `Server returned a non-JSON response (status ${response.status})`;
        }

        setState({
          type: 'error',
          message: errorMessage,
        });
        return;
      }

      const data = await response.json() as {
        token: string;
        linkId: string;
        expiresAt: string;
      };

      setState({
        type: 'created',
        token: data.token,
        linkId: data.linkId,
        expiresAt: data.expiresAt,
      });
    } catch (error) {
      console.error('Link creation failed:', error);
      setState({ type: 'error', message: 'Network error. Please check your connection.' });
    }
  }

  async function extendLink(linkId: string) {
    if (!sessionToken) return;

    setOperating('extend');
    try {
      const response = await fetch('/api/client-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ action: 'extend', linkId }),
      });

      if (!response.ok) {
        setState({ type: 'error', message: 'Could not extend link.' });
        return;
      }

      const data = await response.json() as { expiresAt: string };
      setState({ type: 'active', linkId, expiresAt: data.expiresAt });
    } catch (error) {
      console.error('Link extension failed:', error);
      setState({ type: 'error', message: 'Network error.' });
    } finally {
      setOperating(null);
    }
  }

  async function revokeLink(linkId: string) {
    if (!sessionToken) return;

    setOperating('revoke');
    try {
      const response = await fetch('/api/client-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ action: 'revoke', linkId }),
      });

      if (!response.ok) {
        setState({ type: 'error', message: 'Could not revoke link.' });
        return;
      }

      setState({ type: 'revoked', linkId });
    } catch (error) {
      console.error('Link revocation failed:', error);
      setState({ type: 'error', message: 'Network error.' });
    } finally {
      setOperating(null);
    }
  }

  async function mergeAnswers(linkId: string) {
    if (!supabase || !user) return;

    setOperating('merge');
    try {
      const { data: link, error: fetchError } = await supabase
        .from('client_links')
        .select('answers, questions')
        .eq('id', linkId)
        .single();

      if (fetchError || !link || !link.answers) {
        setState({ type: 'error', message: 'Could not read answers.' });
        setOperating(null);
        return;
      }

      const clientAnswers = link.answers as ClientAnswer[];
      const storedQuestions = link.questions as ShareQuestion[];

      await onMergeAnswers(linkId, clientAnswers, storedQuestions);

      // After merge succeeds, mark as merged (onMergeAnswers already calls markMerged API)
      setState({ type: 'merged', linkId });
    } catch (error) {
      console.error('Answer merge failed:', error);
      setState({ type: 'error', message: 'Could not merge answers.' });
    } finally {
      setOperating(null);
    }
  }

  function copyLink(token: string) {
    const link = `${window.location.origin}/answer#${token}`;
    void navigator.clipboard.writeText(link);
  }

  function formatExpiry(expiresAt: string): string {
    const date = new Date(expiresAt);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

    if (diffHours < 1) return 'Expires in less than 1 hour';
    if (diffHours === 1) return 'Expires in 1 hour';
    if (diffHours < 24) return `Expires in ${diffHours} hours`;
    return `Expires ${date.toLocaleDateString()}`;
  }

  const canCreate = user && sessionToken && briefId && openQuestions.length > 0 && (state.type === 'idle' || state.type === 'expired' || state.type === 'revoked' || state.type === 'merged');
  
  let disabledReason = '';
  if (authLoading || (!user && !sessionToken)) {
    disabledReason = 'Checking sign-in...';
  } else if (!user) {
    disabledReason = 'Sign in to create a client link';
  } else if (!briefId) {
    disabledReason = 'Save the brief first';
  } else if (openQuestions.length === 0) {
    disabledReason = 'No open questions to send';
  }

  return (
    <div className="client-link-card">
      <h3 className="client-link-card-title">Client link</h3>

      {state.type === 'idle' && (
        <>
          <div className="client-link-actions">
            <button
              className="btn btn-secondary"
              disabled={!canCreate}
              onClick={() => void createLink()}
              type="button"
            >
              <LinkIcon />
              <span>Create client link</span>
            </button>
          </div>
          {disabledReason && <p className="quiet-text client-link-disabled-reason">{disabledReason}</p>}
        </>
      )}

      {state.type === 'creating' && (
        <div className="loading-box" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Creating link…</span>
        </div>
      )}

      {state.type === 'checking' && (
        <div className="loading-box" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Checking link status…</span>
        </div>
      )}

      {state.type === 'created' && (
        <>
          <p className="client-link-notice">
            <strong>Link created.</strong> This link is shown once. Copy and send it to your client. It expires in 24 hours.
          </p>
          <div className="client-link-url-wrap">
            <input
              className="text-field client-link-url-input"
              readOnly
              type="text"
              value={`${window.location.origin}/answer#${state.token}`}
            />
            <button
              className="btn btn-secondary"
              onClick={() => copyLink(state.token)}
              type="button"
            >
              Copy link
            </button>
          </div>
          <p className="quiet-text">{formatExpiry(state.expiresAt)}</p>
          <button
            className="btn btn-secondary btn-compact"
            onClick={() => setState({ type: 'active', linkId: state.linkId, expiresAt: state.expiresAt })}
            type="button"
          >
            <CheckIcon />
            <span>Done</span>
          </button>
        </>
      )}

      {state.type === 'active' && (
        <>
          <p className="client-link-status">
            <span className="client-link-badge client-link-badge-active">Active</span>
            <span className="quiet-text">{formatExpiry(state.expiresAt)}</span>
          </p>
          <div className="client-link-actions">
            <button
              className="btn btn-secondary btn-compact"
              disabled={operating !== null}
              onClick={() => void extendLink(state.linkId)}
              type="button"
            >
              <RefreshIcon />
              <span>{operating === 'extend' ? 'Extending…' : 'Extend 24h'}</span>
            </button>
            <button
              className="btn btn-secondary btn-compact"
              disabled={operating !== null}
              onClick={() => void revokeLink(state.linkId)}
              type="button"
            >
              <XIcon />
              <span>{operating === 'revoke' ? 'Revoking…' : 'Revoke'}</span>
            </button>
            <button
              className="btn btn-link"
              disabled={operating !== null}
              onClick={() => setState({ type: 'idle' })}
              type="button"
            >
              Create new link
            </button>
          </div>
        </>
      )}

      {state.type === 'expired' && (
        <>
          <p className="client-link-status">
            <span className="client-link-badge client-link-badge-expired">Expired</span>
          </p>
          <button
            className="btn btn-link"
            onClick={() => setState({ type: 'idle' })}
            type="button"
          >
            Create new link
          </button>
        </>
      )}

      {state.type === 'revoked' && (
        <>
          <p className="client-link-status">
            <span className="client-link-badge client-link-badge-revoked">Revoked</span>
          </p>
          <button
            className="btn btn-link"
            onClick={() => setState({ type: 'idle' })}
            type="button"
          >
            Create new link
          </button>
        </>
      )}

      {state.type === 'submitted' && (
        <>
          <p className="client-link-status">
            <span className="client-link-badge client-link-badge-submitted">Client answered</span>
            <span className="quiet-text">Ready to merge</span>
          </p>
          <div className="client-link-actions">
            <button
              className="btn btn-primary btn-compact"
              disabled={operating !== null}
              onClick={() => void mergeAnswers(state.linkId)}
              type="button"
            >
              <CheckIcon />
              <span>{operating === 'merge' ? 'Merging…' : 'Merge answers'}</span>
            </button>
          </div>
        </>
      )}

      {state.type === 'merged' && (
        <>
          <p className="client-link-status">
            <span className="client-link-badge client-link-badge-merged">Merged</span>
          </p>
          <button
            className="btn btn-link"
            onClick={() => setState({ type: 'idle' })}
            type="button"
          >
            Create new link
          </button>
        </>
      )}

      {state.type === 'error' && (
        <div className="error-box">
          <p className="error-title">Error</p>
          <p>{state.message}</p>
          <button
            className="btn btn-secondary"
            onClick={() => setState({ type: 'idle' })}
            type="button"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
