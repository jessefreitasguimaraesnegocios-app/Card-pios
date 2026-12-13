import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  Category,
  MenuItem,
  OrderBoardEntry,
  OrderRecord,
  OrderStatus,
  RestaurantSettings,
  StationStatus,
} from '../types/restaurant';
import {
  DEFAULT_RESTAURANT_SETTINGS,
  INITIAL_CATEGORIES,
  INITIAL_MENU_ITEMS,
} from '../data/cantimSeed';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export const BOOTSTRAP_ADMIN_EMAIL = 'jessefreitasguimaraes.negocios@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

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

export async function checkIsUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === BOOTSTRAP_ADMIN_EMAIL) return true;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export function subscribeRestaurantSettings(
  onData: (settings: RestaurantSettings | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'restaurantSettings/default';
  return onSnapshot(
    doc(db, 'restaurantSettings', 'default'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as RestaurantSettings);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeCategories(
  onData: (categories: Category[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'categories';
  const q = query(collection(db, path), orderBy('order', 'asc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: Category[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Category, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMenuItems(
  onData: (items: MenuItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'menuItems';
  const q = query(collection(db, path), orderBy('order', 'asc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: MenuItem[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MenuItem, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeOrdersForAdmin(
  onData: (orders: OrderRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const list: OrderRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderRecord, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeOrderBoard(
  onData: (entries: OrderBoardEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'orderBoard';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const list: OrderBoardEntry[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderBoardEntry, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function sanitizeAssetUrl(url: string): string {
  const trimmed = (url || '').trim().slice(0, 600);
  if (trimmed === '' || trimmed.startsWith('/') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return '';
}

function sanitizeHexColor(hex: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
}

export async function saveRestaurantSettings(settings: RestaurantSettings): Promise<void> {
  const path = 'restaurantSettings/default';
  try {
    const payload = {
      name: settings.name.trim().slice(0, 80) || 'Restaurante',
      tagline: settings.tagline.trim().slice(0, 160),
      neighborhood: settings.neighborhood.trim().slice(0, 80),
      address: settings.address.trim().slice(0, 200),
      phone: settings.phone.trim().slice(0, 40),
      instagram: settings.instagram.trim().slice(0, 60),
      heroImageUrl: sanitizeAssetUrl(settings.heroImageUrl),
      primaryColor: sanitizeHexColor(settings.primaryColor, '#16382C'),
      accentColor: sanitizeHexColor(settings.accentColor, '#A8763E'),
      bgColor: sanitizeHexColor(settings.bgColor, '#F7F6F2'),
      infinitePayHandle: settings.infinitePayHandle.trim().replace(/^\$/, '').slice(0, 80),
      deliveryFeeCents: Math.max(0, Math.min(1000000, Math.round(Number(settings.deliveryFeeCents) || 0))),
      enableTableService: Boolean(settings.enableTableService),
      enableDelivery: Boolean(settings.enableDelivery),
      showHours: Boolean(settings.showHours),
      hoursSummary: settings.hoursSummary.trim().slice(0, 160),
      hoursLunchNote: settings.hoursLunchNote.trim().slice(0, 160),
      hoursSchedule: {
        seg: (settings.hoursSchedule?.seg || '').trim().slice(0, 40),
        ter: (settings.hoursSchedule?.ter || '').trim().slice(0, 40),
        qua: (settings.hoursSchedule?.qua || '').trim().slice(0, 40),
        qui: (settings.hoursSchedule?.qui || '').trim().slice(0, 40),
        sex: (settings.hoursSchedule?.sex || '').trim().slice(0, 40),
        sab: (settings.hoursSchedule?.sab || '').trim().slice(0, 40),
        dom: (settings.hoursSchedule?.dom || '').trim().slice(0, 40),
      },
      showKidsSpace: Boolean(settings.showKidsSpace),
      kidsSpaceTitle: settings.kidsSpaceTitle.trim().slice(0, 80),
      kidsSpaceDescription: settings.kidsSpaceDescription.trim().slice(0, 300),
      kidsSpaceHours: settings.kidsSpaceHours.trim().slice(0, 100),
      kidsSpaceFee: settings.kidsSpaceFee.trim().slice(0, 80),
      showLiveMusic: Boolean(settings.showLiveMusic),
      liveMusicTitle: settings.liveMusicTitle.trim().slice(0, 80),
      liveMusicArtist: settings.liveMusicArtist.trim().slice(0, 120),
      liveMusicSchedule: settings.liveMusicSchedule.trim().slice(0, 120),
      liveMusicCover: settings.liveMusicCover.trim().slice(0, 80),
      showAmenities: Boolean(settings.showAmenities),
      amenities: (settings.amenities || [])
        .map((a) => a.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 8),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'restaurantSettings', 'default'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCategory(category: Category): Promise<void> {
  const safeId = category.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `categories/${safeId}`;
  try {
    await setDoc(doc(db, 'categories', safeId), {
      name: category.name.trim().slice(0, 60) || 'Categoria',
      kind: category.kind === 'drink' ? 'drink' : 'food',
      order: Math.max(0, Math.min(1000, Math.round(Number(category.order) || 0))),
      active: Boolean(category.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeCategory(categoryId: string): Promise<void> {
  const safeId = categoryId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `categories/${safeId}`;
  try {
    await deleteDoc(doc(db, 'categories', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMenuItem(item: MenuItem): Promise<void> {
  const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const safeCategoryId = item.categoryId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `menuItems/${safeId}`;
  try {
    const batch = writeBatch(db);
    const catSnap = await getDoc(doc(db, 'categories', safeCategoryId));
    if (!catSnap.exists()) {
      const seedCat = INITIAL_CATEGORIES.find((c) => c.id === safeCategoryId);
      batch.set(doc(db, 'categories', safeCategoryId), {
        name: seedCat ? seedCat.name : item.kind === 'drink' ? 'Bebidas' : 'Cardápio',
        kind: seedCat ? seedCat.kind : item.kind === 'drink' ? 'drink' : 'food',
        order: seedCat ? seedCat.order : 1,
        active: true,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'menuItems', safeId), {
      name: item.name.trim().slice(0, 100) || 'Item',
      description: item.description.trim().slice(0, 400),
      priceCents: Math.max(0, Math.min(10000000, Math.round(Number(item.priceCents) || 0))),
      categoryId: safeCategoryId,
      kind: item.kind === 'drink' ? 'drink' : 'food',
      imageUrl: sanitizeAssetUrl(item.imageUrl),
      portionInfo: item.portionInfo.trim().slice(0, 60),
      featured: Boolean(item.featured),
      available: Boolean(item.available),
      order: Math.max(0, Math.min(10000, Math.round(Number(item.order) || 0))),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeMenuItem(itemId: string): Promise<void> {
  const safeId = itemId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `menuItems/${safeId}`;
  try {
    await deleteDoc(doc(db, 'menuItems', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedCantimDatabase(options?: { onlyMissing?: boolean }): Promise<number> {
  const onlyMissing = Boolean(options?.onlyMissing);
  let writtenCount = 0;

  try {
    const baseBatch = writeBatch(db);
    let baseWrites = 0;

    const existingSettings = await getDoc(doc(db, 'restaurantSettings', 'default'));
    if (!existingSettings.exists()) {
      baseBatch.set(doc(db, 'restaurantSettings', 'default'), {
        ...DEFAULT_RESTAURANT_SETTINGS,
        updatedAt: serverTimestamp(),
      });
      baseWrites++;
    }

    const existingCatIds = new Set<string>();
    const existingItemIds = new Set<string>();

    if (onlyMissing) {
      const [catSnap, itemSnap] = await Promise.all([
        getDocs(collection(db, 'categories')),
        getDocs(collection(db, 'menuItems')),
      ]);
      catSnap.forEach((d) => existingCatIds.add(d.id));
      itemSnap.forEach((d) => existingItemIds.add(d.id));
    }

    for (const cat of INITIAL_CATEGORIES) {
      if (!onlyMissing || !existingCatIds.has(cat.id)) {
        baseBatch.set(doc(db, 'categories', cat.id), {
          name: cat.name,
          kind: cat.kind,
          order: cat.order,
          active: cat.active,
          updatedAt: serverTimestamp(),
        });
        baseWrites++;
        writtenCount++;
      }
    }

    if (baseWrites > 0) {
      await baseBatch.commit();
    }

    const itemsToWrite = onlyMissing
      ? INITIAL_MENU_ITEMS.filter((item) => !existingItemIds.has(item.id))
      : INITIAL_MENU_ITEMS;

    const chunkSize = 8;
    for (let i = 0; i < itemsToWrite.length; i += chunkSize) {
      const itemBatch = writeBatch(db);
      const slice = itemsToWrite.slice(i, i + chunkSize);
      for (const item of slice) {
        itemBatch.set(doc(db, 'menuItems', item.id), {
          name: item.name,
          description: item.description,
          priceCents: item.priceCents,
          categoryId: item.categoryId,
          kind: item.kind,
          imageUrl: sanitizeAssetUrl(item.imageUrl),
          portionInfo: item.portionInfo,
          featured: item.featured,
          available: item.available,
          order: item.order,
          updatedAt: serverTimestamp(),
        });
        writtenCount++;
      }
      await itemBatch.commit();
    }

    return writtenCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed_cantim');
  }
}

export async function createCustomerOrder(
  order: Omit<OrderRecord, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const safeId = order.orderNsu.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `orders/${safeId}`;
  try {
    const batch = writeBatch(db);
    const sanitizedItems = order.items.slice(0, 40).map((it) => ({
      itemId: it.itemId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
      name: it.name.trim().slice(0, 100),
      priceCents: Math.max(0, Math.round(it.priceCents)),
      quantity: Math.max(1, Math.min(99, Math.round(it.quantity))),
      kind: it.kind === 'drink' ? ('drink' as const) : ('food' as const),
      notes: (it.notes || '').trim().slice(0, 200),
    }));

    const hasFood = sanitizedItems.some((i) => i.kind === 'food');
    const hasDrink = sanitizedItems.some((i) => i.kind === 'drink');
    const kitchenStatus: StationStatus = hasFood ? 'pending' : 'not_applicable';
    const barStatus: StationStatus = hasDrink ? 'pending' : 'not_applicable';

    const firstName = order.customerName.trim().split(/\s+/)[0] || 'Cliente';
    const displayLabel =
      order.serviceType === 'table' && order.tableNumber
        ? `Mesa ${order.tableNumber.trim()}`
        : firstName.slice(0, 30);

    batch.set(doc(db, 'orders', safeId), {
      orderNsu: safeId,
      orderNumber: order.orderNumber.trim().slice(0, 20),
      customerName: order.customerName.trim().slice(0, 100),
      customerPhone: order.customerPhone.trim().slice(0, 30),
      serviceType: order.serviceType,
      tableNumber: (order.tableNumber || '').trim().slice(0, 20),
      deliveryAddress: (order.deliveryAddress || '').trim().slice(0, 240),
      notes: (order.notes || '').trim().slice(0, 300),
      items: sanitizedItems,
      subtotalCents: Math.max(1, Math.round(order.subtotalCents)),
      deliveryFeeCents: Math.max(0, Math.round(order.deliveryFeeCents)),
      totalCents: Math.max(1, Math.round(order.totalCents)),
      status: 'pending',
      kitchenStatus,
      barStatus,
      customerMessage: (order.customerMessage || '').trim().slice(0, 240),
      paymentProvider: order.paymentProvider,
      checkoutUrl: sanitizeAssetUrl(order.checkoutUrl || ''),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'orderBoard', safeId), {
      orderNsu: safeId,
      orderNumber: order.orderNumber.trim().slice(0, 20),
      displayLabel: displayLabel.slice(0, 60),
      serviceType: order.serviceType,
      tableNumber: (order.tableNumber || '').trim().slice(0, 20),
      hasFood,
      hasDrink,
      kitchenStatus,
      barStatus,
      overallStatus: 'pending',
      customerMessage: (order.customerMessage || 'Pedido recebido pela casa').trim().slice(0, 240),
      notes: (order.notes || '').trim().slice(0, 300),
      items: sanitizedItems.map((it) => ({
        name: it.name,
        quantity: it.quantity,
        kind: it.kind,
        notes: it.notes || '',
      })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderWorkflowAdmin(
  order: OrderRecord,
  updates: {
    status?: OrderStatus;
    kitchenStatus?: StationStatus;
    barStatus?: StationStatus;
    customerMessage?: string;
    checkoutUrl?: string;
  }
): Promise<void> {
  const safeId = order.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `orders/${safeId}`;
  try {
    const nextKitchen = updates.kitchenStatus ?? order.kitchenStatus;
    const nextBar = updates.barStatus ?? order.barStatus;

    let derivedStatus = updates.status ?? order.status;
    if (!updates.status && (updates.kitchenStatus || updates.barStatus)) {
      const foodDone = nextKitchen === 'ready' || nextKitchen === 'not_applicable';
      const drinkDone = nextBar === 'ready' || nextBar === 'not_applicable';
      const anyPreparing = nextKitchen === 'preparing' || nextBar === 'preparing';
      if (foodDone && drinkDone) {
        derivedStatus = 'ready';
      } else if (anyPreparing || nextKitchen === 'ready' || nextBar === 'ready') {
        derivedStatus = 'preparing';
      }
    }

    const nextMessage = (updates.customerMessage ?? order.customerMessage ?? '').trim().slice(0, 240);
    const hasFood = order.items.some((i) => i.kind === 'food');
    const hasDrink = order.items.some((i) => i.kind === 'drink');
    const firstName = order.customerName.trim().split(/\s+/)[0] || 'Cliente';
    const displayLabel =
      order.serviceType === 'table' && order.tableNumber
        ? `Mesa ${order.tableNumber.trim()}`
        : firstName.slice(0, 30);

    const batch = writeBatch(db);

    batch.set(doc(db, 'orders', safeId), {
      orderNsu: order.orderNsu,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      serviceType: order.serviceType,
      tableNumber: order.tableNumber || '',
      deliveryAddress: order.deliveryAddress || '',
      notes: order.notes || '',
      items: order.items,
      subtotalCents: order.subtotalCents,
      deliveryFeeCents: order.deliveryFeeCents,
      totalCents: order.totalCents,
      status: derivedStatus,
      kitchenStatus: nextKitchen,
      barStatus: nextBar,
      customerMessage: nextMessage,
      paymentProvider: order.paymentProvider,
      checkoutUrl: sanitizeAssetUrl(updates.checkoutUrl ?? order.checkoutUrl ?? ''),
      createdAt: order.createdAt,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'orderBoard', safeId), {
      orderNsu: order.orderNsu,
      orderNumber: order.orderNumber,
      displayLabel,
      serviceType: order.serviceType,
      tableNumber: order.tableNumber || '',
      hasFood,
      hasDrink,
      kitchenStatus: nextKitchen,
      barStatus: nextBar,
      overallStatus: derivedStatus,
      customerMessage: nextMessage,
      notes: order.notes || '',
      items: order.items.slice(0, 40).map((it) => ({
        name: it.name,
        quantity: it.quantity,
        kind: it.kind || 'food',
        notes: it.notes || '',
      })),
      createdAt: order.createdAt,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOrderBoardFromKds(
  entry: OrderBoardEntry,
  updates: {
    kitchenStatus?: StationStatus;
    barStatus?: StationStatus;
    overallStatus?: OrderStatus;
    customerMessage?: string;
  }
): Promise<void> {
  const safeId = entry.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `orderBoard/${safeId}`;
  try {
    const nextKitchen = updates.kitchenStatus ?? entry.kitchenStatus;
    const nextBar = updates.barStatus ?? entry.barStatus;

    let nextOverall = updates.overallStatus ?? entry.overallStatus;
    if (!updates.overallStatus && (updates.kitchenStatus || updates.barStatus)) {
      const foodDone = nextKitchen === 'ready' || nextKitchen === 'not_applicable';
      const drinkDone = nextBar === 'ready' || nextBar === 'not_applicable';
      const anyWorking = nextKitchen === 'preparing' || nextBar === 'preparing' || nextKitchen === 'ready' || nextBar === 'ready';
      if (foodDone && drinkDone) {
        nextOverall = 'ready';
      } else if (anyWorking) {
        nextOverall = 'preparing';
      }
    }

    const nextMessage = (updates.customerMessage ?? entry.customerMessage ?? '').trim().slice(0, 240);

    await setDoc(doc(db, 'orderBoard', safeId), {
      orderNsu: entry.orderNsu,
      orderNumber: entry.orderNumber,
      displayLabel: entry.displayLabel,
      serviceType: entry.serviceType,
      tableNumber: entry.tableNumber || '',
      hasFood: entry.hasFood,
      hasDrink: entry.hasDrink,
      kitchenStatus: nextKitchen,
      barStatus: nextBar,
      overallStatus: nextOverall,
      customerMessage: nextMessage,
      notes: entry.notes || '',
      items: entry.items,
      createdAt: entry.createdAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
