import assert from 'node:assert/strict';
import type { DocumentReference } from 'firebase-admin/firestore';
import { session, PersistenceError } from './firestore-store.ts';
import { migrate } from './migrate.ts';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore, database } from './storage.ts';
export async function verify(root: DocumentReference) {
  if (!/^test-[a-f0-9-]{36}$/.test(root.id)) throw Error('Exige destino de teste');
  const ref = root.collection('stores').doc('principal');
  const data = createStore('Teste', 'teste@example.invalid');
  const opened: Awaited<ReturnType<typeof session>>[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'cardapios-check-'));
  const file = join(dir, 'test.db');
  try {
    const local = database(file);
    local.save('principal', data);
    local.db.exec("INSERT INTO payments VALUES ('import','original'); INSERT INTO cycles VALUES ('import')");
    local.db.close();
    const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
    await assert.rejects(migrate(file, 'preview', 'bad', root));
    await migrate(file, 'preview', hash, root);
    await migrate(file, 'preview', hash, root);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  try {
    const open = async () => {
      const s = await session(root, 'principal');
      opened.push(s);
      return s;
    };
    const a = await open(),
      b = await open();
    const before = (await ref.get()).updateTime!;
    await a.persist();
    assert(before.isEqual((await ref.get()).updateTime!));
    const change = (s: typeof a, name: string) => s.repo.save('principal', { ...data, owner: name });
    change(a, 'a');
    await a.persist();
    change(b, 'stale');
    await assert.rejects(b.persist, PersistenceError);
    change(a, 'b');
    a.repo.db.exec("INSERT INTO payments VALUES ('tx','order1'); INSERT INTO cycles VALUES ('cycle1')");
    await a.persist();
    for (const sql of [
      "INSERT INTO payments VALUES ('tx','order2')",
      "INSERT INTO payments VALUES ('tx2','order1')",
      "INSERT INTO cycles VALUES ('cycle1')",
    ]) {
      const c = await open();
      change(c, 'duplicate');
      c.repo.db.exec(sql);
      await assert.rejects(c.persist, PersistenceError);
    }
    const read = await open();
    assert.equal(read.repo.read('principal').owner, 'b');
    assert.equal((await root.collection('payments').get()).size, 2);
    assert.equal((await root.collection('cycles').get()).size, 2);
    console.log('OK: leitura, concorrência, checkpoint, transação, pedido, ciclo');
  } finally {
    await root.delete();
    for (const s of opened) s.repo.db.close();
    for (const name of ['payments', 'paidOrders', 'cycles', 'stores']) {
      for (const doc of (await root.collection(name).get()).docs) await doc.ref.delete();
    }
  }
}
