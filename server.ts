import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface CheckoutItemInput {
  description: string;
  price: number;
  quantity: number;
}

function sanitizeHandle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^\$/, '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80);
}

function sanitizeOrderNsu(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function getAllowedRedirectUrl(rawUrl: unknown, req: express.Request): string {
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  const fallbackOrigin = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL
    : `${proto}://${host}`;

  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return `${fallbackOrigin}/?checkout=return`;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Fallback to safe origin
  }
  return `${fallbackOrigin}/?checkout=return`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, infinitePayConfigured: Boolean(process.env.INFINITEPAY_API_KEY) });
  });

  app.post('/api/checkout/infinitepay', async (req, res) => {
    try {
      const body = req.body ?? {};
      const handle = sanitizeHandle(body.handle);
      const orderNsu = sanitizeOrderNsu(body.orderNsu);
      const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 100) : '';
      const customerPhone = typeof body.customerPhone === 'string'
        ? body.customerPhone.replace(/\D/g, '').slice(0, 15)
        : '';
      const rawItems = Array.isArray(body.items) ? body.items : [];

      if (!orderNsu || rawItems.length === 0 || rawItems.length > 40) {
        res.status(400).json({ error: 'Dados do pedido inválidos para checkout.' });
        return;
      }

      const items: CheckoutItemInput[] = [];
      for (const entry of rawItems) {
        const desc = typeof entry?.description === 'string' ? entry.description.trim().slice(0, 100) : '';
        const price = Math.round(Number(entry?.price));
        const quantity = Math.round(Number(entry?.quantity));
        if (!desc || !Number.isFinite(price) || price <= 0 || !Number.isFinite(quantity) || quantity < 1 || quantity > 99) {
          res.status(400).json({ error: 'Item do carrinho com valor ou quantidade inválida.' });
          return;
        }
        items.push({ description: desc, price, quantity });
      }

      const redirectUrl = getAllowedRedirectUrl(body.redirectUrl, req);

      if (!handle) {
        res.json({
          ok: true,
          mode: 'demo',
          checkoutUrl: null,
          orderNsu,
          message: 'InfiniteTag não configurada. Modo demonstração ativo para testes do cardápio.',
        });
        return;
      }

      const payload: Record<string, unknown> = {
        handle,
        order_nsu: orderNsu,
        items,
        redirect_url: redirectUrl,
      };

      if (customerName || customerPhone) {
        payload.customer = {
          name: customerName || 'Cliente',
          ...(customerPhone.length >= 10 ? { phone_number: customerPhone.startsWith('55') ? `+${customerPhone}` : `+55${customerPhone}` } : {}),
        };
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (process.env.INFINITEPAY_API_KEY) {
        headers['X-Api-Key'] = process.env.INFINITEPAY_API_KEY;
      }

      const response = await fetch('https://api.checkout.infinitepay.io/links', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;

      const checkoutUrl = typeof data.url === 'string'
        ? data.url
        : typeof data.payment_url === 'string'
          ? data.payment_url
          : typeof data.checkout_url === 'string'
            ? data.checkout_url
            : null;

      if (response.ok && checkoutUrl) {
        res.json({
          ok: true,
          mode: 'live',
          checkoutUrl,
          orderNsu,
        });
        return;
      }

      // Graceful fallback to interactive preview when handle is a test tag or requires API key
      res.json({
        ok: true,
        mode: 'demo',
        checkoutUrl: null,
        orderNsu,
        upstreamStatus: response.status,
        message: typeof data.message === 'string'
          ? data.message
          : 'Não foi possível gerar o link ao vivo para esta InfiniteTag. Modo demonstração aberto.',
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Erro interno ao conectar com InfinitePay.',
      });
    }
  });

  app.post('/api/checkout/infinitepay/verify', async (req, res) => {
    try {
      const body = req.body ?? {};
      const handle = sanitizeHandle(body.handle);
      const orderNsu = sanitizeOrderNsu(body.orderNsu);
      const transactionNsu = sanitizeOrderNsu(body.transactionNsu);
      const slug = typeof body.slug === 'string' ? body.slug.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) : '';

      if (!handle || !orderNsu || !transactionNsu || !slug) {
        res.status(400).json({ error: 'Parâmetros de verificação InfinitePay incompletos.' });
        return;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (process.env.INFINITEPAY_API_KEY) {
        headers['X-Api-Key'] = process.env.INFINITEPAY_API_KEY;
      }

      const response = await fetch('https://api.checkout.infinitepay.io/payment_check', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          handle,
          order_nsu: orderNsu,
          transaction_nsu: transactionNsu,
          slug,
        }),
        signal: AbortSignal.timeout(10000),
      });

      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      res.json({
        ok: response.ok,
        paid: Boolean(data.paid),
        amount: typeof data.amount === 'number' ? data.amount : null,
        captureMethod: typeof data.capture_method === 'string' ? data.capture_method : null,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Erro ao verificar pagamento na InfinitePay.',
      });
    }
  });

  const httpServer = http.createServer(app);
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
            '/* HMR disabled in preview */'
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
