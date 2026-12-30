import { CustomerProgress } from './components/CustomerProgress';
import { shop, table, api } from './lib/store';
import { GuestTools } from './components/GuestTools';
import { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import type { User } from 'firebase/auth';
import { DEFAULT_RESTAURANT_SETTINGS, INITIAL_CATEGORIES } from './data/cantimSeed';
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
  subscribeAuth,
  subscribeCategories,
  subscribeMenuItems,
  subscribeOrderBoard,
  subscribeOrdersForAdmin,
  subscribeRestaurantSettings,
} from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppView, StorefrontHeader } from './components/StorefrontHeader';
import { HeroSection } from './components/HeroSection';
import { MenuSection } from './components/MenuSection';
import { ExperienceSection } from './components/ExperienceSection';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { OrderBoardView } from './components/OrderBoardView';
const AdminPanel = lazy(() => import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel })));

function AppContent() {
  const [activeView, setActiveView] = useState<AppView>(location.hash === '#admin' ? 'admin' : 'menu');
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [dbSettings, setDbSettings] = useState<RestaurantSettings | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [dbCategories, setDbCategories] = useState<Category[]>([]);
  const [dbItems, setDbItems] = useState<MenuItem[]>([]);
  const [orderBoardEntries, setOrderBoardEntries] = useState<OrderBoardEntry[]>([]);
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(shop + '-cart-' + table) || '[]');
    } catch {
      return [];
    }
  });
  useEffect(() => {
    localStorage.setItem(shop + '-cart-' + table, JSON.stringify(cart));
  }, [cart]);
  const [cartOpen, setCartOpen] = useState(false);
  const lastKey = shop + '-last' + (table ? '-' + table : '');
  const [activeOrderNsu, setActiveOrderNsu] = useState<string | null>(localStorage.getItem(lastKey));
  const [checkoutBanner, setCheckoutBanner] = useState<string>('');

  // Startup connection check & subscriptions
  useEffect(() => {
    const unsubAuth = subscribeAuth(async (currentUser) => {
      setIsAdmin(false);
      setUser(currentUser);
      const adminOk = await checkIsUserAdmin(currentUser);
      setIsAdmin(adminOk);
      setAuthReady(true);
    });

    const unsubSettings = subscribeRestaurantSettings((data) => {
      setDbSettings(data);
      setSettingsLoaded(true);
    });
    const unsubCategories = subscribeCategories((cats) => {
      setDbCategories(cats);
    });
    const unsubItems = subscribeMenuItems((items) => {
      setDbItems(items);
      setItemsLoaded(true);
    });

    return () => {
      unsubAuth();
      unsubSettings();
      unsubCategories();
      unsubItems();
    };
  }, []);

  useEffect(() => {
    if (activeView !== 'board') return;
    return subscribeOrderBoard(setOrderBoardEntries);
  }, [activeView]);
  // Admin-only orders subscription (gated on authReady + isAdmin)
  useEffect(() => {
    if (!authReady || !isAdmin || activeView !== 'admin') {
      setAdminOrders([]);
      return;
    }
    const unsubOrders = subscribeOrdersForAdmin((list) => {
      setAdminOrders(list);
    });
    return () => unsubOrders();
  }, [authReady, isAdmin, activeView]);

  const settings = dbSettings || DEFAULT_RESTAURANT_SETTINGS;
  const categories = dbCategories;
  const items = dbItems;
  useEffect(() => {
    if (itemsLoaded && !settings.unavailable)
      setCart((old) =>
        old.flatMap((line) => {
          const item = items.find((i) => i.id === line.item.id && i.available);
          return item ? [{ ...line, item }] : [];
        }),
      );
  }, [itemsLoaded, items]);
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
      const slug = params.get('slug') || params.get('invoice_slug');
      setCheckoutBanner('Conferindo pagamento. Se já pagou, não pague novamente.');
      if (orderNsu && transactionNsu && slug) {
        api('verify', { orderNsu, transactionNsu, slug })
          .then((res) => {
            localStorage.setItem(lastKey, orderNsu);
            setActiveOrderNsu(orderNsu);
            if (res.review || !res.paid) {
              setCheckoutBanner('Consulte a equipe para conferir o pagamento. Não pague novamente.');
            } else if (res.paid) {
              setCheckoutBanner('Pagamento confirmado na InfinitePay.');
              history.replaceState(null, '', location.pathname + (table ? '?mesa=' + table : ''));
            }
          })
          .catch(() =>
            setCheckoutBanner('Confirmação pendente. Consulte a equipe antes de pagar novamente.'),
          );
      }
    }
  }, []);

  const cartQuantities = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of cart) {
      map[entry.item.id] = (map[entry.item.id] || 0) + entry.quantity;
    }
    return map;
  }, [cart]);

  const cartCount = useMemo(() => cart.reduce((acc, c) => acc + c.quantity, 0), [cart]);

  const cartSubtotalCents = useMemo(
    () => cart.reduce((acc, c) => acc + c.item.priceCents * c.quantity, 0),
    [cart],
  );

  const handleAddToCart = (item: MenuItem, quantity = 1, notes = '') => {
    setCart((prev) => {
      const cleanNotes = notes.trim();
      const idx = prev.findIndex((c) => c.item.id === item.id && (c.notes || '') === cleanNotes);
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
        notes !== undefined ? c.item.id === itemId && (c.notes || '') === notes : c.item.id === itemId,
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

  if (!settingsLoaded || !itemsLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F6F2] text-[#5C5E5A] text-sm">
        Carregando cardápio… <span id="load-status" role="alert" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: settings.bgColor }}>
      <StorefrontHeader
        settings={settings}
        activeView={activeView}
        onChangeView={setActiveView}
        cartCount={cartCount}
        cartSubtotalCents={cartSubtotalCents}
        onOpenCart={() => setCartOpen(!settings.unavailable)}
      />

      {activeView === 'menu' && !settings.unavailable && (
        <div className="text-center py-2 px-4 text-sm font-semibold bg-[#16382c] text-white">
          {settings.accepting === false
            ? 'Fechado para novos pedidos · consulte o cardápio'
            : 'Pedidos abertos · preparo em cerca de ' + (settings.prepMinutes || 30) + ' min'}
        </div>
      )}
      {settings.unavailable && (
        <p role="alert" className="bg-amber-100 text-center p-3">
          Site em construção. Consulte o cardápio. Os pedidos ainda estão desativados.
        </p>
      )}
      {checkoutBanner && (
        <div className="bg-[#16382C] text-white text-xs sm:text-sm py-2.5 px-4 text-center font-medium">
          {checkoutBanner}
        </div>
      )}

      {activeOrderNsu && activeView === 'menu' && (
        <CustomerProgress
          key={activeOrderNsu}
          id={activeOrderNsu}
          banner={checkoutBanner}
          close={() => {
            localStorage.removeItem(lastKey);
            setActiveOrderNsu(null);
            setCheckoutBanner('');
          }}
        />
      )}

      <main className="flex-1">
        {activeView === 'menu' && (
          <>
            {!(table && settings.enableTableService) && (
              <HeroSection
                settings={settings}
                onExploreMenu={() =>
                  document.getElementById('cardapio')?.scrollIntoView({ behavior: 'smooth' })
                }
                onOpenBoard={() => setActiveView('board')}
              />
            )}
            <GuestTools
              tracking={!!activeOrderNsu}
              settings={settings}
              count={settings.unavailable ? 0 : cartCount}
              total={cartSubtotalCents}
              open={() => setCartOpen(true)}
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
          <Suspense fallback={<p>Carregando gestão…</p>}>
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
          </Suspense>
        )}
      </main>

      <footer className="border-t border-black/[0.08] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#5C5E5A]">
          <div>
            <p className="font-display text-base font-semibold text-[#161816]">{settings.name}</p>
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
        items={items}
        add={handleAddToCart}
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        settings={settings}
        cart={cart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onClearCart={() => setCart([])}
        onOrderCreated={(orderNsu) => {
          setCheckoutBanner('');
          localStorage.setItem(lastKey, orderNsu);
          setActiveOrderNsu(orderNsu);
        }}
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
