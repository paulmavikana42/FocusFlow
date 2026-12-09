import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const AUTH_STORAGE_KEY = 'focusflow_auth_session_v1';

export interface AuthSession {
  userId?: string;
  email: string;
  loggedInAt: string;
}

function mapSupabaseSession(session: Session | null): AuthSession | null {
  if (!session?.user) return null;
  return {
    userId: session.user.id,
    email: session.user.email ?? '',
    loggedInAt: new Date().toISOString(),
  };
}

function readLocalSession(): AuthSession | null {
  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export const authService = {
  isRemoteAuthEnabled(): boolean {
    return isSupabaseConfigured && Boolean(supabase);
  },

  async getSession(): Promise<AuthSession | null> {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.getSession();
      if (!error && data.session) {
        const mapped = mapSupabaseSession(data.session);
        if (mapped) {
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(mapped));
          return mapped;
        }
      }
      if (!error && !data.session) {
        localStorage.removeItem(AUTH_STORAGE_KEY);
        return null;
      }
    }
    return readLocalSession();
  },

  async login(email: string, password?: string): Promise<AuthSession> {
    const cleanEmail = email.trim();

    if (isSupabaseConfigured && supabase) {
      if (!password) {
        throw new Error('Veuillez saisir votre mot de passe.');
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        throw new Error(
          error.message === 'Invalid login credentials'
            ? 'Adresse e-mail ou mot de passe incorrect.'
            : error.message
        );
      }

      const mapped = mapSupabaseSession(data.session) ?? {
        userId: data.user?.id,
        email: data.user?.email ?? cleanEmail,
        loggedInAt: new Date().toISOString(),
      };
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(mapped));
      return mapped;
    }

    // Fallback mode démo local uniquement si Supabase n'est pas configuré
    const fallbackSession: AuthSession = {
      email: cleanEmail || 'nom@exemple.com',
      loggedInAt: new Date().toISOString(),
    };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fallbackSession));
    return fallbackSession;
  },


  async signup(email: string, password?: string): Promise<AuthSession | null> {
    const cleanEmail = email.trim();

    if (!cleanEmail) {
      throw new Error('Veuillez saisir votre adresse e-mail.');
    }

    if (isSupabaseConfigured && supabase) {
      if (!password) {
        throw new Error('Veuillez saisir un mot de passe.');
      }
      if (password.length < 6) {
        throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
      }

      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
        },
      });

      if (error) {
        throw new Error(error.message);
      }

      if (data.session) {
        const mapped = mapSupabaseSession(data.session) ?? {
          userId: data.user?.id,
          email: data.user?.email ?? cleanEmail,
          loggedInAt: new Date().toISOString(),
        };
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(mapped));
        return mapped;
      }

      return null;
    }

    const fallbackSession: AuthSession = {
      userId: `local_${Date.now()}`,
      email: cleanEmail,
      loggedInAt: new Date().toISOString(),
    };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fallbackSession));
    return fallbackSession;
  },
  
  async resetPassword(email: string): Promise<void> {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error("Veuillez saisir votre adresse e-mail.");
    }

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/`,
      });
      if (error) {
        throw new Error(error.message);
      }
    }
  },

  async logout(): Promise<void> {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
  },

  onAuthStateChange(callback: (session: AuthSession | null) => void): () => void {
    if (!isSupabaseConfigured || !supabase) {
      return () => {};
    }

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const mapped = mapSupabaseSession(session);
      if (mapped) {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(mapped));
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
      callback(mapped);
    });

    return () => {
      data.subscription.unsubscribe();
    };
  },
};