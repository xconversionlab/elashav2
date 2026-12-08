import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/types';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, firstName: string, lastName: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const requestVersion = useRef(0);
  const currentUserId = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let deferred: ReturnType<typeof setTimeout> | undefined;
    // INITIAL_SESSION provides the starting session; avoid racing getSession
    // against an account switch or logout.
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!active) return;
      const nextUser = newSession?.user ?? null;
      const nextId = nextUser?.id ?? null;
      setSession(newSession);
      setUser(nextUser);
      if (deferred) clearTimeout(deferred);
      const version = ++requestVersion.current;
      const identityChanged = currentUserId.current !== nextId;
      if (identityChanged) {
        currentUserId.current = nextId;
        setProfile(null);
      }
      if (!nextId) { setLoading(false); return; }
      if (identityChanged || _event === 'INITIAL_SESSION') setLoading(true);
      // Leave the auth callback before making another Supabase request.
      deferred = setTimeout(() => {
        void queryProfile(nextId, version);
      }, 0);
    });
    return () => {
      active = false;
      // Invalidate in-flight requests on unmount rather than capturing an old version.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      ++requestVersion.current;
      if (deferred) clearTimeout(deferred);
      listener.subscription.unsubscribe();
    };
  }, []);

  async function queryProfile(userId: string, version: number) {
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (version === requestVersion.current && currentUserId.current === userId) {
        setProfile(error ? null : data as Profile | null);
        setLoading(false);
      }
    } catch {
      if (version === requestVersion.current) { setProfile(null); setLoading(false); }
    }
  }

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  }

  async function signUp(email: string, password: string, firstName: string, lastName: string) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { first_name: firstName, last_name: lastName } },
    });
    if (error) return { error: error.message, needsConfirmation: false };
    // The handle_new_user trigger creates the profile row. The fallback upsert
    // covers projects where that trigger is not installed; it only works with a
    // session, so it is skipped while email confirmation is pending.
    if (data.session) {
      await supabase.from('profiles').upsert({
        id: data.user!.id,
        first_name: firstName,
        last_name: lastName,
      });
    }
    return { error: null, needsConfirmation: !data.session };
  }

  async function signOut() {
    await supabase.auth.signOut();
    ++requestVersion.current;
    currentUserId.current = null;
    setProfile(null);
  }

  async function refreshProfile() {
    if (user) await queryProfile(user.id, ++requestVersion.current);
  }

  return (
    <AuthContext.Provider value={{ session, user, profile, loading, signIn, signUp, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
