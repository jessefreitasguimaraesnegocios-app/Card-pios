import { openStore, identity } from './storage.ts';
import { operate } from './operations.ts';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/.private', (_req, res) => {
    res.sendStatus(403);
  });
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, infinitePayConfigured: Boolean(process.env.INFINITEPAY_API_KEY) });
  });

  const run = operate(await openStore());
  const requests = new Map<string, number>();
  setInterval(() => requests.clear(), 60000).unref();
  app.post('/api/store/:id/:action', async (req, res) => {
    try {
      const { id, action } = req.params;
      if (!req.is('application/json')) {
        res.sendStatus(415);
        return;
      }
      if (['checkout', 'call', 'verify', 'webhook'].includes(action)) {
        const k = action + req.socket.remoteAddress;
        const n = (requests.get(k) || 0) + 1;
        requests.set(k, n);
        if (n > (action === 'webhook' ? 300 : 60)) {
          res.status(429).json({ error: 'Aguarde um minuto.' });
          return;
        }
      }
      const email = ['board', 'checkout', 'call', 'verify', 'webhook'].includes(action)
        ? ''
        : await identity(req.headers.authorization);
      res.set('Cache-Control', 'no-store').json(await run(id, action, req.body, email));
    } catch (e) {
      res
        .status(400)
        .json({
          error:
            e instanceof Error && !e.message.includes('SQLITE') && !e.message.includes('constraint')
              ? e.message
              : 'Operação recusada ou já registrada.',
        });
    }
  });
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled in preview */',
          );
          res.type('application/javascript').send(patched);
          return;
        }
      } catch {
        // Fall through to Vite middleware
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  http.createServer(app).listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
