/**
 * @fileoverview Local Development & Preview Server (`server.ts`).
 *
 * Architectural Note:
 * This Express server exists purely to serve the Vite SPA + `/api/*` bridge on
 * a single port (3000) in local development and AI Studio preview.
 * On Vercel, `/api/*` executes via `api/index.ts` as stateless serverless functions
 * and static assets are served from `dist/`. Neither environment relies on
 * persistent WebSocket servers or long-running background consensus loops.
 */

import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { handleApiRequest } from './src/server/apiRouter';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '2mb' }));

  // Mount the shared serverless API router under /api (Express 4 compatible)
  app.use('/api', async (req, res) => {
    const result = await handleApiRequest({
      method: req.method,
      path: req.path,
      body: (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>,
    });
    res.status(result.status).json(result.body);
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXUS REGISTRY server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
