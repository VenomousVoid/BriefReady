import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../../context/AuthContext';
import { getOpenQuestions } from '../../lib/brief/buildPlan';
import { buildShareQuestions } from '../../lib/brief/shareQuestions';
import type { AuditItem, Question } from '../../types';
import type { ClientAnswer, ShareQuestion } from '../../types/contracts';
import {
  createClientLinkPoller,
  getClientLinkPollOutcome,
  type ClientLinkPollOutcome,
} from './clientLinkPolling';
import {
  CheckIcon,
  CopyIcon,
  LinkIcon,
  LogInIcon,
  RefreshIcon,
  ReplyIcon,
  XIcon,
} from './Icons';
import { useToast } from './Toast';
import { Tooltip } from './Tooltip';

const CLIENT_LINK_STORAGE_PREFIX = 'briefready:clientLinkUrl:';
const LINK_UNAVAILABLE_TEXT =
  'Link not available on this device. Create a new link to get a fresh one.';

function getClientLinkStorageKey(briefId: string): string {
  return `${CLIENT_LINK_STORAGE_PREFIX}${briefId}`;
}

function loadSavedLinkUrl(briefId: string | null): string | null {
  if (!briefId || typeof window === 'undefined') return null;
  try {
    const value = window.sessionStorage.getItem(getClientLinkStorageKey(briefId));
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function saveLinkUrl(briefId: string, url: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(getClientLinkStorageKey(briefId), url);
  } catch {
    // Ignore storage errors (private mode, quota exceeded, unavailable)
  }
}

function removeSavedLinkUrl(briefId: string | null): void {
  if (!briefId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getClientLinkStorageKey(briefId));
  } catch {
    // Ignore storage errors
  }
}

export type ClientLinkState =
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

export interface UseClientLinkOptions {
  briefId: string | null;
  questions: Question[];
  auditItems: AuditItem[];
  onMergeAnswers?: (
    linkId: string,
    answers: ClientAnswer[],
    storedQuestions: ShareQuestion[],
  ) => Promise<void>;
  onLinkFinished?: (linkId: string) => void;
}

export function formatActiveUntil(expiresAt: string): string {
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) {
    return 'Active';
  }
  const formatted = date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `Active until ${formatted}`;
}

export function getClientLinkStatusLabel(state: ClientLinkState): string {
  switch (state.type) {
    case 'idle':
      return 'Not created';
    case 'checking':
      return 'Checking status…';
    case 'creating':
      return 'Creating link…';
    case 'created':
    case 'active':
      return formatActiveUntil(state.expiresAt);
    case 'expired':
      return 'Expired';
    case 'revoked':
      return 'Revoked';
    case 'submitted':
      return 'Client answered';
    case 'merged':
      return 'Merged';
    case 'error':
      return 'Error';
  }
}

export function useClientLink({
  briefId,
  questions,
  auditItems,
  onMergeAnswers,
  onLinkFinished,
}: UseClientLinkOptions) {
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const [state, setState] = useState<ClientLinkState>({ type: 'idle' });
  const [operating, setOperating] = useState<Operation>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [savedLinkUrl, setSavedLinkUrl] = useState<string | null>(() => loadSavedLinkUrl(briefId));
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightActionRef = useRef(false);
  const pollerRef = useRef<ReturnType<typeof createClientLinkPoller> | null>(null);
  const mergedLinkIdsRef = useRef(new Set<string>());
  const onMergeAnswersRef = useRef(onMergeAnswers);
  const onLinkFinishedRef = useRef(onLinkFinished);
  onMergeAnswersRef.current = onMergeAnswers;
  onLinkFinishedRef.current = onLinkFinished;

  const openQuestions = getOpenQuestions(questions, auditItems);

  useEffect(() => {
    setSavedLinkUrl(loadSavedLinkUrl(briefId));
  }, [briefId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!supabase || !user) {
      setSessionToken(null);
      setState({ type: 'idle' });
      return;
    }

    let cancelled = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!cancelled) {
        setSessionToken(data?.session?.access_token ?? null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const requestLinkStatus = useCallback(async (): Promise<ClientLinkPollOutcome> => {
    if (!briefId || !sessionToken) return 'none';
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
        const outcome = getClientLinkPollOutcome(response.status);
        if (response.status === 429) return outcome;
        setState({
          type: 'error',
          message: 'Couldn\'t check link status',
        });
        return outcome;
      }

      const data = (await response.json()) as {
        state: 'active' | 'expired' | 'revoked' | 'submitted' | 'merged' | null;
        linkId?: string;
        expiresAt?: string;
      };
      const outcome = getClientLinkPollOutcome(response.status, data);
      const linkId = data.linkId;

      if (outcome === 'none' || !linkId) {
        setState({ type: 'idle' });
        return 'none';
      }

      if (outcome === 'active') {
        setState({ type: 'active', linkId, expiresAt: data.expiresAt ?? '' });
        return outcome;
      }
      if (typeof outcome === 'object') {
        setState({ type: 'submitted', linkId: outcome.linkId, expiresAt: data.expiresAt ?? '' });
        return outcome;
      }

      if (data.state === 'expired') setState({ type: 'expired', linkId });
      else if (data.state === 'revoked') setState({ type: 'revoked', linkId });
      else setState({ type: 'merged', linkId });
      onLinkFinishedRef.current?.(linkId);
      return 'terminal';
    } catch (error) {
      console.error('Link status check failed:', error);
      setState({
        type: 'error',
        message: 'Couldn\'t check link status',
      });
      return 'failed';
    }
  }, [briefId, sessionToken]);

  async function revokeLink(linkId: string): Promise<boolean> {
    if (!sessionToken || inFlightActionRef.current) return false;

    inFlightActionRef.current = true;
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
        setState({ type: 'error', message: 'Could not revoke link. Please try again.' });
        return false;
      }

      removeSavedLinkUrl(briefId);
      setSavedLinkUrl(null);
      setState({ type: 'revoked', linkId });
      showToast('Client link revoked', 'info');
      return true;
    } catch (error) {
      console.error('Link revocation failed:', error);
      setState({ type: 'error', message: 'Network error. Please check your connection and try again.' });
      return false;
    } finally {
      inFlightActionRef.current = false;
      setOperating(null);
    }
  }

  async function createLink() {
    if (!briefId || !sessionToken || openQuestions.length === 0 || inFlightActionRef.current) return;

    if (state.type === 'active' && state.linkId) {
      await revokeLink(state.linkId);
    }

    inFlightActionRef.current = true;
    setState({ type: 'creating' });
    setLinkCopied(false);
    try {
      const shareQuestions: ShareQuestion[] = buildShareQuestions(openQuestions);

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
        let errorMessage = `Could not create link (status ${response.status})`;
        try {
          const errorData = await response.json();
          if (errorData?.error?.code) {
            const errorCode = String(errorData.error.code);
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

        setState({ type: 'error', message: errorMessage });
        return;
      }

      const data = (await response.json()) as {
        token: string;
        linkId: string;
        expiresAt: string;
      };

      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const fullUrl = `${origin}/answer#${data.token}`;
      saveLinkUrl(briefId, fullUrl);
      setSavedLinkUrl(fullUrl);

      setState({
        type: 'created',
        token: data.token,
        linkId: data.linkId,
        expiresAt: data.expiresAt,
      });
      pollerRef.current?.resume();
      showToast('Client link created — copy and send it now');
    } catch (error) {
      console.error('Link creation failed:', error);
      setState({ type: 'error', message: 'Network error. Please check your connection and try again.' });
    } finally {
      inFlightActionRef.current = false;
    }
  }

  async function extendLink(linkId: string) {
    if (!sessionToken || inFlightActionRef.current) return;

    inFlightActionRef.current = true;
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
        setState({ type: 'error', message: 'Could not extend link. Please try again.' });
        return;
      }

      const data = (await response.json()) as { expiresAt: string };
      setState({ type: 'active', linkId, expiresAt: data.expiresAt });
      showToast('Client link extended by 24 hours');
    } catch (error) {
      console.error('Link extension failed:', error);
      setState({ type: 'error', message: 'Network error. Please check your connection and try again.' });
    } finally {
      inFlightActionRef.current = false;
      setOperating(null);
    }
  }

  const mergeAnswers = useCallback(async (linkId: string) => {
    if (mergedLinkIdsRef.current.has(linkId)) {
      setState({ type: 'merged', linkId });
      onLinkFinishedRef.current?.(linkId);
      return;
    }
    if (!supabase || !user || inFlightActionRef.current) return;
    const mergeCallback = onMergeAnswersRef.current;
    if (!mergeCallback) {
      setState({ type: 'error', message: 'Could not merge answers. Please try again.' });
      return;
    }
    inFlightActionRef.current = true;
    setOperating('merge');
    try {
      const { data: link, error: fetchError } = await supabase
        .from('client_links')
        .select('answers, questions')
        .eq('id', linkId)
        .single();

      if (fetchError || !link || !link.answers) {
        setState({ type: 'error', message: 'Could not read answers. Please try again.' });
        return;
      }

      const clientAnswers = link.answers as ClientAnswer[];
      const storedQuestions = link.questions as ShareQuestion[];

      await mergeCallback(linkId, clientAnswers, storedQuestions);

      mergedLinkIdsRef.current.add(linkId);
      setState({ type: 'merged', linkId });
      onLinkFinishedRef.current?.(linkId);
    } catch (error) {
      console.error('Answer merge failed:', error);
      setState({ type: 'error', message: 'Could not merge answers. Please try again.' });
    } finally {
      inFlightActionRef.current = false;
      setOperating(null);
    }
  }, [user]);

  useEffect(() => {
    if (!user || !briefId || !sessionToken) {
      if (!user || !briefId) {
        setState((current) => (current.type === 'created' ? current : { type: 'idle' }));
      }
      return;
    }

    const poller = createClientLinkPoller(
      requestLinkStatus,
      (linkId) => void mergeAnswers(linkId),
      () => document.visibilityState === 'visible',
    );
    pollerRef.current = poller;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') poller.resume();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (document.visibilityState === 'visible') poller.start();

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      poller.stop();
      if (pollerRef.current === poller) pollerRef.current = null;
    };
  }, [briefId, user, sessionToken, requestLinkStatus, mergeAnswers]);

  const checkLinkStatus = useCallback(() => {
    pollerRef.current?.resume();
  }, []);

  async function copyLink(token?: string) {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = token ? `${origin}/answer#${token}` : savedLinkUrl;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      setLinkCopied(true);
      showToast('Link copied');
      copyTimerRef.current = setTimeout(() => {
        setLinkCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setLinkCopied(false);
      showToast('Could not copy link in this browser', 'error');
    }
  }

  const canCreate =
    Boolean(user) &&
    Boolean(sessionToken) &&
    Boolean(briefId) &&
    openQuestions.length > 0 &&
    operating === null &&
    state.type !== 'creating' &&
    state.type !== 'checking';

  let disabledReason = '';
  if (authLoading) {
    disabledReason = 'Checking sign-in…';
  } else if (!user) {
    disabledReason = 'Log in to create a client link';
  } else if (!briefId) {
    disabledReason = 'Saving brief first…';
  } else if (openQuestions.length === 0) {
    disabledReason = 'No open questions to send';
  }

  return {
    user,
    authLoading,
    state,
    setState,
    operating,
    openQuestions,
    canCreate,
    disabledReason,
    linkCopied,
    savedLinkUrl,
    checkLinkStatus,
    createLink,
    extendLink,
    revokeLink,
    mergeAnswers,
    copyLink,
  };
}

interface ClientLinkPanelContentProps {
  link: ReturnType<typeof useClientLink>;
  isSignedIn: boolean;
  authBusy?: boolean;
  questionsCopied?: boolean;
  onSignIn?: () => void;
  onCopyQuestions?: () => void;
  onOpenReply?: () => void;
}

function ClientLinkPanelContent({
  link,
  isSignedIn,
  authBusy = false,
  questionsCopied = false,
  onSignIn,
  onCopyQuestions,
  onOpenReply,
}: ClientLinkPanelContentProps) {
  const [confirmingRevoke, setConfirmingRevoke] = useState(false);

  const {
    state,
    setState,
    operating,
    openQuestions,
    canCreate,
    disabledReason,
    linkCopied,
    savedLinkUrl,
    createLink,
    extendLink,
    revokeLink,
    mergeAnswers,
    copyLink,
  } = link;

  const cancelRevokeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (state.type !== 'active') {
      setConfirmingRevoke(false);
    }
  }, [state.type]);

  useEffect(() => {
    if (confirmingRevoke) {
      cancelRevokeRef.current?.focus();
    }
  }, [confirmingRevoke]);

  const statusLabel = getClientLinkStatusLabel(state);
  const statusBadgeClass =
    state.type === 'active' || state.type === 'created' || state.type === 'merged'
      ? 'client-link-badge-active'
      : state.type === 'submitted'
        ? 'client-link-badge-submitted'
        : 'client-link-badge-expired';

  if (!isSignedIn) {
    return (
      <div className="client-link-modal-body">
        <p className="client-link-guest-heading">Log in to create a client link</p>
        <p className="quiet-text">
          A shareable answer link stores responses securely in your account while you&apos;re away.
        </p>
        {onSignIn && (
          <div className="client-link-actions">
            <button
              className="btn btn-primary"
              disabled={authBusy}
              onClick={onSignIn}
              type="button"
            >
              <LogInIcon />
              <span>{authBusy ? 'Logging in…' : 'Log in to save'}</span>
            </button>
          </div>
        )}

        <div className="client-link-lite-fallback">
          <h3 className="subsection-title">Lite fallback</h3>
          <p className="quiet-text">
            No account needed: copy the formatted questions to send on WhatsApp or email, then paste your client&apos;s reply back into BriefReady.
          </p>
          <div className="client-link-actions">
            {onCopyQuestions && (
              <button
                className={`btn btn-secondary${questionsCopied ? ' is-copied' : ''}`}
                disabled={openQuestions.length === 0}
                onClick={onCopyQuestions}
                type="button"
              >
                {questionsCopied ? <CheckIcon /> : <CopyIcon />}
                <span>{questionsCopied ? 'Copied' : 'Copy questions'}</span>
              </button>
            )}
            {onOpenReply && (
              <button
                className="btn btn-secondary"
                onClick={onOpenReply}
                type="button"
              >
                <ReplyIcon />
                <span>Add client reply</span>
              </button>
            )}
          </div>
        </div>

        <p className="quiet-text client-link-honest-note">
          Anyone with this link can answer. Link expires after 24 hours.
        </p>
      </div>
    );
  }

  return (
    <div className="client-link-modal-body">
      <div className="client-link-status-row">
        <span className="quiet-text">Status</span>
        <span className={`client-link-badge ${statusBadgeClass}`}>{statusLabel}</span>
      </div>

      {(state.type === 'checking' || state.type === 'creating') && (
        <div className="loading-box" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>{state.type === 'creating' ? 'Creating link…' : 'Checking link status…'}</span>
        </div>
      )}

      {state.type === 'created' && (
        <div className="client-link-created-block">
          <p className="client-link-notice">
            <strong>Link created.</strong> Copy and send it now — the full URL is only shown once.
          </p>
          <div className="client-link-url-wrap">
            <input
              aria-label="Client answer link URL"
              className="text-field client-link-url-input"
              readOnly
              type="text"
              value={`${typeof window !== 'undefined' ? window.location.origin : ''}/answer#${state.token}`}
            />
            <button
              className={`btn btn-secondary${linkCopied ? ' is-copied' : ''}`}
              onClick={() => void copyLink(state.token)}
              type="button"
            >
              {linkCopied ? <CheckIcon /> : <CopyIcon />}
              <span>{linkCopied ? 'Copied' : 'Copy link'}</span>
            </button>
          </div>
          <div className="client-link-actions">
            <button
              className="btn btn-secondary btn-compact"
              onClick={() =>
                setState({ type: 'active', linkId: state.linkId, expiresAt: state.expiresAt })
              }
              type="button"
            >
              <CheckIcon />
              <span>Done</span>
            </button>
          </div>
        </div>
      )}

      {state.type === 'idle' && (
        <div className="client-link-actions">
          <button
            className="btn btn-primary"
            disabled={!canCreate}
            onClick={() => void createLink()}
            type="button"
          >
            <LinkIcon />
            <span>Create link</span>
          </button>
        </div>
      )}

      {state.type === 'active' && (
        <>
          <div className="empty-state-box">
            <p className="empty-state-title">Waiting for client answers</p>
            <p className="quiet-text">
              {savedLinkUrl
                ? "Your client hasn't answered yet."
                : LINK_UNAVAILABLE_TEXT}
            </p>
          </div>
          {confirmingRevoke ? (
            <div
              className="client-link-confirm-box"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  event.preventDefault();
                  if (operating === null) setConfirmingRevoke(false);
                }
              }}
              role="alertdialog"
              aria-label="Confirm revoke"
            >
              <p className="client-link-confirm-text">
                Revoke this link? Anyone holding it will no longer be able to answer.
              </p>
              <div className="client-link-actions">
                <button
                  className="btn btn-danger-solid btn-compact"
                  disabled={operating !== null}
                  onClick={() => {
                    void revokeLink(state.linkId).then(() => setConfirmingRevoke(false));
                  }}
                  type="button"
                >
                  {operating === 'revoke' && <span aria-hidden="true" className="spinner" />}
                  <span>{operating === 'revoke' ? 'Revoking…' : 'Confirm revoke'}</span>
                </button>
                <button
                  className="btn btn-secondary btn-compact"
                  disabled={operating !== null}
                  onClick={() => setConfirmingRevoke(false)}
                  ref={cancelRevokeRef}
                  type="button"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="client-link-actions">
              {savedLinkUrl ? (
                <button
                  className={`btn btn-secondary${linkCopied ? ' is-copied' : ''}`}
                  disabled={operating !== null}
                  onClick={() => void copyLink()}
                  type="button"
                >
                  {linkCopied ? <CheckIcon /> : <CopyIcon />}
                  <span>{linkCopied ? 'Copied' : 'Copy link'}</span>
                </button>
              ) : (
                <Tooltip content={LINK_UNAVAILABLE_TEXT}>
                  <button
                    className="btn btn-secondary"
                    disabled
                    type="button"
                  >
                    <CopyIcon />
                    <span>Copy link</span>
                  </button>
                </Tooltip>
              )}
              <button
                className="btn btn-secondary"
                disabled={operating !== null}
                onClick={() => void extendLink(state.linkId)}
                type="button"
              >
                <RefreshIcon />
                <span>{operating === 'extend' ? 'Extending…' : 'Extend 24h'}</span>
              </button>
              <button
                className="btn btn-secondary btn-danger"
                disabled={operating !== null}
                onClick={() => setConfirmingRevoke(true)}
                type="button"
              >
                <XIcon />
                <span>Revoke</span>
              </button>
              <button
                className="btn btn-primary"
                disabled={!canCreate}
                onClick={() => void createLink()}
                type="button"
              >
                <LinkIcon />
                <span>Create link</span>
              </button>
            </div>
          )}
        </>
      )}

      {state.type === 'expired' && (
        <div className="client-link-actions">
          <button
            className="btn btn-secondary"
            disabled={operating !== null}
            onClick={() => void extendLink(state.linkId)}
            type="button"
          >
            <RefreshIcon />
            <span>{operating === 'extend' ? 'Extending…' : 'Extend 24h'}</span>
          </button>
          <button
            className="btn btn-primary"
            disabled={!canCreate}
            onClick={() => void createLink()}
            type="button"
          >
            <LinkIcon />
            <span>Create link</span>
          </button>
        </div>
      )}

      {(state.type === 'revoked' || state.type === 'merged') && (
        <div className="client-link-actions">
          <button
            className="btn btn-primary"
            disabled={!canCreate}
            onClick={() => void createLink()}
            type="button"
          >
            <LinkIcon />
            <span>Create link</span>
          </button>
        </div>
      )}

      {state.type === 'submitted' && (
        <>
          <p className="quiet-text">
            Your client submitted answers. Merge them into the brief to create a new scope-history version.
          </p>
          <div className="client-link-actions">
            <button
              className="btn btn-primary"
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

      {state.type === 'error' && (
        <div className="error-box" role="alert">
          <p className="error-title">
            {state.message === 'Couldn\'t check link status'
              ? 'Couldn\'t check link status'
              : 'Couldn\'t complete that action'}
          </p>
          <p>{state.message}</p>
          <div className="error-actions">
            <button
              className="btn btn-secondary btn-compact"
              onClick={() => void link.checkLinkStatus()}
              type="button"
            >
              <RefreshIcon />
              <span>Retry</span>
            </button>
            <button
              className="btn btn-link btn-compact"
              onClick={() => setState({ type: 'idle' })}
              type="button"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {disabledReason && state.type !== 'error' && state.type !== 'submitted' && (
        <p className="quiet-text">{disabledReason}</p>
      )}

      <p className="quiet-text client-link-honest-note">
        Anyone with this link can answer. Link expires after 24 hours.
      </p>
    </div>
  );
}

export interface ClientLinkModalProps {
  open: boolean;
  link: ReturnType<typeof useClientLink>;
  isSignedIn: boolean;
  authBusy?: boolean;
  questionsCopied?: boolean;
  returnFocusTo?: { current: HTMLButtonElement | null };
  onSignIn?: () => void;
  onCopyQuestions?: () => void;
  onOpenReply?: () => void;
  onClose: () => void;
}

export function ClientLinkModal({
  open,
  link,
  isSignedIn,
  authBusy = false,
  questionsCopied = false,
  returnFocusTo,
  onSignIn,
  onCopyQuestions,
  onOpenReply,
  onClose,
}: ClientLinkModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      closeButtonRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }

    if (wasOpenRef.current && !open) {
      returnFocusTo?.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open, returnFocusTo]);

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key !== 'Tab' || !dialogRef.current) return;

    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0 || element === document.activeElement);

    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <dialog
      aria-labelledby="client-link-dialog-heading"
      aria-modal="true"
      className="reply-modal client-link-modal"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onClose={onClose}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
    >
      <div className="panel-header-row">
        <h2 id="client-link-dialog-heading" className="panel-title">Client link</h2>
        <button
          aria-label="Close popup"
          className="btn btn-secondary"
          onClick={onClose}
          ref={closeButtonRef}
          type="button"
        >
          <XIcon />
          <span>Close</span>
        </button>
      </div>

      <ClientLinkPanelContent
        authBusy={authBusy}
        isSignedIn={isSignedIn}
        link={link}
        onCopyQuestions={onCopyQuestions}
        onOpenReply={onOpenReply}
        onSignIn={onSignIn}
        questionsCopied={questionsCopied}
      />
    </dialog>
  );
}

