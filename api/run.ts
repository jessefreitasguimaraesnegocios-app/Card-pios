import { session, target, PersistenceError } from '../firestore-store.ts';
import type { Request, Response } from 'express';
import { identity } from '../storage.ts';
import { initial } from '../src/pricing.ts';
import { operate, isPlatformAdmin } from '../operations.ts';
import catalog from '../catalog-start.json' with { type: 'json' };

const rates = new Map<string, number>();
let windowEnd = 0;

function unavailable(shop: string, action: string) {
  if (shop === 'super-admin' && action === 'stores')
    return { status: 200, data: { unavailable: true, principal: catalog.settings.name } };
  if (shop === 'principal' && action === 'catalog')
    return {
      status: 200,
      data: {
        categories: catalog.categories,
        items: catalog.items.map((i) => ({ ...i, available: false })),
        settings: {
          ...catalog.settings,
          online: false,
          enableDelivery: false,
          enableTableService: false,
          unavailable: true,
        },
        offers: initial,
        visits: 0,
      },
    };
  return { status: 503, data: { error: 'Armazenamento indisponível. Tente novamente mais tarde.' } };
}

async function execute(shop: string, action: string, body: any, email: string) {
  if (shop === 'super-admin' && !isPlatformAdmin(email))
    return { status: 403, data: { error: 'Somente Super Admin' } };

  const root = target(process.env.VERCEL_ENV === 'production' ? 'production' : 'preview');
  const state = await session(root, shop).catch(() => null);
  if (!state) {
    return unavailable(shop, action);
  }
  const { repo, persist } = state;
  try {
    const run = operate(repo, fetch, persist);
    let result;
    try {
      result = await run(shop, action, body, email);
    } catch (error) {
      if (error instanceof PersistenceError) throw error;
      const message = error instanceof Error ? error.message : '';
      return {
        status: 400,
        data: {
          error:
            /^[A-Za-zÀ-ÿ0-9 ,.áéíóúãçêâô!]+$/.test(message) && message.length < 160
              ? message
              : 'Não foi possível concluir a operação.',
        },
      };
    }
    await persist();
    return { status: 200, data: result };
  } finally {
    repo.db.close();
  }
}
export default async function handler(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  const shop = String(req.query.shop || ''),
    action = String(req.query.action || '');
  if (action === 'health') {
    try {
      const root = target(process.env.VERCEL_ENV === 'production' ? 'production' : 'preview');
      const ready = (await root.get()).exists;
      return res.status(ready ? 200 : 503).json({ ok: ready, storage: ready });
    } catch {
      return res.status(503).json({ ok: false, storage: false });
    }
  }
  if (
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    !req.body ||
    !/^[a-z0-9-]{2,49}$/.test(shop)
  )
    return res.status(400).json({ error: 'Requisição inválida' });
  if (Number(req.headers['content-length']) > 262144) return res.status(413).end();
  if (Date.now() > windowEnd) {
    windowEnd = Date.now() + 60000;
    rates.clear();
  }
  const k = action + req.headers['x-forwarded-for'];
  if (['call', 'checkout', 'verify', 'coupon'].includes(action)) {
    const n = (rates.get(k) || 0) + 1;
    rates.set(k, n);
    if (n > 60) return res.status(429).json({ error: 'Aguarde um minuto.' });
  }
  try {
    const email = ['board', 'pending', 'call', 'checkout', 'verify', 'webhook', 'coupon'].includes(action)
      ? ''
      : await identity(req.headers.authorization);
    const result = await execute(shop, action, req.body, email);
    return res.status(result.status).json(result.data);
  } catch (err) {
    console.error('Storage or authentication failure', err instanceof Error ? err.name : 'unknown');
    return res
      .status(503)
      .json({ error: 'Serviço temporariamente indisponível. Confira o pedido antes de tentar novamente.' });
  }
}
