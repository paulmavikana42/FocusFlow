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

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const rateLimitBuckets = new Map<string, number[]>();

/** Vérifie si un client IP respecte le quota de requêtes sur la fenêtre glissante (1 min). */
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

  // Nettoyage opportuniste pour éviter une croissance mémoire infinie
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

/** Retourne true si l'en-tête Origin correspond à un appelant autorisé (same-origin, Electron, dev local, ou ALLOWED_ORIGINS). */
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

/** Initialise Express, les en-têtes de sécurité, les routes API et Vite (dev) ou dist/ (prod). */
async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // En-têtes de sécurité compatibles avec l'intégration iframe (pas de X-Frame-Options restrictif)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.use(express.json({ limit: '8kb' }));

  // Rejet propre des erreurs de parsing JSON ou de corps trop volumineux
  app.use(
    (
      err: { status?: number; type?: string } | undefined,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!err) return next();
      if (err.type === 'entity.too.large' || err.status === 413) {
        res.status(413).json({ error: 'Requête trop volumineuse.' });
        return;
      }
      if (err.status === 400 || err.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Corps JSON invalide.' });
        return;
      }
      next(err);
    }
  );

  // Pré-vol CORS restreint (same-origin, Electron app://focusflow, localhost, ALLOWED_ORIGINS)
  app.options('/api/ai-insights', (req, res) => {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    if (origin && isAllowedOrigin(origin, req.headers.host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.status(204).end();
      return;
    }
    if (!origin) {
      res.status(204).end();
      return;
    }
    res.status(403).json({ error: 'Origine non autorisée.' });
  });

  // Délègue toute la logique Gemini à server/aiInsights.ts avec CORS strict et limitation de débit
  app.post('/api/ai-insights', async (req, res) => {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');

    if (origin && !isAllowedOrigin(origin, req.headers.host)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const limit = checkRateLimit(clientIp);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: 'Trop de requêtes vers le Coach IA. Veuillez patienter un instant avant de réessayer.',
      });
      return;
    }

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
