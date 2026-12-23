/**
 * @file src/services/authService.ts
 * @description Couche d'authentification hybride Supabase + cache local résilient hors-ligne.
 *
 * Principes clés :
 * - Si Supabase n'est pas configuré (`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`),
 *   bascule sur une session de démonstration locale (`localStorage`).
 * - En cas de coupure réseau pendant `getSession()` ou un rafraîchissement de jeton JWT,
 *   conserve la session mise en cache (`focusflow_auth_session_v1`) pour ne jamais déconnecter
 *   brutalement l'utilisateur hors-ligne. Seul un `SIGNED_OUT` explicite ou `logout()` purge la session.
 * - Déduplique les rafraîchissements JWT concurrents via `inFlightSessionRefresh`.
 * - Nettoie l'ensemble des données locales liées au compte (tâches, sessions, réglages,
 *   file de synchro, état du minuteur, tags de notifications et cache IA) uniquement lors
 *   d'une déconnexion explicite (`logout()` ou `SIGNED_OUT`) afin d'éviter toute fuite entre comptes.
 */
import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const AUTH_STORAGE_KEY = 'focusflow_auth_session_v1';
const USER_SCOPED_STORAGE_KEYS = [
  'focusflow_tasks_v1',
  'focusflow_sessions_v1',
  'focusflow_settings_v1',
  'focusflow_sync_queue_v1',
  'focusflow_timer_state_v1',
  'focusflow_fired_notif_tags_v1',
  'focusflow_ai_insights_v1',
] as const;

function clearUserDataOnExplicitLogout(): void {
  localStorage.removeItem(AUTH_STORAGE_KEY);
  for (const key of USER_SCOPED_STORAGE_KEYS) {
    localStorage.removeItem(key);
  }
}

function getSafeRedirectUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const { protocol, origin } = window.location;
  if (protocol === 'http:' || protocol === 'https:') {
    return `${origin}/`;
  }
  return undefined;
}

/** Représentation locale minimaliste d'une session utilisateur authentifiée. */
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

/**
 * Détermine si une erreur correspond probablement à une indisponibilité réseau ou un timeout
 * (utilisé à la fois par `metricsService` pour la file de sync et pour le fallback IA local).
 */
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
  /** Indique si l'authentification distante Supabase est active. */
  isRemoteAuthEnabled(): boolean {
    return isSupabaseConfigured && Boolean(supabase);
  },

  /** Lit immédiatement la session en cache (`localStorage`) pour un bootstrap UI sans flash. */
  getCachedSession(): AuthSession | null {
    return readLocalSession();
  },

  /**
   * Garantit un jeton JWT valide (marge de sécurité de 90 s avant expiration).
   * Déduplique les appels parallèles via `inFlightSessionRefresh`.
   */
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

  /**
   * Récupère la session active depuis Supabase et retombe sur le cache local
   * en cas d'erreur réseau transitoire ou de mode hors-ligne.
   */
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

      const redirectUrl = getSafeRedirectUrl();
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        ...(redirectUrl ? { options: { emailRedirectTo: redirectUrl } } : {}),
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
      const redirectUrl = getSafeRedirectUrl();
      const { error } = await supabase.auth.resetPasswordForEmail(
        cleanEmail,
        redirectUrl ? { redirectTo: redirectUrl } : undefined
      );
      if (error) {
        throw new Error(error.message);
      }
    }
  },

  /** Déconnecte l'utilisateur et purge l'ensemble des données locales liées au compte. */
  async logout(): Promise<void> {
    clearUserDataOnExplicitLogout();
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Offline logout already cleared local session
      }
    }
  },

  /**
   * S'abonne aux transitions d'état d'authentification Supabase.
   * Ignore les sessions `null` non accompagnées d'un `SIGNED_OUT` explicite si un cache existe.
   */
  onAuthStateChange(callback: (session: AuthSession | null) => void): () => void {
    if (!isSupabaseConfigured || !supabase) {
      return () => {};
    }

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        clearUserDataOnExplicitLogout();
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