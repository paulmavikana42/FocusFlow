/**
 * @file api/ai-insights.ts
 * @description Fonction Serverless Vercel autonome exposant `POST /api/ai-insights`.
 *
 * Pourquoi ce fichier est-il volontairement dupliqué/autonome (sans import depuis `../server/aiInsights`) ?
 * Le projet déclare `"type": "module"` dans `package.json`. Sur Vercel, un import TypeScript
 * relatif sans extension `.js` en dehors du dossier `api/` provoque des plantages `500` non-JSON
 * au démarrage de la fonction. Garder ce handler 100 % autonome garantit un déploiement fiable.
 *
 * Contrat partagé avec `server/aiInsights.ts` :
 * - Toute évolution du prompt, du modèle (`gemini-4-hydrogen`), de `thinkingLevel` (`LOW`) ou du
 *   `responseSchema` doit être répercutée dans les deux fichiers.
 * - Retourne toujours du JSON (avec `Content-Type: application/json; charset=utf-8`), y compris
 *   sur erreur (`503` si `GEMINI_API_KEY` absente avec diagnostic des variables contenant `GEMINI`,
 *   `400` payload invalide, `405` méthode non autorisée, `502` erreur Gemini).
 * - Les requêtes vers `/api/*` sont exclues du cache PWA dans `vite.config.ts` (`NetworkOnly`).
 */
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

let cachedClientKey: string | null = null;
let cachedClient: GoogleGenAI | null = null;

/** Retourne une instance `GoogleGenAI` mise en cache tant que la clé API reste identique. */
function getGeminiClient(apiKey: string): GoogleGenAI {
  if (cachedClient && cachedClientKey === apiKey) {
    return cachedClient;
  }
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedClientKey = apiKey;
  return cachedClient;
}

interface ServerlessRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  body?: unknown;
  on?: (event: string, listener: (chunk: unknown) => void) => void;
  destroy?: () => void;
}

interface ServerlessResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ServerlessResponse;
  json: (payload: unknown) => void;
  end: () => void;
}

interface AnalyticsSummaryPayload {
  totalFocusSessions: number;
  completedFocusSessions: number;
  skippedOrResetSessions: number;
  successRatePercent: number;
  totalFocusHours: number;
  currentStreakDays: number;
  activeDaysLast14: number;
  peakHourWindow: string;
  completedTasksCount: number;
  abandonedTasksCount: number;
  pendingTasksCount: number;
  taskCompletionRatePercent: number;
  estimatedVsCompletedRatio: number;
  avgEstimatedCompleted: number;
  avgActualCompleted?: number;
  avgEstimatedAbandoned: number;
}

const MAX_BODY_BYTES = 8 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const PEAK_HOUR_WINDOW_RE = /^\d{2}h–\d{2}h$/;
const rateLimitBuckets = new Map<string, number[]>();

function getHeader(req: ServerlessRequest, name: string): string | undefined {
  const raw = req.headers?.[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === 'string' ? raw : undefined;
}

function isAllowedOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  if (origin === 'app://focusflow') return true;

  try {
    const parsed = new URL(origin);
    if (host && parsed.host.toLowerCase() === host.toLowerCase()) {
      return true;
    }
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    return false;
  }

  const configured = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return configured.includes(origin);
}

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitBuckets.get(clientKey) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitBuckets.set(clientKey, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  rateLimitBuckets.set(clientKey, timestamps);

  if (rateLimitBuckets.size > 500) {
    for (const [k, list] of rateLimitBuckets.entries()) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        rateLimitBuckets.delete(k);
      } else {
        rateLimitBuckets.set(k, fresh);
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

function clampFinite(value: unknown, min: number, max: number, fallback = 0, decimals = 0): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const clamped = Math.min(max, Math.max(min, value));
  if (decimals === 0) return Math.round(clamped);
  const factor = 10 ** decimals;
  return Math.round(clamped * factor) / factor;
}

/** Valide et reconstruit uniquement les 16 métriques numériques autorisées (anti prompt-injection). */
function sanitizeAnalyticsSummary(raw: unknown): AnalyticsSummaryPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;

  if (typeof src.totalFocusSessions !== 'number' || !Number.isFinite(src.totalFocusSessions)) {
    return null;
  }

  const totalFocusSessions = clampFinite(src.totalFocusSessions, 0, 1_000_000);
  const completedFocusSessions = clampFinite(src.completedFocusSessions, 0, 1_000_000);
  const skippedOrResetSessions = clampFinite(src.skippedOrResetSessions, 0, 1_000_000);
  const successRatePercent = clampFinite(src.successRatePercent, 0, 100);
  const totalFocusHours = clampFinite(src.totalFocusHours, 0, 100_000, 0, 1);
  const currentStreakDays = clampFinite(src.currentStreakDays, 0, 10_000);
  const activeDaysLast14 = clampFinite(src.activeDaysLast14, 0, 14);
  const completedTasksCount = clampFinite(src.completedTasksCount, 0, 1_000_000);
  const abandonedTasksCount = clampFinite(src.abandonedTasksCount, 0, 1_000_000);
  const pendingTasksCount = clampFinite(src.pendingTasksCount, 0, 1_000_000);
  const taskCompletionRatePercent = clampFinite(src.taskCompletionRatePercent, 0, 100);
  const estimatedVsCompletedRatio = clampFinite(src.estimatedVsCompletedRatio, 0, 100, 1, 2);
  const avgEstimatedCompleted = clampFinite(src.avgEstimatedCompleted, 0, 999, 0, 1);
  const avgActualCompleted = clampFinite(src.avgActualCompleted, 0, 999, 0, 1);
  const avgEstimatedAbandoned = clampFinite(src.avgEstimatedAbandoned, 0, 999, 0, 1);

  if (
    totalFocusSessions === null ||
    completedFocusSessions === null ||
    skippedOrResetSessions === null ||
    successRatePercent === null ||
    totalFocusHours === null ||
    currentStreakDays === null ||
    activeDaysLast14 === null ||
    completedTasksCount === null ||
    abandonedTasksCount === null ||
    pendingTasksCount === null ||
    taskCompletionRatePercent === null ||
    estimatedVsCompletedRatio === null ||
    avgEstimatedCompleted === null ||
    avgActualCompleted === null ||
    avgEstimatedAbandoned === null
  ) {
    return null;
  }

  const rawWindow = typeof src.peakHourWindow === 'string' ? src.peakHourWindow.trim() : '';
  const peakHourWindow = PEAK_HOUR_WINDOW_RE.test(rawWindow) ? rawWindow : '10h–12h';

  return {
    totalFocusSessions,
    completedFocusSessions,
    skippedOrResetSessions,
    successRatePercent,
    totalFocusHours,
    currentStreakDays,
    activeDaysLast14,
    peakHourWindow,
    completedTasksCount,
    abandonedTasksCount,
    pendingTasksCount,
    taskCompletionRatePercent,
    estimatedVsCompletedRatio,
    avgEstimatedCompleted,
    avgActualCompleted,
    avgEstimatedAbandoned,
  };
}

function formatSafeGeminiError(error: unknown): string {
  const raw = error instanceof Error ? error.message.toLowerCase() : '';
  if (raw.includes('quota') || raw.includes('resource_exhausted') || raw.includes('429')) {
    return 'Quota Gemini temporairement atteint. Réessayez dans quelques instants.';
  }
  if (raw.includes('api key') || raw.includes('unauthenticated') || raw.includes('401') || raw.includes('403')) {
    return 'Clé API Gemini invalide ou non autorisée côté serveur.';
  }
  return 'Le service d’analyse Gemini est momentanément indisponible.';
}

/** Lit `GEMINI_API_KEY` en ignorant les chaînes vides et le placeholder `MY_GEMINI_API_KEY`. */
function getConfiguredGeminiApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY?.trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return raw;
}

/** Supprime d'éventuelles balises Markdown ```json ... ``` renvoyées malgré `responseMimeType`. */
function stripMarkdownFences(text: string): string {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

class PayloadTooLargeError extends Error {
  constructor() {
    super('PAYLOAD_TOO_LARGE');
  }
}

/**
 * Parse le corps JSON de manière compatible avec tous les runtimes Node/Vercel
 * tout en appliquant une limite stricte de 8 Ko pour prévenir l'épuisement mémoire.
 */
async function readRequestBody(req: ServerlessRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
        throw new PayloadTooLargeError();
      }
      return JSON.parse(req.body);
    }
    const serialized = JSON.stringify(req.body);
    if (serialized && Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    return req.body;
  }

  if (typeof req.on !== 'function') {
    return undefined;
  }

  return await new Promise<unknown>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let aborted = false;

    req.on?.('data', (chunk: unknown) => {
      if (aborted) return;
      const buf =
        typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk as Uint8Array);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        aborted = true;
        req.destroy?.();
        reject(new PayloadTooLargeError());
        return;
      }
      chunks.push(buf);
    });
    req.on?.('end', () => {
      if (aborted) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on?.('error', (err: unknown) => {
      if (aborted) return;
      reject(err);
    });
  });
}

/**
 * Point d'entrée Serverless Vercel pour `POST /api/ai-insights` (et pré-vol CORS `OPTIONS`).
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  const origin = getHeader(req, 'origin');
  const host = getHeader(req, 'x-forwarded-host') ?? getHeader(req, 'host');
  const originAllowed = isAllowedOrigin(origin, host);

  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (origin && originAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  try {
    if (req.method === 'OPTIONS') {
      if (origin && !originAllowed) {
        res.status(403).json({ error: 'Origine non autorisée.' });
        return;
      }
      res.status(204).end();
      return;
    }

    if (origin && !originAllowed) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Méthode non autorisée.' });
      return;
    }

    const forwardedFor = getHeader(req, 'x-forwarded-for');
    const clientIp =
      (forwardedFor ? forwardedFor.split(',')[0].trim() : '') ||
      req.socket?.remoteAddress ||
      'unknown';
    const limit = checkRateLimit(clientIp);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: 'Trop de requêtes vers le Coach IA. Veuillez patienter un instant avant de réessayer.',
      });
      return;
    }

    const apiKey = getConfiguredGeminiApiKey();
    if (!apiKey) {
      res.status(503).json({
        error:
          'La clé GEMINI_API_KEY n’est pas configurée côté serveur. Vérifiez les variables d’environnement du projet (Production et Preview), puis redéployez sans cache.',
      });
      return;
    }

    let parsedBody: unknown;
    try {
      parsedBody = await readRequestBody(req);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        res.status(413).json({ error: 'Requête trop volumineuse.' });
        return;
      }
      res.status(400).json({ error: 'Corps JSON invalide.' });
      return;
    }

    const summary = sanitizeAnalyticsSummary(parsedBody);
    if (!summary) {
      res.status(400).json({ error: 'Données analytiques invalides.' });
      return;
    }

    const ai = getGeminiClient(apiKey);

    const prompt = [
      'Analyse ces métriques FocusFlow (Pomodoro + tâches) en français, de façon concise, pédagogue et actionnable.',
      'Règles : titres de 2 à 5 mots ; corps de 2 phrases courtes max avec chiffres exacts ; aucun émoji.',
      'Pour "tasksBody", explique concrètement le rapport entre Pomodoros réels (avgActualCompleted) et estimés (avgEstimatedCompleted) ainsi que le % (estimatedVsCompletedRatio * 100), pour que l’utilisateur comprenne s’il va plus vite, pile dans les temps ou moins vite que prévu.',
      `Données : ${JSON.stringify(summary)}`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
        systemInstruction:
          'Tu es un coach de productivité expert en méthode Pomodoro. Réponds uniquement en JSON valide en français, sans markdown.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            regularityTitle: {
              type: Type.STRING,
              description: 'Titre court sur la régularité et le rythme.',
            },
            regularityBody: {
              type: Type.STRING,
              description:
                'Analyse de la régularité, du taux de réussite et du créneau horaire pic.',
            },
            tasksTitle: {
              type: Type.STRING,
              description:
                'Titre court sur le taux de tâches abouties et le réalisme des estimations.',
            },
            tasksBody: {
              type: Type.STRING,
              description:
                'Explication pédagogique comparant le nombre moyen de Pomodoros réels vs estimés par tâche clôturée et ce que cela signifie.',
            },
            recommendationTitle: {
              type: Type.STRING,
              description: 'Titre court de la recommandation prioritaire.',
            },
            recommendationBody: {
              type: Type.STRING,
              description:
                'Conseil concret et immédiatement applicable pour la prochaine session.',
            },
          },
          required: [
            'regularityTitle',
            'regularityBody',
            'tasksTitle',
            'tasksBody',
            'recommendationTitle',
            'recommendationBody',
          ],
        },
      },
    });

    const cleanedText = stripMarkdownFences(response.text ?? '');
    if (!cleanedText) {
      res.status(502).json({ error: 'Réponse vide du service Gemini.' });
      return;
    }

    const parsed = JSON.parse(cleanedText) as Record<string, string>;
    if (!parsed.regularityBody || !parsed.tasksBody || !parsed.recommendationBody) {
      res.status(502).json({ error: 'Réponse incomplète du service Gemini.' });
      return;
    }

    res.status(200).json({
      regularityTitle: parsed.regularityTitle || 'Régularité & Rythme',
      regularityBody: parsed.regularityBody,
      tasksTitle: parsed.tasksTitle || 'Tâches & Estimation',
      tasksBody: parsed.tasksBody,
      recommendationTitle:
        parsed.recommendationTitle || 'Recommandation actionnable',
      recommendationBody: parsed.recommendationBody,
    });
  } catch (error) {
    console.error('[api/ai-insights] Upstream error:', error);
    res.status(502).json({ error: formatSafeGeminiError(error) });
  }
}
