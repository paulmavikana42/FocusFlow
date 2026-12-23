/**
 * @file server/aiInsights.ts
 * @description Gestionnaire serveur partagé (utilisé par Express dans `server.ts`)
 * pour l'endpoint `POST /api/ai-insights`.
 *
 * Points clés d'architecture :
 * - Reçoit un condensé statistique anonymisé (`AnalyticsSummaryPayload`) : aucun titre
 *   de tâche, aucun e-mail et aucune session brute ne quitte le client.
 * - Réutilise un singleton `GoogleGenAI` mis en cache tant que `GEMINI_API_KEY` ne change pas,
 *   afin de limiter le surcoût d'initialisation entre requêtes.
 * - Utilise le modèle `gemini-4-hydrogen` avec `ThinkingLevel.LOW` pour privilégier
 *   la réactivité tout en conservant un coaching concis et fiable.
 * - Impose un `responseSchema` JSON strict (6 champs en français).
 * - Ne masque jamais une erreur réelle : renvoie `503` si la clé est absente,
 *   `400` si le payload est invalide, et `502` si l'API Gemini échoue.
 *
 * Attention : ce fichier est dupliqué de manière autonome dans `api/ai-insights.ts`
 * car le runtime serverless Vercel en ESM (`"type": "module"`) résout mal les imports
 * TypeScript relatifs sans extension hors du dossier `api/`. Toute modification de prompt,
 * de schéma ou de modèle doit être répercutée dans les deux fichiers.
 */
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

let cachedClientKey: string | null = null;
let cachedClient: GoogleGenAI | null = null;

/**
 * Retourne une instance `GoogleGenAI` mise en cache pour la clé API courante.
 */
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

/** Résumé numérique anonymisé envoyé par `metricsService.generateAIInsights()`. */
export interface AnalyticsSummaryPayload {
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

/** Structure JSON exacte renvoyée au frontend (3 axes de coaching : titre + corps). */
export interface AiInsightsResult {
  regularityTitle: string;
  regularityBody: string;
  tasksTitle: string;
  tasksBody: string;
  recommendationTitle: string;
  recommendationBody: string;
}

/** Réponse HTTP normalisée retournée à la couche Express. */
export interface AiInsightsHttpResponse {
  status: number;
  body: AiInsightsResult | { error: string };
}

/**
 * Lit `GEMINI_API_KEY` côté serveur en rejetant les valeurs vides ou le placeholder
 * d'exemple `MY_GEMINI_API_KEY`.
 */
export function getConfiguredGeminiApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY?.trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return raw;
}

/** Retire d'éventuelles balises Markdown ```json ... ``` autour du texte renvoyé par le modèle. */
function stripMarkdownFences(text: string): string {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

const PEAK_HOUR_WINDOW_RE = /^\d{2}h–\d{2}h$/;

function clampFinite(value: unknown, min: number, max: number, fallback = 0, decimals = 0): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const clamped = Math.min(max, Math.max(min, value));
  if (decimals === 0) return Math.round(clamped);
  const factor = 10 ** decimals;
  return Math.round(clamped * factor) / factor;
}

/**
 * Valide et reconstruit un objet strictement typé contenant uniquement les 16 métriques
 * numériques autorisées (bloque toute injection de propriétés arbitraires dans le prompt Gemini).
 */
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

/** Mappe les erreurs amont Gemini vers un message utilisateur sûr sans fuite technique. */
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

/**
 * Traite une requête analytique du Coach IA et appelle Gemini.
 *
 * Codes HTTP retournés :
 * - `200` : JSON structuré `AiInsightsResult` prêt à afficher.
 * - `400` : corps JSON invalide ou champs hors bornes.
 * - `503` : `GEMINI_API_KEY` non configurée côté serveur.
 * - `502` : réponse vide/incomplète ou erreur amont de l'API Gemini.
 */
export async function handleAiInsightsRequest(
  rawBody: unknown
): Promise<AiInsightsHttpResponse> {
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) {
    return {
      status: 503,
      body: {
        error:
          'La clé GEMINI_API_KEY n’est pas configurée côté serveur. Ajoutez-la dans les variables d’environnement pour activer le Coach IA Gemini.',
      },
    };
  }

  const summary = sanitizeAnalyticsSummary(rawBody);
  if (!summary) {
    return {
      status: 400,
      body: { error: 'Données analytiques invalides.' },
    };
  }

  try {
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
      return {
        status: 502,
        body: { error: 'Réponse vide du service Gemini.' },
      };
    }

    const parsed = JSON.parse(cleanedText) as Partial<AiInsightsResult>;
    if (
      !parsed.regularityBody ||
      !parsed.tasksBody ||
      !parsed.recommendationBody
    ) {
      return {
        status: 502,
        body: { error: 'Réponse incomplète du service Gemini.' },
      };
    }

    return {
      status: 200,
      body: {
        regularityTitle: parsed.regularityTitle || 'Régularité & Rythme',
        regularityBody: parsed.regularityBody,
        tasksTitle: parsed.tasksTitle || 'Tâches & Estimation',
        tasksBody: parsed.tasksBody,
        recommendationTitle:
          parsed.recommendationTitle || 'Recommandation actionnable',
        recommendationBody: parsed.recommendationBody,
      },
    };
  } catch (error) {
    console.error('[server/aiInsights] Upstream error:', error);
    return {
      status: 502,
      body: { error: formatSafeGeminiError(error) },
    };
  }
}
