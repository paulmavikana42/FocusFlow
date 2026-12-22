/**
 * @file src/lib/supabase.ts
 * @description Initialisation du client Supabase avec garde-fou de timeout réseau.
 *
 * Si `VITE_SUPABASE_URL` ou `VITE_SUPABASE_ANON_KEY` est absent, `supabase` vaut `null`
 * et l'application bascule automatiquement sur le mode local (`localStorage`).
 *
 * Pourquoi un wrapper `fetchWithTimeout` (5 s) ?
 * Sur réseau mobile instable (LTE faible / métro), les requêtes Supabase peuvent rester
 * suspendues longtemps avant d'échouer. L'annulation rapide via `AbortController` permet
 * à `authService` et `metricsService` de retomber instantanément sur le cache local
 * et la file de synchronisation hors-ligne (`focusflow_sync_queue_v1`).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** `true` lorsque l'URL et la clé anonyme Supabase sont présentes dans l'environnement Vite. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const SUPABASE_FETCH_TIMEOUT_MS = 5000;

/** Wrapper `fetch` imposant un timeout de 5 s tout en respectant un éventuel `AbortSignal` externe. */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const externalSignal = init?.signal;

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener(
        'abort',
        () => controller.abort(externalSignal.reason),
        { once: true }
      );
    }
  }

  const timeoutId = setTimeout(() => {
    controller.abort(new DOMException('Supabase request timed out', 'TimeoutError'));
  }, SUPABASE_FETCH_TIMEOUT_MS);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
};

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
      global: {
        fetch: fetchWithTimeout,
      },
    })
  : null;