import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { collection, doc, getDoc, getDocs, getFirestore } from 'firebase/firestore/lite';
import config from './firebase-applet-config.json' with { type: 'json' };
import {
  DEFAULT_RESTAURANT_SETTINGS as defaults,
  INITIAL_MENU_ITEMS as items,
  INITIAL_CATEGORIES as categories,
} from './src/data/cantimSeed.ts';
import { initial, day } from './src/pricing.ts';
import { ensure } from './payment.ts';
import type { Inventory } from './payment.ts';
export const owner = 'jessefreitasguimaraes.negocios@gmail.com';
export function createStore(name: string, email: string) {
  return {
    settings: { ...defaults, name, infinitePayHandle: '', logo: '', online: false },
    items,
    categories,
    owner: email,
    staff: [] as { email: string; role: string }[],
    stock: {} as Inventory,
    offers: initial,
    expenses: [] as any[],
    calls: [] as any[],
    orders: [] as any[],
    cycles: [] as any[],
    pauseOverdue: false,
    trialUntil: '',
    features: ['offers', 'staff'],
    ingredients: {} as Record<string, { name: string; qty: number; unit: string }>,
    recipes: {} as Record<string, Record<string, number>>,
    planName: '',
    monthlyCents: 0,
    planLink: '',
    enabled: true,
  };
}
export type Store = ReturnType<typeof createStore>;
export function database(path: string) {
  const db = new DatabaseSync(path);
  db.exec(
    'CREATE TABLE IF NOT EXISTS stores(id TEXT PRIMARY KEY,data TEXT); CREATE TABLE IF NOT EXISTS payments(tx TEXT PRIMARY KEY,orderId TEXT UNIQUE);CREATE TABLE IF NOT EXISTS cycles(ref TEXT PRIMARY KEY)',
  );
  const read = (id: string): Store => {
    const row = db.prepare('SELECT data FROM stores WHERE id=?').get(id);
    ensure(row, 'Restaurante não encontrado');
    return JSON.parse(String(row.data));
  };
  const save = (id: string, data: Store) =>
    db.prepare('INSERT OR REPLACE INTO stores VALUES (?,?)').run(id, JSON.stringify(data));
  function atomic(run: () => any) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = run();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  const ids = () =>
    db
      .prepare('SELECT id FROM stores')
      .all()
      .map((r) => String(r.id));
  return { db, read, save, ids, atomic };
}
export async function openStore() {
  mkdirSync('.private', { recursive: true });
  const repo = database('.private/restaurants.db');
  if (!repo.ids().includes('principal')) {
    const store = createStore(defaults.name, owner);
    const cloud = getFirestore(initializeApp(config), config.firestoreDatabaseId);
    const [settings, cats, products] = await Promise.all([
      getDoc(doc(cloud, 'restaurantSettings/default')),
      getDocs(collection(cloud, 'categories')),
      getDocs(collection(cloud, 'menuItems')),
    ]);
    store.settings = { ...store.settings, ...settings.data() };
    if (!cats.empty)
      store.categories = cats.docs.map((d) => ({ ...d.data(), id: d.id }) as (typeof categories)[number]);
    if (!products.empty)
      store.items = products.docs.map((d) => ({ ...d.data(), id: d.id }) as (typeof items)[number]);
    repo.save('principal', store);
  }
  return repo;
}
export function subscription(s: Store, today = day()) {
  const until = s.cycles.at(-1)?.until;
  if (!until && s.trialUntil)
    return { until: s.trialUntil, status: s.trialUntil >= today ? 'Em teste' : 'Em atraso' };
  return { until, status: !until ? 'Aguardando pagamento' : until >= today ? 'Em dia' : 'Em atraso' };
}
const identities = new Map<string, { email: string; expires: number }>();
export async function identity(header = '') {
  const token = header.replace(/^Bearer /, '');
  if (!token) return '';
  const hit = identities.get(token);
  if (hit && hit.expires > Date.now()) return hit.email;
  const response = await fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + config.apiKey,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
      signal: AbortSignal.timeout(8000),
    },
  );
  const user = (await response.json()).users?.[0];
  ensure(response.ok && user?.emailVerified && !user.disabled, 'Entre novamente com Google');
  if (identities.size > 1000) identities.clear();
  const email = user.email.toLowerCase();
  identities.set(token, { email, expires: Date.now() + 60000 });
  return email;
}
