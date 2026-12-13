import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  DEFAULT_RESTAURANT_SETTINGS,
  INITIAL_CATEGORIES,
  INITIAL_MENU_ITEMS,
} from './data/cantimSeed';
import {
  CartItem,
  Category,
  MenuItem,
  OrderBoardEntry,
  OrderRecord,
  RestaurantSettings,
} from './types/restaurant';
import {
  checkIsUserAdmin,
  seedCantimDatabase,
  subscribeAuth,
  subscribeCategories,
  subscribeMenuItems,
  subscribeOrderBoard,
  subscribeOrdersForAdmin,
  subscribeRestaurantSettings,
  testConnection,
} from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppView, StorefrontHeader } from './components/StorefrontHeader';
import { HeroSection } from './components/HeroSection';
import { MenuSection } from './components/MenuSection';
import { ExperienceSection } from './components/ExperienceSection';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { LiveCustomerOrderBar, OrderBoardView } from './components/OrderBoardView';
import { AdminPanel } from './components/AdminPanel';

function AppContent() {
  const [activeView, setActiveView] = useState<AppView>('menu');
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [dbSettings, setDbSettings] = useState<RestaurantSettings | null>(() => {
    try {
      const cached = localStorage.getItem('cantim_settings_cache');
      return cached ? (JSON.parse(cached) as RestaurantSettings) : null;
    } catch {
      return null;
    }
  });
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [dbCategories, setDbCategories] = useState<Category[]>([]);
  const [dbItems, setDbItems] = useState<MenuItem[]>([]);
  const [orderBoardEntries, setOrderBoardEntries] = useState<OrderBoardEntry[]>([]);
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);
  const autoSeedAttemptedRef = useRef(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [activeOrderNsu, setActiveOrderNsu] = useState<string | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<string>('');

  // Startup connection check & subscriptions
  useEffect(() => {
    testConnection();

    const unsubAuth = subscribeAuth(async (currentUser) => {
      setUser(currentUser);
      const adminOk = await checkIsUserAdmin(currentUser);
      setIsAdmin(adminOk);
      setAuthReady(true);
    });

    const unsubSettings = subscribeRestaurantSettings((data) => {
      setDbSettings(data);
      setSettingsLoaded(true);
      if (data) {
        try {
          localStorage.setItem('cantim_settings_cache', JSON.stringify(data));
        } catch {
          // Ignore storage quota
        }
      }
    });
    const unsubCategories = subscribeCategories((cats) => {
      setDbCategories(cats);
      setCategoriesLoaded(true);
    });
    const unsubItems = subscribeMenuItems((items) => {
      setDbItems(items);
      setItemsLoaded(true);
    });
    const unsubBoard = subscribeOrderBoard((entries) => {
      setOrderBoardEntries(entries);
    });

    return () => {
      unsubAuth();
      unsubSettings();
      unsubCategories();
      unsubItems();
      unsubBoard();
    };
  }, []);

  // Admin-only orders subscription (gated on authReady + isAdmin)
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAdminOrders([]);
      return;
    }
    const unsubOrders = subscribeOrdersForAdmin((list) => {
      setAdminOrders(list);
    });
    return () => unsubOrders();
  }, [authReady, isAdmin]);

  // Auto-populate missing food/drink categories & items if Firestore is empty or partial
  useEffect(() => {
    if (!authReady || !isAdmin || !categoriesLoaded || !itemsLoaded) return;
    if (autoSeedAttemptedRef.current) return;

    const missingSeed =
      dbCategories.length < INITIAL_CATEGORIES.length || dbItems.length < 5;
    if (!missingSeed) return;

    autoSeedAttemptedRef.current = true;
    seedCantimDatabase({ onlyMissing: true }).catch(() => {
      // Handled inside firebase.ts
    });
  }, [authReady, isAdmin, categoriesLoaded, itemsLoaded, dbCategories.length, dbItems.length]);

  const settings = dbSettings || DEFAULT_RESTAURANT_SETTINGS;
  const categories = useMemo(() => {
    if (dbCategories.length >= INITIAL_CATEGORIES.length) return dbCategories;
    const byId = new Map<string, Category>();
    for (const c of INITIAL_CATEGORIES) byId.set(c.id, c);
    for (const c of dbCategories) byId.set(c.id, c);
    return Array.from(byId.values()).sort((a, b) => a.order - b.order);
  }, [dbCategories]);

  const items = useMemo(() => {
    const seedPhotoById: Record<string, string> = {};
    for (const seed of INITIAL_MENU_ITEMS) {
      if (seed.imageUrl) seedPhotoById[seed.id] = seed.imageUrl;
    }

    let raw: MenuItem[];
    if (dbItems.length >= 5) {
      raw = dbItems;
    } else {
      const byId = new Map<string, MenuItem>();
      for (const seed of INITIAL_MENU_ITEMS) byId.set(seed.id, seed);
      for (const item of dbItems) byId.set(item.id, item);
      raw = Array.from(byId.values()).sort((a, b) => a.order - b.order);
    }

    return raw.map((it) => ({
      ...it,
      imageUrl: it.imageUrl || seedPhotoById[it.id] || '',
    }));
  }, [dbItems]);

  // Apply live CSS variables for White-Label theming
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', settings.primaryColor);
    root.style.setProperty('--brand-accent', settings.accentColor);
    root.style.setProperty('--brand-bg', settings.bgColor);
    document.title = `${settings.name} — Cardápio Digital & Pedidos`;
  }, [settings]);

  // Verify InfinitePay return params if redirected back
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('checkout') === 'return') {
      const orderNsu = params.get('order_nsu') || params.get('order');
      const transactionNsu = params.get('transaction_nsu');
      const slug = params.get('slug');
      if (orderNsu) {
        setActiveOrderNsu(orderNsu);
      }
      if (orderNsu && transactionNsu && slug && settings.infinitePayHandle) {
        fetch('/api/checkout/infinitepay/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            handle: settings.infinitePayHandle,
            orderNsu,
            transactionNsu,
            slug,
          }),
        })
          .then((r) => r.json())
          .then((res) => {
            if (res.paid) {
              setCheckoutBanner(`Pagamento confirmado na InfinitePay para o pedido ${orderNsu}!`);
            }
          })
          .catch(() => {});
      }
    }
  }, [settings.infinitePayHandle]);

  const cartQuantities = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of cart) {
      map[entry.item.id] = (map[entry.item.id] || 0) + entry.quantity;
    }
    return map;
  }, [cart]);

  const cartCount = useMemo(
    () => cart.reduce((acc, c) => acc + c.quantity, 0),
    [cart]
  );

  const cartSubtotalCents = useMemo(
    () => cart.reduce((acc, c) => acc + c.item.priceCents * c.quantity, 0),
    [cart]
  );

  const handleAddToCart = (item: MenuItem, quantity = 1, notes = '') => {
    setCart((prev) => {
      const cleanNotes = notes.trim();
      const idx = prev.findIndex(
        (c) => c.item.id === item.id && (c.notes || '') === cleanNotes
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + quantity };
        return copy;
      }
      return [...prev, { item, quantity, notes: cleanNotes }];
    });
  };

  const handleUpdateCartQuantity = (itemId: string, delta: number, notes?: string) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) =>
        notes !== undefined
          ? c.item.id === itemId && (c.notes || '') === notes
          : c.item.id === itemId
      );
      if (idx < 0) return prev;
      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      const copy = [...prev];
      copy[idx] = { ...copy[idx], quantity: nextQty };
      return copy;
    });
  };

  const activeCustomerOrder = useMemo(
    () => orderBoardEntries.find((e) => e.orderNsu === activeOrderNsu) || null,
    [orderBoardEntries, activeOrderNsu]
  );

  if (!settingsLoaded && !dbSettings) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F6F2] text-[#5C5E5A] text-sm">
        Carregando cardápio...
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: settings.bgColor }}
    >
      <StorefrontHeader
        settings={settings}
        activeView={activeView}
        onChangeView={setActiveView}
        cartCount={cartCount}
        cartSubtotalCents={cartSubtotalCents}
        onOpenCart={() => setCartOpen(true)}
      />

      {checkoutBanner && (
        <div className="bg-[#16382C] text-white text-xs sm:text-sm py-2.5 px-4 text-center font-medium">
          {checkoutBanner}
        </div>
      )}

      {activeCustomerOrder && activeView !== 'board' && (
        <LiveCustomerOrderBar
          order={activeCustomerOrder}
          settings={settings}
          onOpenBoard={() => setActiveView('board')}
        />
      )}

      <main className="flex-1">
        {activeView === 'menu' && (
          <>
            <HeroSection
              settings={settings}
              onExploreMenu={() =>
                document.getElementById('cardapio')?.scrollIntoView({ behavior: 'smooth' })
              }
              onOpenBoard={() => setActiveView('board')}
            />
            <MenuSection
              settings={settings}
              categories={categories}
              items={items}
              cartQuantities={cartQuantities}
              onAddToCart={handleAddToCart}
              onUpdateCartQuantity={handleUpdateCartQuantity}
            />
            <ExperienceSection settings={settings} />
          </>
        )}

        {activeView === 'board' && (
          <OrderBoardView
            settings={settings}
            entries={orderBoardEntries}
            highlightedOrderNsu={activeOrderNsu}
          />
        )}

        {activeView === 'admin' && (
          <AdminPanel
            user={user}
            isAdmin={isAdmin}
            authReady={authReady}
            settings={settings}
            categories={categories}
            items={items}
            orders={adminOrders}
            hasFirestoreSeed={dbCategories.length >= INITIAL_CATEGORIES.length && dbItems.length >= 5}
          />
        )}
      </main>

      <footer className="border-t border-black/[0.08] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#5C5E5A]">
          <div>
            <p className="font-display text-base font-semibold text-[#161816]">
              {settings.name}
            </p>
            <p className="mt-1">{settings.address}</p>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveView('menu')}
              className="hover:text-[#161816] transition-colors"
            >
              Cardápio
            </button>
            <button
              type="button"
              onClick={() => setActiveView('board')}
              className="hover:text-[#161816] transition-colors"
            >
              Painel TV
            </button>
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className="hover:text-[#161816] transition-colors"
            >
              Admin & Cozinha
            </button>
          </div>
        </div>
      </footer>

      <CartCheckoutDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        settings={settings}
        cart={cart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onClearCart={() => setCart([])}
        onOrderCreated={(orderNsu) => setActiveOrderNsu(orderNsu)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
