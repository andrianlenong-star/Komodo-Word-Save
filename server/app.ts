import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { initDatabase } from './db.js';
import { registerRoutes } from './routes.js';

/**
 * Normalizes Vercel rewrite URLs (e.g., `/api?__api_path=public/catalog&grade=4`)
 * back to the canonical `/api/public/catalog?grade=4` path expected by Express routes.
 */
export function normalizeVercelApiUrl(rawUrl: string): string {
  if (!rawUrl) return '/';
  const parsed = new URL(rawUrl, 'http://localhost');
  const rewrittenPath = parsed.searchParams.get('__api_path');

  if (rewrittenPath !== null) {
    parsed.searchParams.delete('__api_path');
    const cleanSubpath = rewrittenPath.replace(/^\/+/, '');
    const targetPath = cleanSubpath ? `/api/${cleanSubpath}` : '/api';
    const qs = parsed.searchParams.toString();
    return qs ? `${targetPath}?${qs}` : targetPath;
  }

  return rawUrl;
}

export function createApiApp(): Express {
  initDatabase();

  const app = express();
  app.set('trust proxy', 1);

  app.use((req: Request, _res: Response, next: NextFunction) => {
    const normalized = normalizeVercelApiUrl(req.url);
    if (normalized !== req.url) {
      req.url = normalized;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  registerRoutes(app);

  // Return JSON 404 for unknown /api routes rather than HTML fallback
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Consistent JSON error response handler for unhandled route errors
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  });

  return app;
}
