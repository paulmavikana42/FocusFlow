import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
  avgEstimatedAbandoned: number;
}

function getConfiguredApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY?.trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return raw;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  app.post('/api/ai-insights', async (req, res) => {
    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      res.json({ fallback: true });
      return;
    }

    const summary = req.body as Partial<AnalyticsSummaryPayload> | undefined;
    if (!summary || typeof summary.totalFocusSessions !== 'number') {
      res.status(400).json({ error: 'Données analytiques invalides.' });
      return;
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
        'Rédige une analyse structurée en français, concise, bienveillante et actionnable.',
        'Contraintes : chaque titre fait 2 à 5 mots ; chaque corps fait 2 phrases courtes maximum, en citant des chiffres précis.',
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
                description: 'Analyse de la régularité, du taux de réussite et du créneau horaire pic.',
              },
              tasksTitle: {
                type: Type.STRING,
                description: 'Titre court sur le ratio tâches complétées/abandonnées et estimations.',
              },
              tasksBody: {
                type: Type.STRING,
                description: 'Analyse entre temps estimé en Pomodoros et temps réel.',
              },
              recommendationTitle: {
                type: Type.STRING,
                description: 'Titre court de la recommandation prioritaire.',
              },
              recommendationBody: {
                type: Type.STRING,
                description: 'Conseil concret et immédiatement applicable pour la prochaine session.',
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

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Réponse vide du service IA.' });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, string>;
      res.json({
        regularityTitle: parsed.regularityTitle,
        regularityBody: parsed.regularityBody,
        tasksTitle: parsed.tasksTitle,
        tasksBody: parsed.tasksBody,
        recommendationTitle: parsed.recommendationTitle,
        recommendationBody: parsed.recommendationBody,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Erreur lors de l’analyse IA.';
      res.status(502).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    if (process.env.DISABLE_HMR === undefined) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build introuvable.');
      }
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`FocusFlow server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
