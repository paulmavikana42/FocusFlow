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

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  const name =
    typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message)
      : String(err);
  const lower = `${name} ${message}`.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('authretryablefetcherror') ||
    lower.includes('fetch') ||
    lower.includes('timeout') ||
    lower.includes('econnrefused') ||
    lower.includes('offline')
  );
}

let inFlightSessionRefresh: Promise<boolean> | null = null;

export const authService = {
  isRemoteAuthEnabled(): boolean {
    return isSupabaseConfigured && Boolean(supabase);
  },

  getCachedSession(): AuthSession | null {
    return readLocalSession();
  },

  async ensureFreshSession(forceRefresh = false): Promise<boolean> {
    if (!isSupabaseConfigured || !supabase) return true;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return false;
    }

    if (inFlightSessionRefresh) {
      return inFlightSessionRefresh;
    }

    inFlightSessionRefresh = (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        const currentSession = data?.session ?? null;

        if (!error && currentSession) {
          const expiresAtMs = (currentSession.expires_at ?? 0) * 1000;
          if (!forceRefresh && expiresAtMs > Date.now() + 90_000) {
            return true;
          }
        }

        // Token missing, expired, expiring soon, or forced refresh: refresh safely once
        const { data: refreshed, error: refreshErr } =
          await supabase.auth.refreshSession();
        if (!refreshErr && refreshed?.session) {
          const mapped = mapSupabaseSession(refreshed.session);
          if (mapped) {
            localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(mapped));
          }
          return true;
        }
        return Boolean(currentSession && !error);
      } catch {
        return false;
      }
    })().finally(() => {
      inFlightSessionRefresh = null;
    });

    return inFlightSessionRefresh;
  },

  async getSession(): Promise<AuthSession | null> {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!error && data.session) {
          const mapped = mapSupabaseSession(data.session);
          if (mapped) {
            localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(mapped));
            return mapped;
          }
        }
        if (error) {
          // Preserve cached session if getSession failed (e.g. LTE/network drop during refresh)
          return readLocalSession();
        }
        if (!data.session) {
          const cached = readLocalSession();
          if (cached) {
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              return cached;
            }
            const recovered = await this.ensureFreshSession(true);
            if (recovered) {
              return readLocalSession();
            }
            // Keep cached session if offline/transient failure; explicit logout handles clearing
            return cached;
          }
          return null;
        }
      } catch {
        return readLocalSession();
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
    localStorage.removeItem('focusflow_ai_insights_v1');
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Offline logout already cleared local session
      }
    }
  },

  onAuthStateChange(callback: (session: AuthSession | null) => void): () => void {
    if (!isSupabaseConfigured || !supabase) {
      return () => {};
    }

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        localStorage.removeItem(AUTH_STORAGE_KEY);
        localStorage.removeItem('focusflow_ai_insights_v1');
        callback(null);
        return;
      }

      const mapped = mapSupabaseSession(session);
      if (mapped) {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(mapped));
        callback(mapped);
        return;
      }

      // Non-explicit null session (e.g. network drop during token refresh): keep cached session
      const cached = readLocalSession();
      if (cached) {
        callback(cached);
      } else {
        callback(null);
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  },
};