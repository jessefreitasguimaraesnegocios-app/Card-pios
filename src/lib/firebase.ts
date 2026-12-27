import { api, watch, updateBenefits } from './store';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
type Unsubscribe = () => void;
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  RestaurantSettings,
  OrderRecord,
  Category,
  MenuItem,
  OrderBoardEntry,
} from '../types/restaurant';
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export function subscribeAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function signInAdminWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

export function legacyOrders(
  onData: (orders: OrderRecord[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  let active = true;
  import('firebase/firestore/lite')
    .then(async ({ getDocs, getFirestore, query, collection, orderBy, limit }) => {
      const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
      const snap = await getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(80)));
      if (active) onData(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as OrderRecord));
    })
    .catch((e) => {
      if (active) onError?.(e);
    });
  return () => {
    active = false;
  };
}

export async function checkIsUserAdmin(user: User | null) {
  if (!user) return false;
  try {
    return Boolean((await api('access')).role);
  } catch {
    return false;
  }
}
const listeners = new Set<() => void>();
let snapshot: any;
let stop: () => void;
function field(key: string, callback: (data: any) => void) {
  let previous = '';
  const notify = () => {
    if (!snapshot) return;
    const next = JSON.stringify([
      snapshot[key],
      key === 'items' ? [snapshot.offers, snapshot.visits] : null,
    ]);
    if (next !== previous) {
      previous = next;
      callback(snapshot[key]);
    }
  };
  listeners.add(notify);
  notify();
  if (listeners.size === 1) stop = watch('catalog', refresh);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) stop();
  };
}
function refresh(data: any) {
  updateBenefits(data);
  snapshot = data;
  listeners.forEach((fn) => fn());
}
export const subscribeCategories = (cb: (d: Category[]) => void) => field('categories', cb);
export const subscribeRestaurantSettings = (cb: (d: RestaurantSettings) => void) => field('settings', cb);
export const subscribeMenuItems = (cb: (d: MenuItem[]) => void) => field('items', cb);
export const subscribeOrdersForAdmin = (cb: (d: OrderRecord[]) => void) => watch('orders', cb);
export const subscribeOrderBoard = (cb: (d: OrderBoardEntry[]) => void) => watch('board', cb);
export async function change(action: string, body: object) {
  const result = await api(action, body);
  refresh(await api('catalog'));
  return result;
}
export const saveCategory = (value: Category) => change('categories', { value, id: value.id });
export const saveMenuItem = (value: MenuItem) => change('items', { value, id: value.id });
export const saveRestaurantSettings = (value: RestaurantSettings) => change('settings', { value });
export const removeCategory = (id: string) => change('categories', { id });
export const removeMenuItem = (id: string) => change('items', { id });
export const seedCantimDatabase = async (options?: object) => (await change('seed', {})).count;
export async function updateOrderWorkflowAdmin(order: OrderRecord, updates: Partial<OrderRecord>) {
  try {
    await api('workflow', { id: order.id, updates });
    return true;
  } catch (e) {
    alert(String(e));
    return false;
  }
}
