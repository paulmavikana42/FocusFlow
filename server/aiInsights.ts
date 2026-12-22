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

/**
 * Traite une requête analytique du Coach IA et appelle Gemini.
 *
 * Codes HTTP retournés :
 * - `200` : JSON structuré `AiInsightsResult` prêt à afficher.
 * - `400` : corps JSON invalide (`totalFocusSessions` manquant ou non numérique).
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

  const summary = rawBody as Partial<AnalyticsSummaryPayload> | undefined;
  if (!summary || typeof summary.totalFocusSessions !== 'number') {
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
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de l’analyse Gemini.';
    return {
      status: 502,
      body: { error: message },
    };
  }
}
