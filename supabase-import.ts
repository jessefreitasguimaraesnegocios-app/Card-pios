import { deepStrictEqual, ok } from 'node:assert/strict';
import { target, storeData } from './firestore-store.ts';
import { sql } from './supabase-store.ts';

const sorted = (rows: any[]) => rows.map((row) => JSON.stringify(row)).sort();

export async function transfer(db = sql(), root = target('construction')) {
  async function snapshot() {
    return root.firestore.runTransaction(
      async (t) => {
        ok((await t.get(root)).exists);
        const read = async (name: string) => (await t.get(root.collection(name))).docs;
        const stores = (await read('stores')).map((d) => [d.id, storeData(d.get('data')).data]);
        ok(stores.some(([id]) => id === 'principal'));
        const pairs = async (name: string) => (await read(name)).map((d) => [d.get('tx'), d.get('orderId')]);
        const payments = await pairs('payments');
        deepStrictEqual(sorted(payments), sorted(await pairs('paidOrders')));
        const cycles = (await read('cycles')).map((d) => [d.get('ref')]);
        return { stores, payments, cycles };
      },
      { readOnly: true },
    );
  }
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('cardapios.imports'))`;
    if ((await tx`select 1 from cardapios.imports`).length) return;
    const source = await snapshot();
    let orders = 0,
      items = 0;
    for (const [id, data] of source.stores) {
      const store = JSON.parse(data);
      orders += store.orders.length;
      items += store.items.length;
      await tx`insert into cardapios.stores(id,data) values(${id},${data})`;
    }
    for (const [key, order] of source.payments)
      await tx`insert into cardapios.payments values(${key},${order})`;
    for (const [ref] of source.cycles) await tx`insert into cardapios.cycles values(${ref})`;
    deepStrictEqual(sorted(await tx`select id,data from cardapios.stores`.values()), sorted(source.stores));
    deepStrictEqual(
      sorted(await tx`select tx,"orderId" from cardapios.payments`.values()),
      sorted(source.payments),
    );
    deepStrictEqual(sorted(await tx`select ref from cardapios.cycles`.values()), sorted(source.cycles));
    deepStrictEqual(await snapshot(), source);
    const counts = {
      orders,
      items,
      stores: source.stores.length,
      payments: source.payments.length,
      cycles: source.cycles.length,
    };
    await tx`insert into cardapios.imports(source,counts) values('construction',${tx.json(counts)})`;
  });
}
