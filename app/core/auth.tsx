import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabase';
import type { UserProfile } from './types';

export interface AuthActionResult {
  error: string | null;
  profile?: UserProfile | null;
  needsEmailConfirm?: boolean;
}

export interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  isAdmin: boolean;
  isApprovedDriver: boolean;
  recoveryMode: boolean;
  clearRecoveryMode: () => void;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    role: 'passenger' | 'driver',
  ) => Promise<AuthActionResult>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  updateDisplayName: (fullName: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  deleteAccount: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const LOCAL_COMMUTER_KEYS = [
  'ejeephero_herobot_chat_v1',
  'ejeephero_herobot_chat_v2',
];

function normalizeAuthError(cause: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw =
    typeof cause === 'string'
      ? cause
      : cause && typeof cause === 'object' && 'message' in cause && typeof (cause as { message?: unknown }).message === 'string'
        ? (cause as { message: string }).message
        : '';
  const msg = raw.trim().toLowerCase();
  if (!msg) return fallback;

  if (msg.includes('invalid login credentials') || msg.includes('invalid credentials')) {
    return 'Incorrect email or password.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Verify your email before signing in.';
  }
  if (msg.includes('user already registered') || msg.includes('already exists') || msg.includes('duplicate')) {
    return 'An account with this email already exists.';
  }
  if (msg.includes('same password') || msg.includes('should be different from the old')) {
    return 'Choose a different password.';
  }
  if (msg.includes('password') && (msg.includes('least') || msg.includes('length') || msg.includes('weak') || msg.includes('short'))) {
    return 'Password must be at least 8 characters.';
  }
  if (msg.includes('rate limit') || msg.includes('too many requests') || msg.includes('for security purposes')) {
    return 'Too many attempts. Wait a moment and retry.';
  }
  if (msg.includes('invalid email') || msg.includes('unable to validate email')) {
    return 'Enter a valid email address.';
  }
  if (msg.includes('otp') || msg.includes('token') || msg.includes('expired')) {
    return 'Link expired. Request a new one.';
  }
  if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('network') || msg.includes('timeout') || msg.includes('aborted')) {
    return 'Connection failed. Check your network.';
  }
  if (msg.includes('session') && (msg.includes('missing') || msg.includes('expired') || msg.includes('invalid'))) {
    return 'Session expired. Please sign in again.';
  }
  if (msg.includes('sign in')) {
    return 'Please sign in again.';
  }
  return fallback;
}

function clearLocalCommuterStorage(): void {
  if (typeof window === 'undefined') return;
  for (const key of LOCAL_COMMUTER_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

function normalizeProfile(row: Record<string, unknown>, fallbackEmail?: string | null): UserProfile {
  return {
    id: String(row.id),
    email: typeof row.email === 'string' ? row.email : fallbackEmail ?? null,
    role: typeof row.role === 'string' ? row.role : 'passenger',
    status: typeof row.status === 'string' ? row.status : 'pending',
    is_admin: Boolean(row.is_admin),
    is_approved: typeof row.is_approved === 'boolean' ? row.is_approved : row.status === 'approved',
    full_name: typeof row.full_name === 'string' ? row.full_name : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [recoveryMode, setRecoveryMode] = useState<boolean>(false);

  // Deduplicate profile reads per user.id so re-renders or StrictMode never trigger RPC/table loops.
  const loadedUserIdRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ userId: string; promise: Promise<UserProfile | null> } | null>(null);
  const activeUserRef = useRef<User | null>(null);

  const fetchProfileOnce = useCallback(
    async (targetUser: User | null, force = false): Promise<UserProfile | null> => {
      if (!targetUser) {
        loadedUserIdRef.current = null;
        inFlightRef.current = null;
        setProfile(null);
        setError(null);
        return null;
      }

      if (!force && loadedUserIdRef.current === targetUser.id) {
        return null;
      }

      if (!force && inFlightRef.current?.userId === targetUser.id) {
        return inFlightRef.current.promise;
      }

      const promise = (async () => {
        try {
          const { data, error: queryError } = await supabase
            .from('profiles')
            .select('id, email, role, status, is_admin, is_approved, full_name, created_at')
            .eq('id', targetUser.id)
            .maybeSingle();

          if (queryError) {
            setError(normalizeAuthError(queryError, 'Unable to load account profile.'));
            return null;
          }

          loadedUserIdRef.current = targetUser.id;
          if (!data) {
            const fallbackRole = targetUser.user_metadata?.role === 'driver' ? 'driver' : 'passenger';
            const fallback: UserProfile = {
              id: targetUser.id,
              email: targetUser.email ?? null,
              role: fallbackRole,
              status: fallbackRole === 'driver' ? 'pending' : 'approved',
              is_admin: false,
              is_approved: fallbackRole !== 'driver',
              full_name:
                typeof targetUser.user_metadata?.full_name === 'string'
                  ? targetUser.user_metadata.full_name
                  : null,
            };
            setProfile(fallback);
            setError(null);
            return fallback;
          }

          const normalized = normalizeProfile(
            data as Record<string, unknown>,
            targetUser.email ?? null,
          );
          setProfile(normalized);
          setError(null);
          return normalized;
        } catch (cause) {
          setError(normalizeAuthError(cause, 'Unable to load account profile.'));
          return null;
        } finally {
          if (inFlightRef.current?.userId === targetUser.id) {
            inFlightRef.current = null;
          }
        }
      })();

      inFlightRef.current = { userId: targetUser.id, promise };
      return promise;
    },
    [],
  );

  useEffect(() => {
    let mounted = true;

    const hydrateInitialSession = async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (!mounted) return;
        if (sessionError) {
          setError(normalizeAuthError(sessionError, 'Session check failed.'));
          setUser(null);
          activeUserRef.current = null;
          setProfile(null);
          setLoading(false);
          return;
        }
        const sessionUser = data.session?.user ?? null;
        activeUserRef.current = sessionUser;
        setUser(sessionUser);
        if (sessionUser) {
          await fetchProfileOnce(sessionUser);
        }
      } catch (cause) {
        if (mounted) {
          setError(normalizeAuthError(cause, 'Session check failed.'));
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void hydrateInitialSession();

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      }
      if (event === 'SIGNED_OUT') {
        setRecoveryMode(false);
      }

      const nextUser = session?.user ?? null;
      const prevUserId = activeUserRef.current?.id ?? null;
      activeUserRef.current = nextUser;
      setUser(nextUser);

      if (!nextUser) {
        loadedUserIdRef.current = null;
        inFlightRef.current = null;
        setProfile(null);
        setError(null);
        setRecoveryMode(false);
        setLoading(false);
        return;
      }

      if (nextUser.id !== prevUserId || loadedUserIdRef.current !== nextUser.id) {
        void fetchProfileOnce(nextUser).finally(() => {
          if (mounted) setLoading(false);
        });
      }
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [fetchProfileOnce]);

  const clearRecoveryMode = useCallback(() => {
    setRecoveryMode(false);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      setError(null);
      const cleanEmail = email.trim();
      if (!cleanEmail || !password) {
        const msg = 'Enter email and password.';
        setError(msg);
        return { error: msg };
      }
      try {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (authError) {
          const msg = normalizeAuthError(authError, 'Unable to sign in.');
          setError(msg);
          return { error: msg };
        }
        const signedInUser = data.user ?? data.session?.user ?? null;
        activeUserRef.current = signedInUser;
        setUser(signedInUser);
        setRecoveryMode(false);
        const loadedProfile = signedInUser ? await fetchProfileOnce(signedInUser, true) : null;
        return { error: null, profile: loadedProfile };
      } catch (cause) {
        const msg = normalizeAuthError(cause, 'Unable to sign in.');
        setError(msg);
        return { error: msg };
      }
    },
    [fetchProfileOnce],
  );

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      fullName: string,
      role: 'passenger' | 'driver',
    ): Promise<AuthActionResult> => {
      setError(null);
      const cleanEmail = email.trim();
      const cleanName = fullName.trim();
      if (cleanName.length < 2) {
        const msg = 'Enter your full name.';
        setError(msg);
        return { error: msg };
      }
      if (!cleanEmail || !cleanEmail.includes('@')) {
        const msg = 'Enter a valid email address.';
        setError(msg);
        return { error: msg };
      }
      if (password.length < 8) {
        const msg = 'Password must be at least 8 characters.';
        setError(msg);
        return { error: msg };
      }
      try {
        const { data, error: authError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: cleanName,
              role,
            },
          },
        });
        if (authError) {
          const msg = normalizeAuthError(authError, 'Unable to create account.');
          setError(msg);
          return { error: msg };
        }
        const createdUser = data.session?.user ?? data.user ?? null;
        const needsEmailConfirm = !data.session;
        if (data.session?.user) {
          activeUserRef.current = data.session.user;
          setUser(data.session.user);
          const loadedProfile = await fetchProfileOnce(data.session.user, true);
          return { error: null, profile: loadedProfile, needsEmailConfirm };
        }
        return { error: null, profile: null, needsEmailConfirm: Boolean(createdUser && needsEmailConfirm) };
      } catch (cause) {
        const msg = normalizeAuthError(cause, 'Unable to create account.');
        setError(msg);
        return { error: msg };
      }
    },
    [fetchProfileOnce],
  );

  const resetPassword = useCallback(async (email: string): Promise<{ error: string | null }> => {
    setError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      const msg = 'Enter a valid email address.';
      setError(msg);
      return { error: msg };
    }
    try {
      const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
      const { error: authError } = await supabase.auth.resetPasswordForEmail(
        cleanEmail,
        redirectTo ? { redirectTo } : undefined,
      );
      if (authError) {
        const msg = normalizeAuthError(authError, 'Unable to send reset email.');
        setError(msg);
        return { error: msg };
      }
      return { error: null };
    } catch (cause) {
      const msg = normalizeAuthError(cause, 'Unable to send reset email.');
      setError(msg);
      return { error: msg };
    }
  }, []);

  const updateDisplayName = useCallback(
    async (fullName: string): Promise<{ error: string | null }> => {
      setError(null);
      const cleanName = fullName.trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        const msg = 'Name must be 2 to 80 characters.';
        setError(msg);
        return { error: msg };
      }
      const current = activeUserRef.current;
      if (!current) {
        const msg = 'Please sign in first.';
        setError(msg);
        return { error: msg };
      }
      try {
        const { error: profileError } = await supabase
          .from('profiles')
          .update({ full_name: cleanName })
          .eq('id', current.id);
        if (profileError) {
          const msg = normalizeAuthError(profileError, 'Unable to update name.');
          setError(msg);
          return { error: msg };
        }

        const { data: updatedAuth, error: metaError } = await supabase.auth.updateUser({
          data: { full_name: cleanName },
        });
        if (updatedAuth?.user) {
          activeUserRef.current = updatedAuth.user;
          setUser(updatedAuth.user);
        }
        await fetchProfileOnce(activeUserRef.current ?? current, true);
        if (metaError) {
          const msg = normalizeAuthError(metaError, 'Name saved, metadata sync failed.');
          setError(msg);
          return { error: msg };
        }
        return { error: null };
      } catch (cause) {
        const msg = normalizeAuthError(cause, 'Unable to update name.');
        setError(msg);
        return { error: msg };
      }
    },
    [fetchProfileOnce],
  );

  const updatePassword = useCallback(async (newPassword: string): Promise<{ error: string | null }> => {
    setError(null);
    if (newPassword.length < 8) {
      const msg = 'Password must be at least 8 characters.';
      setError(msg);
      return { error: msg };
    }
    try {
      const { error: authError } = await supabase.auth.updateUser({ password: newPassword });
      if (authError) {
        const msg = normalizeAuthError(authError, 'Unable to update password.');
        setError(msg);
        return { error: msg };
      }
      setRecoveryMode(false);
      return { error: null };
    } catch (cause) {
      const msg = normalizeAuthError(cause, 'Unable to update password.');
      setError(msg);
      return { error: msg };
    }
  }, []);

  const signOut = useCallback(async () => {
    loadedUserIdRef.current = null;
    inFlightRef.current = null;
    activeUserRef.current = null;
    setUser(null);
    setProfile(null);
    setError(null);
    setRecoveryMode(false);
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore network/revoked-session errors during local sign-out
    }
  }, []);

  const deleteAccount = useCallback(async (): Promise<{ error: string | null }> => {
    setError(null);
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      const msg = 'Account service unavailable.';
      setError(msg);
      return { error: msg };
    }
    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionErr || !accessToken) {
        const msg = 'Session expired. Please sign in again.';
        setError(msg);
        return { error: msg };
      }

      const res = await fetch(`${SUPABASE_URL}/functions/v1/delete-account`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) {
        let serverMsg = 'Unable to delete account right now.';
        try {
          const body = (await res.json()) as { error?: unknown };
          if (typeof body?.error === 'string') {
            serverMsg = normalizeAuthError(body.error, serverMsg);
          }
        } catch {
          // Use generic message
        }
        setError(serverMsg);
        return { error: serverMsg };
      }

      clearLocalCommuterStorage();
      await signOut();
      return { error: null };
    } catch (cause) {
      const msg = normalizeAuthError(cause, 'Unable to delete account right now.');
      setError(msg);
      return { error: msg };
    }
  }, [signOut]);

  const refreshProfile = useCallback(async (): Promise<void> => {
    const current = activeUserRef.current;
    if (!current) return;
    await fetchProfileOnce(current, true);
  }, [fetchProfileOnce]);

  const isAdmin = Boolean(
    profile &&
      profile.status === 'approved' &&
      (profile.is_admin || profile.role === 'admin' || profile.role === 'supervisor'),
  );

  const isApprovedDriver = Boolean(
    profile && profile.status === 'approved' && profile.role === 'driver',
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      error,
      isAdmin,
      isApprovedDriver,
      recoveryMode,
      clearRecoveryMode,
      signIn,
      signUp,
      resetPassword,
      updateDisplayName,
      updatePassword,
      deleteAccount,
      signOut,
      refreshProfile,
    }),
    [
      user,
      profile,
      loading,
      error,
      isAdmin,
      isApprovedDriver,
      recoveryMode,
      clearRecoveryMode,
      signIn,
      signUp,
      resetPassword,
      updateDisplayName,
      updatePassword,
      deleteAccount,
      signOut,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
