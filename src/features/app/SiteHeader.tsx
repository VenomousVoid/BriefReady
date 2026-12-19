import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBrief } from '../../context/BriefContext';
import { stashPendingAuthState } from '../../lib/briefs/authStash';
import { ConfirmDialog } from './ConfirmDialog';
import { DashboardIcon, LogInIcon, LogOutIcon, XIcon } from './Icons';
import { SignOutDialog } from './SignOutDialog';

export function handleBrandNavigation(
  event: Pick<ReactMouseEvent<HTMLAnchorElement>, 'preventDefault'>,
  hasAnalysis: boolean,
  openConfirmation: () => void,
): void {
  if (!hasAnalysis) return;
  event.preventDefault();
  openConfirmation();
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function SiteHeader({ defaultMenuOpen = false }: { defaultMenuOpen?: boolean }) {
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
  const { buildAuthStashSnapshot, extractResponse, requestStartOver } = useBrief();
  const location = useLocation();
  const navigate = useNavigate();

  const avatarButtonRef = useRef<HTMLButtonElement>(null);
  const logOutMenuItemRef = useRef<HTMLButtonElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [avatarFailedForUrl, setAvatarFailedForUrl] = useState<string | null>(null);
  const [clickOpen, setClickOpen] = useState(defaultMenuOpen);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [startOverConfirmOpen, setStartOverConfirmOpen] = useState(false);

  const menuOpen = clickOpen || hoverOpen;
  const onDashboard = location.pathname === '/dashboard';
  const showAvatar = Boolean(user?.avatarUrl && avatarFailedForUrl !== user.avatarUrl);

  function handleBrandClick(event: ReactMouseEvent<HTMLAnchorElement>) {
    handleBrandNavigation(event, Boolean(extractResponse), () => setStartOverConfirmOpen(true));
  }

  function confirmStartOver() {
    setStartOverConfirmOpen(false);
    requestStartOver();
    navigate('/');
  }

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (menuWrapRef.current && !menuWrapRef.current.contains(event.target as Node)) {
        setClickOpen(false);
        setHoverOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [menuOpen]);

  function handleLogIn() {
    void signInWithGoogle(() => {
      if (location.pathname !== '/dashboard') {
        stashPendingAuthState(buildAuthStashSnapshot(location.pathname));
      }
    });
  }

  function handleMouseEnter() {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setHoverOpen(true);
  }

  function handleMouseLeave() {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = setTimeout(() => {
      setHoverOpen(false);
    }, 150);
  }

  function handleWrapBlur(event: FocusEvent<HTMLDivElement>) {
    const nextFocused = event.relatedTarget as Node | null;
    if (!nextFocused || !event.currentTarget.contains(nextFocused)) {
      setClickOpen(false);
      setHoverOpen(false);
    }
  }

  function handleWrapKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && menuOpen) {
      event.preventDefault();
      setClickOpen(false);
      setHoverOpen(false);
      avatarButtonRef.current?.focus();
    }
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setClickOpen(true);
      requestAnimationFrame(() => {
        logOutMenuItemRef.current?.focus();
      });
    }
  }

  function renderAvatar(sizeClass: string) {
    if (!user) return null;
    if (showAvatar) {
      return (
        <img
          alt={`${user.name} avatar`}
          className={`user-avatar ${sizeClass}`}
          onError={() => setAvatarFailedForUrl(user.avatarUrl)}
          referrerPolicy="no-referrer"
          src={user.avatarUrl!}
        />
      );
    }
    return (
      <span aria-hidden="true" className={`user-avatar-fallback ${sizeClass}`}>
        {getInitials(user.name)}
      </span>
    );
  }

  return (
    <>
      <header className="site-header">
        <Link className="site-brand" onClick={handleBrandClick} to="/">
          BriefReady
        </Link>

        <div className="header-actions">
          {isConfigured && !user && (
            <button
              className="btn btn-secondary nav-btn"
              disabled={authBusy}
              onClick={handleLogIn}
              type="button"
            >
              <LogInIcon />
              <span>{authBusy ? 'Logging in…' : 'Log in'}</span>
            </button>
          )}

          {isConfigured && user && (
            <>
              <nav aria-label="Account navigation" className="header-nav">
                <Link
                  aria-current={onDashboard ? 'page' : undefined}
                  className={`header-nav-link${onDashboard ? ' is-active' : ''}`}
                  to="/dashboard"
                >
                  <DashboardIcon />
                  <span>Dashboard</span>
                </Link>
              </nav>

              <div
                className="avatar-menu-wrap"
                onBlur={handleWrapBlur}
                onKeyDown={handleWrapKeyDown}
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
                ref={menuWrapRef}
              >
                <button
                  aria-controls="account-avatar-menu"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  aria-label={`${user.name} account menu`}
                  className={`avatar-trigger${menuOpen ? ' is-open' : ''}`}
                  onClick={() => setClickOpen((current) => !current)}
                  onKeyDown={handleTriggerKeyDown}
                  ref={avatarButtonRef}
                  type="button"
                >
                  {renderAvatar('')}
                </button>

                {menuOpen && (
                  <div
                    aria-label="Account menu"
                    className="avatar-menu"
                    id="account-avatar-menu"
                    role="menu"
                  >
                    <div className="avatar-menu-profile">
                      {renderAvatar('avatar-menu-pic')}
                      <span className="avatar-menu-name">{user.name}</span>
                    </div>
                    <button
                      className="btn btn-secondary avatar-menu-logout"
                      onClick={() => {
                        setClickOpen(false);
                        setHoverOpen(false);
                        openSignOutPrompt();
                      }}
                      ref={logOutMenuItemRef}
                      role="menuitem"
                      type="button"
                    >
                      <LogOutIcon />
                      <span>Log out</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      {extractResponse && (
        <ConfirmDialog
          confirmLabel="Start over"
          description="This clears the current review and any unsaved draft answers. Your saved briefs stay in your Dashboard."
          destructive
          onCancel={() => setStartOverConfirmOpen(false)}
          onConfirm={confirmStartOver}
          open={startOverConfirmOpen}
          title="Start over?"
        />
      )}

      {authError && (
        <div className="auth-banner-wrap">
          <div className="error-box auth-error-banner" role="alert">
            <span>{authError}</span>
            <button className="btn btn-link" onClick={clearAuthError} type="button">
              <XIcon />
              <span>Dismiss</span>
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
        returnFocusTo={avatarButtonRef}
        savedMapCount={savedMapCount}
        signingOut={signingOut}
      />
    </>
  );
}
