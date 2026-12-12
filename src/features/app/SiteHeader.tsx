import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBrief } from '../../context/BriefContext';
import { stashPendingAuthState } from '../../lib/briefs/authStash';
import { SignOutDialog } from './SignOutDialog';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function SiteHeader({
  showStartOver = false,
  onStartOver,
}: {
  showStartOver?: boolean;
  onStartOver?: () => void;
}) {
  const {
    isConfigured,
    user,
    authError,
    authBusy,
    signOutOpen,
    savedMapCount,
    signingOut,
    clearAuthError,
    signInWithGoogle,
    openSignOutPrompt,
    closeSignOutPrompt,
    confirmSignOut,
  } = useAuth();
  const { buildAuthStashSnapshot } = useBrief();
  const location = useLocation();
  const signOutButtonRef = useRef<HTMLButtonElement>(null);
  const [avatarFailedForUrl, setAvatarFailedForUrl] = useState<string | null>(null);

  const onDashboard = location.pathname === '/dashboard';
  const showAvatar = Boolean(user?.avatarUrl && avatarFailedForUrl !== user.avatarUrl);

  function handleSignIn() {
    void signInWithGoogle(() => {
      if (location.pathname !== '/dashboard') {
        stashPendingAuthState(buildAuthStashSnapshot(location.pathname));
      }
    });
  }

  return (
    <>
      <header className="site-header">
        <Link className="site-brand" to="/">
          BriefReady
        </Link>

        <div className="header-actions">
          {isConfigured && user && (
            <nav aria-label="Account navigation" className="header-nav">
              <Link
                aria-current={onDashboard ? 'page' : undefined}
                className={`header-nav-link${onDashboard ? ' is-active' : ''}`}
                to="/dashboard"
              >
                Dashboard
              </Link>
            </nav>
          )}

          {showStartOver && onStartOver && (
            <button className="btn btn-secondary" onClick={onStartOver} type="button">
              Start over
            </button>
          )}

          {isConfigured && !user && (
            <button
              className="btn btn-secondary"
              disabled={authBusy}
              onClick={handleSignIn}
              type="button"
            >
              {authBusy ? 'Signing in…' : 'Sign in'}
            </button>
          )}

          {isConfigured && user && (
            <div className="user-account-bar">
              <div className="user-identity">
                {showAvatar ? (
                  <img
                    alt={`${user.name} avatar`}
                    className="user-avatar"
                    onError={() => setAvatarFailedForUrl(user.avatarUrl)}
                    referrerPolicy="no-referrer"
                    src={user.avatarUrl!}
                  />
                ) : (
                  <span aria-hidden="true" className="user-avatar-fallback">
                    {getInitials(user.name)}
                  </span>
                )}
                <span className="user-name">{user.name}</span>
              </div>
              <button
                className="btn btn-secondary"
                onClick={openSignOutPrompt}
                ref={signOutButtonRef}
                type="button"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      {authError && (
        <div className="auth-banner-wrap">
          <div className="error-box auth-error-banner" role="alert">
            <span>{authError}</span>
            <button className="btn btn-link" onClick={clearAuthError} type="button">
              Dismiss
            </button>
          </div>
        </div>
      )}

      <SignOutDialog
        onClose={closeSignOutPrompt}
        onConfirm={(removeSavedValues) => {
          void confirmSignOut(removeSavedValues);
        }}
        open={signOutOpen}
        returnFocusTo={signOutButtonRef}
        savedMapCount={savedMapCount}
        signingOut={signingOut}
      />
    </>
  );
}
