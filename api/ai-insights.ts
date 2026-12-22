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
  body?: unknown;
  on?: (event: string, listener: (chunk: unknown) => void) => void;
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

/**
 * Parse le corps JSON de manière compatible avec tous les runtimes Node/Vercel
 * (corps déjà parsé, chaîne brute, ou flux ReadableStream `req.on('data')`).
 */
async function readRequestBody(req: ServerlessRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body);
    }
    return req.body;
  }

  if (typeof req.on !== 'function') {
    return undefined;
  }

  return await new Promise<unknown>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on?.('data', (chunk: unknown) => {
      chunks.push(
        typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk as Uint8Array)
      );
    });
    req.on?.('end', () => {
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
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  try {
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Méthode non autorisée.' });
      return;
    }

    const apiKey = getConfiguredGeminiApiKey();
    if (!apiKey) {
      const detectedGeminiKeys = Object.keys(process.env)
        .filter((k) => k.toUpperCase().includes('GEMINI'))
        .map((k) => {
          const len = (process.env[k] ?? '').trim().length;
          return `${k}(${len > 0 ? 'non-vide' : 'vide'})`;
        });
      const vercelEnv = process.env.VERCEL_ENV || 'inconnu';
      res.status(503).json({
        error: `La clé GEMINI_API_KEY est absente côté serveur (env: ${vercelEnv}, clés détectées: ${
          detectedGeminiKeys.length > 0 ? detectedGeminiKeys.join(', ') : 'aucune'
        }). Vérifiez le bon projet Vercel, cochez Production + Preview, puis redéployez sans cache.`,
      });
      return;
    }

    let parsedBody: unknown;
    try {
      parsedBody = await readRequestBody(req);
    } catch {
      res.status(400).json({ error: 'Corps JSON invalide.' });
      return;
    }

    const summary = parsedBody as Partial<AnalyticsSummaryPayload> | undefined;
    if (!summary || typeof summary.totalFocusSessions !== 'number') {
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
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur interne lors de l’appel à Gemini.';
    res.status(502).json({ error: message });
  }
}
