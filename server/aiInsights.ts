import { GoogleGenAI, Type } from '@google/genai';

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

export interface AiInsightsResult {
  regularityTitle: string;
  regularityBody: string;
  tasksTitle: string;
  tasksBody: string;
  recommendationTitle: string;
  recommendationBody: string;
}

export interface AiInsightsHttpResponse {
  status: number;
  body: AiInsightsResult | { error: string };
}

export function getConfiguredGeminiApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY?.trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return raw;
}

function stripMarkdownFences(text: string): string {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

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
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = [
      'Analyse ces métriques Pomodoro et de gestion de tâches pour un utilisateur de FocusFlow.',
      'Rédige une analyse structurée en français, concise, pédagogique et actionnable.',
      'Contraintes :',
      '- Chaque titre fait 2 à 5 mots.',
      '- Chaque corps fait 2 phrases courtes maximum, en citant des chiffres précis.',
      '- Pour "tasksBody", sois très pédagogue : explique concrètement le rapport entre les Pomodoros réellement effectués (avgActualCompleted) et les Pomodoros estimés (avgEstimatedCompleted) ainsi que le pourcentage (estimatedVsCompletedRatio * 100), afin que l’utilisateur comprenne immédiatement s’il termine plus vite que prévu, dans les temps ou plus lentement que prévu (ex : "En moyenne, vous terminez une tâche en X Pomodoro(s) au lieu de Y prévu(s)...").',
      '- N’utilise pas d’émojis.',
      `Métriques : ${JSON.stringify(summary)}`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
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
