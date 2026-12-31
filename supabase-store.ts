import postgres from 'postgres';
import tls from './supabase-ca.json' with { type: 'json' };
import { database } from './storage.ts';
import { PersistenceError, storeData } from './firestore-store.ts';

let connection: postgres.Sql;
export function sql() {
  const url = process.env.CARDAPIOS_DATABASE_URL?.trim();
  if (!url) throw Error('Missing Cardápios database');
  return (connection ??= postgres(url, {
    ssl: { ca: tls.ca, rejectUnauthorized: true },
    prepare: false,
    max: 2,
    idle_timeout: 10,
    connect_timeout: 8,
  }));
}

export async function ready(db = sql()) {
  return (
    (
      await db`select 1 from cardapios.imports where source='construction'
    and exists(select 1 from cardapios.stores where id='principal')`
    ).length === 1
  );
}

export async function session(shop: string, db = sql()) {
  const rows = await db`select id,data,revision from cardapios.stores
    where (id=${shop} or ${shop}='super-admin')
    and exists(select 1 from cardapios.imports where source='construction')`;
  if (!rows.length) throw Error('Store unavailable');
  const repo = database(':memory:');
  const original = new Map(rows.map((r) => [r.id, r]));
  try {
    for (const row of rows)
      repo.db.prepare('INSERT INTO stores VALUES (?,?)').run(row.id, storeData(row.data).data);
  } catch (err) {
    repo.db.close();
    throw err;
  }

  // Keep external payment calls outside transactions. Never retry a failed checkout.
  async function persist() {
    try {
      const changes = repo.db
        .prepare('SELECT id,data FROM stores ORDER BY id')
        .all()
        .map((r) => ({ id: String(r.id), data: String(r.data) }))
        .filter((r) => original.get(r.id)?.data !== r.data);
      const payments = repo.db.prepare('SELECT tx,orderId FROM payments').all();
      const cycles = repo.db.prepare('SELECT ref FROM cycles').all();
      if (!changes.length && !payments.length && !cycles.length) return;
      const saved = await db.begin(async (tx) => {
        const result = [];
        for (const { id, data } of changes) {
          const old = original.get(id);
          storeData(data);
          const [row] = old
            ? await tx`update cardapios.stores set data=${data},revision=revision+1
                where id=${id} and revision=${old.revision} returning revision`
            : await tx`insert into cardapios.stores(id,data) values(${id},${data}) returning revision`;
          if (!row) throw Error('Concurrent update');
          result.push({ id, data, revision: row.revision });
        }
        for (const p of payments)
          await tx`insert into cardapios.payments values(${String(p.tx)},${String(p.orderId)})`;
        for (const c of cycles) await tx`insert into cardapios.cycles values(${String(c.ref)})`;
        return result;
      });
      for (const row of saved) original.set(row.id, row);
      repo.db.exec('DELETE FROM payments; DELETE FROM cycles');
    } catch {
      throw new PersistenceError('Falha ao salvar. Confira o estado antes de repetir.');
    }
  }
  return { repo, persist };
}
