import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { initDatabase } from './server/db';
import { setupRealtimeWebSocket } from './server/realtime';
import { registerRoutes } from './server/routes';

async function bootstrap() {
  initDatabase();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  registerRoutes(app);

  const server = http.createServer(app);
  setupRealtimeWebSocket(server);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`EduZone Komodo Word Rescue server running on http://0.0.0.0:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
