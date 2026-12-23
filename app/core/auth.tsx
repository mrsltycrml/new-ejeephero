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
import { supabase } from './supabase';
import type { UserProfile } from './types';

export interface AuthActionResult {
  error: string | null;
  profile?: UserProfile | null;
  needsEmailConfirm?: boolean;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  isAdmin: boolean;
  isApprovedDriver: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    role: 'passenger' | 'driver',
  ) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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
            setError(queryError.message);
            return null;
          }

          loadedUserIdRef.current = targetUser.id;
          if (!data) {
            const fallback: UserProfile = {
              id: targetUser.id,
              email: targetUser.email ?? null,
              role:
                typeof targetUser.user_metadata?.role === 'string'
                  ? targetUser.user_metadata.role
                  : 'passenger',
              status: targetUser.user_metadata?.role === 'driver' ? 'pending' : 'approved',
              is_admin: false,
              is_approved: targetUser.user_metadata?.role !== 'driver',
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
          setError(cause instanceof Error ? cause.message : 'Unable to load account profile.');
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
          setError(sessionError.message);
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
          setError(cause instanceof Error ? cause.message : 'Session check failed.');
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void hydrateInitialSession();

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const nextUser = session?.user ?? null;
      const prevUserId = activeUserRef.current?.id ?? null;
      activeUserRef.current = nextUser;
      setUser(nextUser);

      if (!nextUser) {
        loadedUserIdRef.current = null;
        inFlightRef.current = null;
        setProfile(null);
        setError(null);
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

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      setError(null);
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) {
        setError(authError.message);
        return { error: authError.message };
      }
      const signedInUser = data.user ?? data.session?.user ?? null;
      activeUserRef.current = signedInUser;
      setUser(signedInUser);
      const loadedProfile = signedInUser ? await fetchProfileOnce(signedInUser, true) : null;
      return { error: null, profile: loadedProfile };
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
        setError(authError.message);
        return { error: authError.message };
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
    },
    [fetchProfileOnce],
  );

  const signOut = useCallback(async () => {
    loadedUserIdRef.current = null;
    inFlightRef.current = null;
    activeUserRef.current = null;
    setUser(null);
    setProfile(null);
    setError(null);
    await supabase.auth.signOut();
  }, []);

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
      signIn,
      signUp,
      signOut,
      refreshProfile,
    }),
    [user, profile, loading, error, isAdmin, isApprovedDriver, signIn, signUp, signOut, refreshProfile],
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
