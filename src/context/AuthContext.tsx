import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '@supabase/supabase-js';
import {
  cleanOAuthErrorParamsFromLocation,
  clearPendingAuthState,
  parseOAuthErrorFromUrl,
} from '../lib/briefs/authStash';
import { clearUserTokenMaps, countUserTokenMaps } from '../lib/briefs/tokenMapStorage';
import { isSupabaseConfigured, supabase } from '../lib/supabase/client';

export interface AuthUser {
  id: string;
  name: string;
  avatarUrl: string | null;
  email: string | null;
}

export interface AuthContextValue {
  isConfigured: boolean;
  loading: boolean;
  user: AuthUser | null;
  authError: string;
  authBusy: boolean;
  signOutOpen: boolean;
  savedMapCount: number;
  signingOut: boolean;
  removedValuesVersion: number;
  clearAuthError: () => void;
  signInWithGoogle: (beforeRedirect?: () => void) => Promise<void>;
  openSignOutPrompt: () => void;
  closeSignOutPrompt: () => void;
  confirmSignOut: (removeSavedValues: boolean) => Promise<void>;
}

const DEFAULT_AUTH_CONTEXT: AuthContextValue = {
  isConfigured: isSupabaseConfigured,
  loading: false,
  user: null,
  authError: '',
  authBusy: false,
  signOutOpen: false,
  savedMapCount: 0,
  signingOut: false,
  removedValuesVersion: 0,
  clearAuthError: () => {},
  signInWithGoogle: async () => {},
  openSignOutPrompt: () => {},
  closeSignOutPrompt: () => {},
  confirmSignOut: async () => {},
};

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function extractAuthUser(user: User | null): AuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName = meta.full_name ?? meta.name;
  const email = typeof user.email === 'string' ? user.email : null;
  const name =
    typeof rawName === 'string' && rawName.trim()
      ? rawName.trim()
      : email?.split('@')[0] || 'Account';
  const avatarUrl = sanitizeAvatarUrl(meta.avatar_url ?? meta.picture);

  return {
    id: user.id,
    name,
    avatarUrl,
    email,
  };
}

export function AuthProvider({
  children,
  valueOverride,
}: {
  children?: ReactNode;
  valueOverride?: Partial<AuthContextValue>;
}) {
  const [loading, setLoading] = useState(() => Boolean(supabase) && !valueOverride);
  const [user, setUser] = useState<AuthUser | null>(valueOverride?.user ?? null);
  const [authError, setAuthError] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return parseOAuthErrorFromUrl(window.location.search, window.location.hash) ?? '';
  });
  const [authBusy, setAuthBusy] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [savedMapCount, setSavedMapCount] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [removedValuesVersion, setRemovedValuesVersion] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (authError) {
      cleanOAuthErrorParamsFromLocation();
    }
  }, [authError]);

  useEffect(() => {
    if (!supabase || valueOverride) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthError((current) => current || error.message || 'Could not restore sign-in session.');
        }
        setUser(extractAuthUser(data.session?.user ?? null));
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(extractAuthUser(session?.user ?? null));
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [valueOverride]);

  const clearAuthError = useCallback(() => {
    setAuthError('');
  }, []);

  const signInWithGoogle = useCallback(async (beforeRedirect?: () => void) => {
    if (!supabase) return;
    setAuthError('');
    setAuthBusy(true);

    try {
      beforeRedirect?.();
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}`
          : undefined;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: redirectTo ? { redirectTo } : undefined,
      });
      if (error) {
        clearPendingAuthState();
        setAuthError(error.message || 'Could not start Google sign-in.');
        setAuthBusy(false);
      }
    } catch (error) {
      clearPendingAuthState();
      setAuthError(error instanceof Error ? error.message : 'Could not start Google sign-in.');
      setAuthBusy(false);
    }
  }, []);

  const openSignOutPrompt = useCallback(() => {
    const activeUser = valueOverride?.user !== undefined ? valueOverride.user : user;
    setSavedMapCount(activeUser ? countUserTokenMaps(activeUser.id) : 0);
    setSignOutOpen(true);
  }, [user, valueOverride?.user]);

  const closeSignOutPrompt = useCallback(() => {
    if (signingOut) return;
    setSignOutOpen(false);
  }, [signingOut]);

  const confirmSignOut = useCallback(
    async (removeSavedValues: boolean) => {
      const activeUser = valueOverride?.user !== undefined ? valueOverride.user : user;
      setSigningOut(true);
      setAuthError('');
      try {
        if (removeSavedValues && activeUser) {
          clearUserTokenMaps(activeUser.id);
          setRemovedValuesVersion((current) => current + 1);
        }
        if (supabase && !valueOverride) {
          const { error } = await supabase.auth.signOut();
          if (error) {
            setAuthError(error.message || 'Could not sign out.');
            return;
          }
        }
        setUser(null);
        setSignOutOpen(false);
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : 'Could not sign out.');
      } finally {
        setSigningOut(false);
      }
    },
    [user, valueOverride],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isConfigured: valueOverride?.isConfigured ?? isSupabaseConfigured,
      loading: valueOverride?.loading ?? loading,
      user: valueOverride?.user !== undefined ? valueOverride.user : user,
      authError: valueOverride?.authError ?? authError,
      authBusy: valueOverride?.authBusy ?? authBusy,
      signOutOpen: valueOverride?.signOutOpen ?? signOutOpen,
      savedMapCount: valueOverride?.savedMapCount ?? savedMapCount,
      signingOut: valueOverride?.signingOut ?? signingOut,
      removedValuesVersion: valueOverride?.removedValuesVersion ?? removedValuesVersion,
      clearAuthError: valueOverride?.clearAuthError ?? clearAuthError,
      signInWithGoogle: valueOverride?.signInWithGoogle ?? signInWithGoogle,
      openSignOutPrompt: valueOverride?.openSignOutPrompt ?? openSignOutPrompt,
      closeSignOutPrompt: valueOverride?.closeSignOutPrompt ?? closeSignOutPrompt,
      confirmSignOut: valueOverride?.confirmSignOut ?? confirmSignOut,
    }),
    [
      valueOverride,
      loading,
      user,
      authError,
      authBusy,
      signOutOpen,
      savedMapCount,
      signingOut,
      removedValuesVersion,
      clearAuthError,
      signInWithGoogle,
      openSignOutPrompt,
      closeSignOutPrompt,
      confirmSignOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext) ?? DEFAULT_AUTH_CONTEXT;
}
