import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { Firestore, DocumentSnapshot, WriteBatch, DocumentReference } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { database } from './storage.ts';
import config from './firebase-applet-config.json' with { type: 'json' };

import { Firestore as CloudFirestore } from '@google-cloud/firestore';
import { IdentityPoolClient } from 'google-auth-library';
import { getVercelOidcToken } from '@vercel/oidc';
function vercelFirestore() {
  const authClient = new IdentityPoolClient({
    type: 'external_account',
    audience:
      '//iam.googleapis.com/projects/611595687568/locations/global/workloadIdentityPools/cardapios-prod/providers/vercel',
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    token_url: 'https://sts.googleapis.com/v1/token',
    subject_token_supplier: { getSubjectToken: async () => getVercelOidcToken() },
    scopes: ['https://www.googleapis.com/auth/datastore'],
  });
  return new CloudFirestore({
    projectId: config.projectId,
    databaseId: config.firestoreDatabaseId,
    preferRest: true,
    authClient,
  });
}

let client: Firestore;
export function firestore() {
  if (!client && process.env.VERCEL_ENV === 'production') client = vercelFirestore();
  if (!client) {
    const secret = process.env.CARDAPIOS_FIREBASE_ADMIN;
    const credential = secret ? cert(JSON.parse(secret)) : applicationDefault();
    const app = initializeApp({ credential, projectId: config.projectId }, 'cardapios');
    client = getFirestore(app, config.firestoreDatabaseId);
  }
  return client;
}
export function target(mode: 'production' | 'preview' | 'construction') {
  return firestore().collection('cardapios_v1').doc(mode);
}
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
export function storeData(data: string) {
  if (Buffer.byteLength(data) > 1000000) throw Error('Restaurant document too large');
  const value = JSON.parse(data);
  if (!value.settings || !Array.isArray(value.orders) || !Array.isArray(value.items))
    throw Error('Invalid restaurant');
  return { data };
}
export function indexes(repo: ReturnType<typeof database>) {
  const rows: { path: string; value: Record<string, string> }[] = [];
  for (const row of repo.db.prepare('SELECT tx,orderId FROM payments').all()) {
    const tx = String(row.tx),
      orderId = String(row.orderId);
    rows.push(
      { path: 'payments/' + digest(tx), value: { tx, orderId } },
      { path: 'paidOrders/' + digest(orderId), value: { tx, orderId } },
    );
  }
  for (const row of repo.db.prepare('SELECT ref FROM cycles').all()) {
    const ref = String(row.ref);
    rows.push({ path: 'cycles/' + digest(ref), value: { ref } });
  }
  return rows;
}
export class PersistenceError extends Error {}
export async function session(root: DocumentReference, shop: string) {
  const shops = root.collection('stores');
  const snapshots: DocumentSnapshot[] =
    shop === 'super-admin' ? (await shops.get()).docs : [await shops.doc(shop).get()];
  if (!snapshots.length || snapshots.some((s) => !s.exists)) throw Error('Store unavailable');
  const repo = database(':memory:');
  const versions = new Map<string, DocumentSnapshot['updateTime']>();
  const original = new Map<string, string>();
  try {
    for (const s of snapshots) {
      const data = s.get('data');
      storeData(data);
      repo.db.prepare('INSERT INTO stores VALUES (?,?)').run(s.id, data);
      versions.set(s.id, s.updateTime);
      original.set(s.id, data);
    }
  } catch (e) {
    repo.db.close();
    throw e;
  }
  // Run business logic only once. Never replay a payment call on a write conflict.
  const persist = async () => {
    try {
      const batch: WriteBatch = root.firestore.batch();
      const updates: [string, string][] = [];
      for (const row of repo.db.prepare('SELECT id,data FROM stores').all()) {
        const id = String(row.id),
          data = String(row.data);
        if (original.get(id) === data) continue;
        const ref = shops.doc(id);
        if (versions.has(id)) batch.update(ref, storeData(data), { lastUpdateTime: versions.get(id)! });
        else batch.create(ref, storeData(data));
        updates.push([id, data]);
      }
      // Unique transaction, order and cycle keys commit atomically with restaurant data.
      const keys = indexes(repo);
      if (!keys.length && !updates.length) return;
      for (const key of keys)
        batch.create(root.collection(key.path.split('/')[0]).doc(key.path.split('/')[1]), key.value);
      const results = await batch.commit();
      updates.forEach(([id, data], i) => {
        versions.set(id, results[i].writeTime);
        original.set(id, data);
      });
      repo.db.exec('DELETE FROM payments; DELETE FROM cycles');
    } catch {
      throw new PersistenceError('Falha ao salvar. Confira o estado antes de repetir.');
    }
  };
  return { repo, persist };
}
