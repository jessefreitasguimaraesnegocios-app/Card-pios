import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { target, indexes, storeData } from './firestore-store.ts';
import type { database } from './storage.ts';
import type { DocumentReference } from 'firebase-admin/firestore';
import { pathToFileURL } from 'node:url';
export async function migrate(path: string, mode: string, expected?: string, testRoot?: DocumentReference) {
  if (!path || !['check', 'preview', 'production'].includes(mode))
    throw Error('Use arquivo.db check|preview|production [sha256]');
  const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
  const db = new DatabaseSync(path, { readOnly: true });
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all();
  if (
    db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
    tables.map((r) => r.name).join() !== 'cycles,payments,stores'
  )
    throw Error('Banco inválido ou esquema desconhecido');
  const shops = db
    .prepare('SELECT id,data FROM stores')
    .all()
    .map((row) => {
      if (!/^[a-z0-9-]{2,49}$/.test(String(row.id))) throw Error('ID inválido');
      return { path: 'stores/' + row.id, value: storeData(String(row.data)) };
    });
  if (!shops.some((s) => s.path === 'stores/principal')) throw Error('Loja principal ausente');
  const docs = [...shops, ...indexes({ db } as ReturnType<typeof database>)];
  db.close();
  console.log({ hash, stores: shops.length, documents: docs.length });
  if (mode !== 'check') {
    if (
      hash !== expected ||
      docs.length > 490 ||
      (mode === 'production' && !path.endsWith('production-backup.db'))
    )
      throw Error('Confira a origem, hash e tamanho do lote');
    if (testRoot && (mode !== 'preview' || !/^test-[a-f0-9-]{36}$/.test(testRoot.id)))
      throw Error('Destino de teste inválido');
    const root = testRoot ?? target(mode as 'production' | 'preview');
    const batch = root.firestore.batch();
    const refs = docs.map((d) => root.firestore.doc(root.path + '/' + d.path));
    const marker = await root.get();
    if (!marker.exists) {
      for (const col of await root.listCollections())
        if (!(await col.limit(1).get()).empty) throw Error('Destino ocupado');
      batch.create(root, { hash, count: docs.length });
      docs.forEach((d, i) => batch.create(refs[i], d.value));
      await batch.commit();
    } else if (marker.get('hash') !== hash) throw Error('Outro banco já foi importado');
    const saved = await root.firestore.getAll(...refs);
    const byPath = new Map(saved.map((s) => [s.ref.path, s.data()]));
    if (docs.some((d, i) => !isDeepStrictEqual(byPath.get(refs[i].path), d.value)))
      throw Error('Divergência na conferência');
    console.log('Todos os documentos conferidos');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await migrate(process.argv[2], process.argv[3], process.argv[4]);
