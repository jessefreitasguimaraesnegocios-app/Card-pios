import { initializeApp } from 'firebase/app';
import { collection, getDocs, getFirestore, doc, getDoc } from 'firebase/firestore/lite';
import config from './firebase-applet-config.json' with { type: 'json' };
import catalog from './catalog-start.json' with { type: 'json' };

let cached: Promise<typeof catalog> | undefined;
let expires = 0;
async function load() {
  const db = getFirestore(initializeApp(config, 'construction'), config.firestoreDatabaseId);
  const [settings, categories, items] = await Promise.all([
    getDoc(doc(db, 'restaurantSettings/default')),
    getDocs(collection(db, 'categories')),
    getDocs(collection(db, 'menuItems')),
  ]);
  if (!settings.exists() || items.empty || categories.empty) throw Error('Catálogo incompleto');
  return {
    settings: { ...catalog.settings, ...settings.data() },
    categories: categories.docs.map((d) => ({ ...d.data(), id: d.id })),
    items: items.docs.map((d) => ({ ...d.data(), id: d.id })),
  } as typeof catalog;
}
export function publicCatalog() {
  if (!cached || Date.now() > expires) {
    expires = Date.now() + 300000;
    cached = load().catch((error) => {
      expires = Date.now() + 30000;
      throw error;
    });
  }
  return cached;
}
