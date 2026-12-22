/**
 * @file server.ts
 * @description Point d'entrée serveur Node.js / Express de FocusFlow.
 *
 * Responsabilités :
 * - Expose la route `POST /api/ai-insights` (et son pré-vol `OPTIONS` CORS pour
 *   l'application Windows Electron qui appelle une API distante via `VITE_API_BASE_URL`).
 * - En développement (`NODE_ENV !== 'production'`), monte Vite en mode middleware
 *   (`middlewareMode: true`) sur le même serveur HTTP (port 3000 par défaut).
 * - En production, sert le bundle statique compilé dans `dist/` avec fallback SPA
 *   vers `dist/index.html` pour toutes les routes non-API.
 *
 * Note importante : sur Vercel, `/api/ai-insights` n'est PAS exécuté via ce fichier
 * mais via la fonction serverless autonome `api/ai-insights.ts`.
 */
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleAiInsightsRequest } from './server/aiInsights';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Initialise Express, les routes API, le middleware Vite (dev) ou les fichiers statiques (prod). */
async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  // Pré-vol CORS nécessaire pour les requêtes cross-origin (ex: app desktop Electron -> serveur API)
  app.options('/api/ai-insights', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  });

  // Délègue toute la logique Gemini à server/aiInsights.ts pour garder ce fichier minimal
  app.post('/api/ai-insights', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const result = await handleAiInsightsRequest(req.body);
    res.status(result.status).json(result.body);
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    // HMR désactivé par défaut pour éviter les rechargements parasites en environnement conteneurisé / AI Studio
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
