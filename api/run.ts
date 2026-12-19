import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Request, Response } from 'express';
import { createStore, database, identity, owner } from '../storage.ts';
import { initial } from '../src/pricing.ts';
import { operate, isPlatformAdmin } from '../operations.ts';
import catalog from '../catalog-start.json' with { type: 'json' };

const key =
  process.env.VERCEL_ENV === 'production' ? 'production/restaurants.db' : 'preview/restaurants.db';
const rates = new Map<string, number>();
let windowEnd = 0;
let retryAfter = 0;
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
  if (Date.now() < retryAfter) return unavailable(shop, action);
  const dir = mkdtempSync(join(tmpdir(), 'menu-'));
  const file = join(dir, 'data.db');
  try {
    let current;
    try {
      current = await get(key, { access: 'private', useCache: false });
    } catch (err) {
      console.error('Storage read unavailable', err instanceof Error ? err.constructor.name : 'unknown');
      retryAfter = Date.now() + 60000;
      return unavailable(shop, action);
    }
    if (current && current.statusCode !== 200) throw Error('Storage read failed');
    let version = current?.blob.etag;
    if (current)
      writeFileSync(file, Buffer.from(await new globalThis.Response(current.stream).arrayBuffer()));
    const repo = database(file);
    try {
      const changes = () => Number(repo.db.prepare('SELECT total_changes() AS n').get()?.n);
      let saved = changes();
      const persist = async () => {
        if (changes() === saved) return;
        const result = await put(key, readFileSync(file), {
          access: 'private',
          addRandomSuffix: false,
          allowOverwrite: !!version,
          ifMatch: version,
          contentType: 'application/octet-stream',
        });
        version = result.etag;
        saved = changes();
      };
      if (!current) {
        const store = createStore(catalog.settings.name, owner);
        Object.assign(store, catalog);
        repo.save('principal', store);
        await persist();
      }
      const run = operate(repo, fetch, persist);
      let result;
      try {
        result = await run(shop, action, body, email);
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) throw error;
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
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export default async function handler(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  const shop = String(req.query.shop || ''),
    action = String(req.query.action || '');
  if (action === 'health')
    return res.status(200).json({ ok: true, storage: !!process.env.BLOB_READ_WRITE_TOKEN });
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
