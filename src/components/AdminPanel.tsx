import { TeamQueue } from './TeamQueue';
import { OwnerNav, Timer, Service } from './Owner';
import { Wizard } from './Wizard';
import { Share, PayGuide } from './Share';
import { Importer, ProductTools, SortGroups } from './ProductTools';
import { api, shop, setKitchenOpen } from '../lib/store';
import { Dashboard } from './Dashboard';
import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  ChefHat,
  Clock,
  CreditCard,
  ExternalLink,
  LogOut,
  MessageSquare,
  Music,
  Palette,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Smile,
  Trash2,
  UtensilsCrossed,
  Wine,
} from 'lucide-react';
import {
  Category,
  ItemKind,
  MenuItem,
  OrderRecord,
  OrderStatus,
  RestaurantSettings,
  StationStatus,
} from '../types/restaurant';
import { DEFAULT_RESTAURANT_SETTINGS, STUDIO_IMAGE_GALLERY, WHITE_LABEL_PRESETS } from '../data/cantimSeed';
import {
  removeCategory,
  removeMenuItem,
  saveCategory,
  saveMenuItem,
  saveRestaurantSettings,
  seedCantimDatabase,
  signInAdminWithGoogle,
  signOutAdmin,
  updateOrderWorkflowAdmin,
} from '../lib/firebase';
import { formatBRL } from '../utils/format';

type KdsStationFilter = 'all' | 'kitchen' | 'bar';

interface AdminPanelProps {
  user: User | null;
  isAdmin: boolean;
  authReady: boolean;
  settings: RestaurantSettings;
  categories: Category[];
  items: MenuItem[];
  orders: OrderRecord[];
  hasFirestoreSeed: boolean;
}

const QUICK_CUSTOMER_MESSAGES = [
  'Pedido pronto! Pode retirar no balcão.',
  'Saindo agora para a sua mesa!',
  'Faltam cerca de 5 minutos para ficar pronto.',
  'Drinks prontos no Bar! Cozinha finalizando os pratos.',
];

export function AdminPanel({
  user,
  isAdmin,
  authReady,
  settings,
  categories,
  items,
  orders,
  hasFirestoreSeed,
}: AdminPanelProps) {
  const [role, setRole] = useState('');
  useEffect(() => {
    let live = true;
    setRole('');
    if (isAdmin)
      api('access')
        .then((x) => {
          if (live) setRole(x.role || 'denied');
        })
        .catch(() => {
          if (live) setRole('denied');
        });
    return () => {
      live = false;
    };
  }, [user, isAdmin]);
  const team = ['cook', 'bar', 'waiter'].includes(role);
  const restricted = team || !role || role === 'kitchen';
  const [tab, setTab] = useState('home');
  const [phase, setPhase] = useState(0);
  const activeTab = restricted && tab !== 'help' ? 'kds' : tab;
  const [sync, setSync] = useState(0);
  useEffect(() => {
    const update = (event: Event) => setSync((event as CustomEvent<number>).detail);
    window.addEventListener('order-sync', update);
    setKitchenOpen(activeTab === 'kds' && !!role && role !== 'denied' && isAdmin);
    return () => {
      setKitchenOpen(false);
      window.removeEventListener('order-sync', update);
    };
  }, [activeTab, role, isAdmin]);
  function go(t: string) {
    if (['delivery', 'finance', 'home'].includes(t)) window.dispatchEvent(new Event('refresh-orders'));
    setTab(t);
    setPhase(0);
    window.scrollTo({ top: 0 });
  }
  useEffect(() => {
    if (
      role &&
      !restricted &&
      settings.setupDone === false &&
      (!localStorage.getItem('welcome-' + user?.uid + location.pathname) ||
        !!localStorage.getItem('setup-v1-' + shop + user?.uid))
    ) {
      setTab('setup');
      localStorage.setItem('welcome-' + user?.uid + location.pathname, '1');
    }
  }, [role, user?.uid]);
  function stage(o: OrderRecord) {
    return o.status === 'cancelled' || (!o.paidAt && o.paymentProvider === 'infinitepay')
      ? 0
      : o.status === 'completed'
        ? 4
        : o.status === 'ready'
          ? 3
          : o.status === 'preparing'
            ? 2
            : 1;
  }
  const [kdsStation, setKdsStation] = useState<KdsStationFilter>('all');
  const [draftSettings, setDraftSettings] = useState<RestaurantSettings>(settings);
  const [fee, setFee] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // Message drafts per order ID
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});

  // Menu Item Form State
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPriceBRL, setItemPriceBRL] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState(categories[0]?.id || 'cat_tira_gostos');
  const [itemKind, setItemKind] = useState<ItemKind>('food');
  const [itemPortion, setItemPortion] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [family, setFamily] = useState('');
  const [addons, setAddons] = useState<string[]>([]);
  const [itemFeatured, setItemFeatured] = useState(false);
  const [itemAvailable, setItemAvailable] = useState(true);

  // Category Form State
  const [productQuery, queryProduct] = useState('');
  const [catName, setCatName] = useState('');
  const [catKind, setCatKind] = useState<ItemKind>('food');
  const [catOrder, setCatOrder] = useState('');
  const [newAmenity, setNewAmenity] = useState('');

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (categories.length > 0 && !categories.some((c) => c.id === itemCategoryId)) {
      setItemCategoryId(categories[0].id);
    }
  }, [categories, itemCategoryId]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const handleLogin = async () => {
    setAuthLoading(true);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao entrar com Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSeed = async (onlyMissing = false) => {
    setSeeding(true);
    try {
      await seedCantimDatabase({ onlyMissing });
      showToast(
        onlyMissing
          ? 'Itens e categorias faltantes preenchidos no cardápio.'
          : 'Todos os 14 itens padrão (comidas e bebidas) do Cantim Savassi foram restaurados.',
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingSettings(true);
    try {
      const tag = draftSettings.infinitePayHandle?.trim().replace(/^\$/, '') || '';
      if (
        role !== 'manager' &&
        tag !== (settings.infinitePayHandle || '') &&
        !window.confirm(
          tag
            ? 'Confirma que a conta $' + tag + ' deve receber as novas vendas?'
            : 'Desativar o pagamento online?',
        )
      )
        return;
      const editedFee = fee?.trim().replace(',', '.');
      if (editedFee !== undefined && !/^\d+(\.\d{1,2})?$/.test(editedFee))
        throw Error('Informe a taxa em reais, como 6,50.');
      await saveRestaurantSettings({
        ...draftSettings,
        deliveryFeeCents:
          editedFee === undefined ? draftSettings.deliveryFeeCents : Math.round(Number(editedFee) * 100),
      });
      setFee(null);
      showToast('Configurações salvas e publicadas em tempo real.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Falha ao salvar configurações');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categories.length) {
      showToast('Crie uma categoria primeiro.');
      go('categories');
      return;
    }
    if (!itemName.trim()) return;
    const normalizedPrice = Number(itemPriceBRL.replace(',', '.'));
    const priceCents = Math.max(
      0,
      Math.round((Number.isFinite(normalizedPrice) ? normalizedPrice : 0) * 100),
    );
    const id = editingItemId || `item_${Date.now().toString(36)}`;
    if (!priceCents) {
      showToast('Informe um preço acima de zero.');
      return;
    }
    const selectedCategory = categories.find((c) => c.id === itemCategoryId);

    try {
      await saveMenuItem({
        id,
        name: itemName.trim(),
        sizeGroup: family.trim(),
        addonIds: addons,
        description: itemDesc.trim(),
        priceCents,
        categoryId: itemCategoryId,
        kind: selectedCategory?.kind || itemKind,
        imageUrl: itemImageUrl.trim(),
        portionInfo: itemPortion.trim(),
        featured: itemFeatured,
        available: itemAvailable,
        order: editingItemId
          ? (items.find((i) => i.id === editingItemId)?.order ?? items.length + 1)
          : items.length + 1,
      });
    } catch (e) {
      showToast(String(e));
      return;
    }
    setEditingItemId(null);
    setFamily('');
    setAddons([]);
    setItemName('');
    setItemDesc('');
    setItemPriceBRL('');
    setItemPortion('');
    setItemImageUrl('');
    setItemFeatured(false);
    setItemAvailable(true);
    showToast(editingItemId ? 'Item atualizado no cardápio.' : 'Novo item adicionado ao cardápio.');
  };

  const startEditItem = (item: MenuItem) => {
    setEditingItemId(item.id);
    setFamily(item.sizeGroup || '');
    setAddons(item.addonIds || []);
    setItemName(item.name);
    setItemDesc(item.description);
    setItemPriceBRL((item.priceCents / 100).toFixed(2));
    setItemCategoryId(item.categoryId);
    setItemKind(item.kind);
    setItemPortion(item.portionInfo);
    setItemImageUrl(item.imageUrl);
    setItemFeatured(item.featured);
    setItemAvailable(item.available);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const id = `cat_${Date.now().toString(36)}`;
    try {
      await saveCategory({
        id,
        name: catName.trim(),
        kind: catKind,
        order: Number(catOrder) || categories.length + 1,
        active: true,
      });
    } catch (e) {
      showToast(String(e));
      return;
    }
    setCatName('');
    showToast('Categoria criada. Abra Cardápio para adicionar produtos.');
  };

  const handleStationUpdate = async (order: OrderRecord, station: 'kitchen' | 'bar', next: StationStatus) => {
    const autoMsg =
      next === 'ready'
        ? station === 'kitchen'
          ? 'Cozinha finalizou os pratos!'
          : 'Bar finalizou as bebidas!'
        : station === 'kitchen'
          ? 'Cozinha iniciou o preparo.'
          : 'Bar preparando as bebidas.';

    if (
      !(await updateOrderWorkflowAdmin(order, {
        ...(station === 'kitchen' ? { kitchenStatus: next } : { barStatus: next }),
        customerMessage: messageDrafts[order.id] ?? autoMsg,
      }))
    )
      return;
    showToast(`Pedido ${order.orderNumber} atualizado.`);
  };

  const handleSendCustomerMessage = async (order: OrderRecord, text?: string) => {
    const msg = (text ?? messageDrafts[order.id] ?? '').trim();
    if (!msg) return;
    if (!(await updateOrderWorkflowAdmin(order, { customerMessage: msg }))) return;
    setMessageDrafts((prev) => ({ ...prev, [order.id]: msg }));
    showToast(`Mensagem enviada para o cliente do pedido ${order.orderNumber}.`);
  };

  const handleOrderStatus = async (order: OrderRecord, status: OrderStatus) => {
    if (
      status === 'cancelled' &&
      !confirm('Cancelar o pedido ' + order.orderNumber + ' e devolver o estoque?')
    )
      return;
    if (!(await updateOrderWorkflowAdmin(order, { status }))) return;
    showToast(`Pedido ${order.orderNumber} atualizado.`);
  };

  if (!authReady) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm text-[#5C5E5A]">
        Verificando sessão administrativa...
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <section className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white border border-black/10 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-lg flex items-center justify-center text-white"
              style={{ backgroundColor: settings.primaryColor }}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#161816]">Gerenciar restaurante</h1>
              <p className="text-xs text-[#5C5E5A]">Acesso restrito ao proprietário e equipe autorizada</p>
            </div>
          </div>

          <p className="text-sm text-[#4B4D49] leading-relaxed">
            Entre com a conta Google cadastrada para sua loja. Você poderá acompanhar os pedidos e acessar as
            ferramentas da sua função.
          </p>

          {user && !isAdmin && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Você está conectado como <strong>{user.email}</strong>, que não possui permissão de
              administrador neste restaurante.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={authLoading}
              onClick={handleLogin}
              className="btn-tactile px-5 py-3 rounded-lg text-sm font-semibold text-white"
              style={{ backgroundColor: settings.primaryColor }}
            >
              {authLoading ? 'Conectando...' : 'Entrar com Google Admin'}
            </button>
            {user && (
              <button
                type="button"
                onClick={signOutAdmin}
                className="px-4 py-3 rounded-lg border border-black/15 text-sm font-semibold text-[#161816]"
              >
                Sair da conta
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (role === 'denied')
    return (
      <button className="p-6" onClick={() => location.reload()}>
        Não foi possível conferir o acesso. Tentar novamente
      </button>
    );
  if (!role) return <p className="p-6">Conferindo acesso da equipe…</p>;
  const activeKdsOrders = orders.filter(
    (o) =>
      (o.paymentProvider !== 'infinitepay' || o.status !== 'pending') &&
      o.status !== 'completed' &&
      o.status !== 'cancelled',
  );

  if (team) return <TeamQueue role={role} orders={activeKdsOrders} sync={sync} />;
  const filteredKdsOrders = activeKdsOrders.filter((order) => {
    if (phase && stage(order) !== phase) return false;
    if (kdsStation === 'kitchen') return order.kitchenStatus !== 'not_applicable';
    if (kdsStation === 'bar') return order.barStatus !== 'not_applicable';
    return true;
  });

  return (
    <section className="owner">
      <OwnerNav tab={activeTab} go={go} role={role} count={activeKdsOrders.length} settings={settings} />
      {feedback && (
        <div className="onotice" role="status">
          {feedback}
        </div>
      )}
      {activeTab === 'setup' && (
        <Wizard
          canPay={role !== 'manager'}
          user={user.uid}
          settings={settings}
          items={items.length}
          go={go}
        />
      )}
      {activeTab === 'service' && <Service settings={settings} go={go} />}
      {['tables', 'share'].includes(activeTab) && (
        <Share key={activeTab} s={settings} tables={activeTab === 'tables'} />
      )}
      {activeTab === 'payments' && <PayGuide settings={settings} />}
      {activeTab === 'delivery' && (
        <section className="ocard">
          <h2>Entrega em domicílio</h2>
          <p>
            {settings.enableDelivery && (settings.payOnDelivery || settings.online)
              ? 'Taxa de entrega: ' + formatBRL(settings.deliveryFeeCents)
              : 'Entrega desativada. Habilite o pagamento online ou na entrega.'}
          </p>
          {!orders.some(
            (o) =>
              o.serviceType === 'delivery' &&
              o.status !== 'cancelled' &&
              (o.paidAt || o.paymentProvider === 'counter'),
          ) && <small>Nenhuma entrega recebida.</small>}
          <p>Configure a taxa e as formas de pagamento na seção Recebimentos.</p>
          <button className="obtn" onClick={() => go('payments')}>
            Configurar entregas
          </button>
          {orders
            .filter(
              (o) =>
                o.serviceType === 'delivery' &&
                o.status !== 'cancelled' &&
                (o.paidAt || o.paymentProvider === 'counter'),
            )
            .map((o) => (
              <div key={o.id}>
                <strong>
                  {o.orderNumber} · {o.customerName} · {formatBRL(o.totalCents)}
                </strong>
                <p>
                  {o.deliveryAddress} ·{' '}
                  {o.status === 'completed' ? 'Entregue' : o.status === 'ready' ? 'Pronto' : 'Em aberto'}
                </p>
                <p>{o.paidAt ? 'Pago' : 'Cobrar na entrega'}</p>
                <button
                  onClick={() => {
                    go('kds');
                    if (o.status === 'completed') setPhase(4);
                  }}
                >
                  Ver pedidos
                </button>
              </div>
            ))}
        </section>
      )}
      {activeTab === 'menu' && (
        <>
          <Importer go={go} />
          {!categories.length && (
            <button className="otip" onClick={() => go('categories')}>
              Primeiro, crie uma categoria →
            </button>
          )}
        </>
      )}
      {activeTab === 'categories' && <SortGroups categories={categories} />}
      <Dashboard tab={activeTab} go={go} orders={orders} items={items} settings={settings} />
      {activeTab === 'kds' && (
        <div className="ophases">
          <button onClick={() => window.dispatchEvent(new Event('refresh-orders'))}>Atualizar pedidos</button>
          {['Todos', 'Novos', 'Em preparo', 'Prontos', 'Finalizados'].map((label, i) => (
            <button key={label} aria-pressed={phase === i} onClick={() => setPhase(i)}>
              {label} <b>{i ? orders.filter((o) => stage(o) === i).length : activeKdsOrders.length}</b>
            </button>
          ))}
        </div>
      )}
      {activeTab === 'kds' && phase === 4 && (
        <div className="ocard">
          {orders
            .filter((o) => o.status === 'completed')
            .map((o) => (
              <p key={o.id}>
                {o.orderNumber} · {o.customerName} · {formatBRL(o.totalCents)}
              </p>
            ))}
          {!orders.some((o) => o.status === 'completed') && <p>Nenhum pedido finalizado.</p>}
        </div>
      )}

      {activeTab === 'kds' && phase !== 4 && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center p-1 bg-black/[0.05] rounded-lg">
              <button
                type="button"
                onClick={() => setKdsStation('all')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                  kdsStation === 'all' ? 'bg-white text-[#161816] shadow-sm' : 'text-[#5C5E5A]'
                }`}
              >
                Tudo
              </button>
              <button
                type="button"
                onClick={() => setKdsStation('kitchen')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                  kdsStation === 'kitchen' ? 'bg-white text-[#161816] shadow-sm' : 'text-[#5C5E5A]'
                }`}
              >
                <ChefHat className="w-3.5 h-3.5" />
                <span>Cozinha</span>
              </button>
              <button
                type="button"
                onClick={() => setKdsStation('bar')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                  kdsStation === 'bar' ? 'bg-white text-[#161816] shadow-sm' : 'text-[#5C5E5A]'
                }`}
              >
                <Wine className="w-3.5 h-3.5" />
                <span>Bar</span>
              </button>
            </div>

            <p className="text-xs text-[#5C5E5A]">
              {sync < 0
                ? 'Sem conexão. Os pedidos podem estar desatualizados. Toque em Atualizar pedidos.'
                : sync
                  ? 'Última atualização às ' + new Date(sync).toLocaleTimeString('pt-BR')
                  : 'Buscando pedidos…'}
            </p>
          </div>

          {filteredKdsOrders.length === 0 ? (
            <div className="bg-white border border-black/10 rounded-xl p-12 text-center">
              <p className="font-display text-xl text-[#161816] mb-1">Fila livre nesta estação</p>
              <p className="text-sm text-[#5C5E5A]">
                Novos pedidos realizados pelo cardápio aparecerão aqui automaticamente.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {filteredKdsOrders.map((order) => {
                const foodItems = order.items.filter((i) => i.kind !== 'drink');
                const drinkItems = order.items.filter((i) => i.kind === 'drink');
                const draftMsg = messageDrafts[order.id] ?? order.customerMessage ?? '';
                const cleanPhone = order.customerPhone.replace(/\D/g, '');
                const whatsappHref = cleanPhone
                  ? `https://wa.me/${cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`}?text=${encodeURIComponent(
                      `Olá ${order.customerName}! Sobre seu pedido ${order.orderNumber} no ${settings.name}: ${draftMsg || 'Seu pedido está sendo preparado.'}`,
                    )}`
                  : '';

                return (
                  <div
                    key={order.id}
                    className="bg-white border border-black/12 rounded-xl p-6 flex flex-col justify-between space-y-5"
                  >
                    <div>
                      <Timer order={order} minutes={settings.prepMinutes || 30} />
                      <div className="flex items-start justify-between gap-4 pb-4 border-b border-black/[0.07]">
                        <div>
                          <div className="flex items-baseline gap-2.5">
                            <span className="font-mono-num text-2xl font-bold text-[#161816]">
                              {order.orderNumber}
                            </span>
                            <span className="text-sm font-semibold text-[#161816]">{order.customerName}</span>
                          </div>
                          <p className="text-xs text-[#5C5E5A] mt-1">
                            {order.serviceType === 'table'
                              ? `Mesa ${order.tableNumber || '-'}`
                              : order.serviceType === 'delivery'
                                ? `Delivery: ${order.deliveryAddress}`
                                : 'Retirada no balcão'}{' '}
                            · <span className="font-mono-num">{order.customerPhone}</span>
                          </p>
                        </div>

                        <span className="font-mono-num text-sm font-semibold text-[#161816]">
                          {formatBRL(order.totalCents)}
                        </span>
                      </div>

                      {/* Station Items */}
                      <div className="mt-4 space-y-4">
                        {foodItems.length > 0 && kdsStation !== 'bar' && (
                          <div className="p-4 rounded-lg bg-[#F7F6F2] border border-black/[0.06]">
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#161816]">
                                <ChefHat className="w-4 h-4" />
                                <span>
                                  Estação Cozinha ·{' '}
                                  {order.kitchenStatus === 'ready'
                                    ? 'Pronto'
                                    : order.kitchenStatus === 'preparing'
                                      ? 'Em preparo'
                                      : 'Na fila'}
                                </span>
                              </span>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={order.kitchenStatus === 'ready'}
                                  onClick={() => handleStationUpdate(order, 'kitchen', 'preparing')}
                                  className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                                    order.kitchenStatus === 'preparing'
                                      ? 'bg-[#161816] text-white border-transparent'
                                      : 'bg-white text-[#161816] border-black/15'
                                  }`}
                                >
                                  Preparar
                                </button>
                                <button
                                  type="button"
                                  disabled={order.kitchenStatus === 'ready'}
                                  onClick={() => handleStationUpdate(order, 'kitchen', 'ready')}
                                  className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                                    order.kitchenStatus === 'ready'
                                      ? 'text-white border-transparent'
                                      : 'bg-white text-[#161816] border-black/15'
                                  }`}
                                  style={
                                    order.kitchenStatus === 'ready'
                                      ? { backgroundColor: settings.primaryColor }
                                      : undefined
                                  }
                                >
                                  Pronto Cozinha
                                </button>
                              </div>
                            </div>

                            <ul className="space-y-1.5 text-sm text-[#161816]">
                              {foodItems.map((it, idx) => (
                                <li key={idx}>
                                  <span className="font-mono-num font-bold mr-2">{it.quantity}x</span>
                                  <span>{it.name}</span>
                                  {it.notes && (
                                    <span className="block text-xs text-[#5C5E5A] ml-6 italic">
                                      Obs.: {it.notes}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {drinkItems.length > 0 && kdsStation !== 'kitchen' && (
                          <div className="p-4 rounded-lg bg-[#F7F6F2] border border-black/[0.06]">
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#161816]">
                                <Wine className="w-4 h-4" />
                                <span>
                                  Estação Bar ·{' '}
                                  {order.barStatus === 'ready'
                                    ? 'Pronto'
                                    : order.barStatus === 'preparing'
                                      ? 'Em preparo'
                                      : 'Na fila'}
                                </span>
                              </span>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={order.barStatus === 'ready'}
                                  onClick={() => handleStationUpdate(order, 'bar', 'preparing')}
                                  className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                                    order.barStatus === 'preparing'
                                      ? 'bg-[#161816] text-white border-transparent'
                                      : 'bg-white text-[#161816] border-black/15'
                                  }`}
                                >
                                  Preparar
                                </button>
                                <button
                                  type="button"
                                  disabled={order.barStatus === 'ready'}
                                  onClick={() => handleStationUpdate(order, 'bar', 'ready')}
                                  className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                                    order.barStatus === 'ready'
                                      ? 'text-white border-transparent'
                                      : 'bg-white text-[#161816] border-black/15'
                                  }`}
                                  style={
                                    order.barStatus === 'ready'
                                      ? { backgroundColor: settings.primaryColor }
                                      : undefined
                                  }
                                >
                                  Pronto Bar
                                </button>
                              </div>
                            </div>

                            <ul className="space-y-1.5 text-sm text-[#161816]">
                              {drinkItems.map((it, idx) => (
                                <li key={idx}>
                                  <span className="font-mono-num font-bold mr-2">{it.quantity}x</span>
                                  <span>{it.name}</span>
                                  {it.notes && (
                                    <span className="block text-xs text-[#5C5E5A] ml-6 italic">
                                      Obs.: {it.notes}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {order.notes && (
                          <p className="text-xs text-[#4B4D49] px-3 py-2 rounded bg-amber-50 border border-amber-200/80">
                            Observação geral: {order.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Customer Notification Message Controls */}
                    <div className="pt-4 border-t border-black/[0.08] space-y-3">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-[#161816]">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Mensagem para o cliente (exibida na Tela e Tracker)</span>
                      </label>

                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_CUSTOMER_MESSAGES.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleSendCustomerMessage(order, preset)}
                            className="px-2.5 py-1 rounded border border-black/10 bg-[#F7F6F2] hover:bg-black/5 text-[11px] font-medium text-[#161816]"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={200}
                          value={draftMsg}
                          onChange={(e) =>
                            setMessageDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                          }
                          placeholder="Digite uma mensagem para o cliente..."
                          className="flex-1 px-3 py-2 text-xs border border-black/15 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleSendCustomerMessage(order)}
                          className="btn-tactile px-3.5 py-2 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
                          style={{ backgroundColor: settings.primaryColor }}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Enviar na Tela</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2">
                        {whatsappHref ? (
                          <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16382C] hover:underline"
                          >
                            <span>Avisar no WhatsApp</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span />
                        )}

                        <button
                          type="button"
                          disabled={order.paidAt ? order.status !== 'ready' : restricted}
                          onClick={() =>
                            order.paidAt
                              ? handleOrderStatus(order, 'completed')
                              : confirm(
                                  'Você já recebeu ' + formatBRL(order.totalCents) + ' neste pedido?',
                                ) && handleOrderStatus(order, 'paid')
                          }
                          className="px-3.5 py-2 rounded-lg border border-black/15 text-xs font-semibold text-[#161816] hover:bg-black/5"
                        >
                          {order.paidAt
                            ? order.status === 'ready'
                              ? 'Concluir entrega'
                              : 'Aguardando preparo'
                            : restricted
                              ? 'Aguardando caixa'
                              : 'Registrar recebimento'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MENU ITEMS CRUD */}
      {activeTab === 'menu' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveMenuItem}
            className="lg:col-span-5 bg-white border border-black/10 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-xl font-semibold text-[#161816]">
              {editingItemId ? 'Editar Item do Cardápio' : 'Adicionar Novo Item'}
            </h2>

            <div>
              <label className="block text-xs font-semibold mb-1">Nome do prato ou bebida</label>
              <input
                type="text"
                required
                maxLength={100}
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Ex.: Feijoada do Cantim"
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Preço (R$)</label>
                <input
                  type="text"
                  required
                  value={itemPriceBRL}
                  onChange={(e) => setItemPriceBRL(e.target.value)}
                  placeholder="59.90"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-black/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Porção / Volume</label>
                <input
                  type="text"
                  maxLength={60}
                  value={itemPortion}
                  onChange={(e) => setItemPortion(e.target.value)}
                  placeholder="Serve 2 pessoas"
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Categoria</label>
                <select
                  value={itemCategoryId}
                  onChange={(e) => {
                    setItemCategoryId(e.target.value);
                    const cat = categories.find((c) => c.id === e.target.value);
                    if (cat) setItemKind(cat.kind);
                  }}
                  className="w-full px-3 py-2.5 text-sm border border-black/15 rounded-lg bg-white"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Quem prepara</label>
                <select
                  value={itemKind}
                  onChange={(e) => setItemKind(e.target.value as ItemKind)}
                  className="w-full px-3 py-2.5 text-sm border border-black/15 rounded-lg bg-white"
                >
                  <option value="food">Cozinha (Comida)</option>
                  <option value="drink">Bar (Bebida)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Descrição</label>
              <textarea
                rows={3}
                maxLength={400}
                value={itemDesc}
                onChange={(e) => setItemDesc(e.target.value)}
                placeholder="Ingredientes e modo de preparo..."
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>

            <details className="ocard">
              <summary>Tamanhos e complementos</summary>
              <label>
                Grupo de tamanhos
                <input
                  placeholder="Ex. Pizza de queijo"
                  value={family}
                  maxLength={60}
                  onChange={(e) => setFamily(e.target.value)}
                />
              </label>
              <p>
                Use o mesmo grupo em cada tamanho. Dê nomes distintos, como Pizza pequena e Pizza grande, e
                informe a porção e o preço de cada uma.
              </p>
              <p>Selecione os complementos. Deixe sem seleção para oferecer todos os outros produtos.</p>
              {items
                .filter((i) => i.id !== editingItemId)
                .map((i) => (
                  <label key={i.id} className="py-2">
                    <input
                      type="checkbox"
                      checked={addons.includes(i.id)}
                      onChange={(e) =>
                        setAddons(e.target.checked ? [...addons, i.id] : addons.filter((x) => x !== i.id))
                      }
                    />{' '}
                    {i.name}
                  </label>
                ))}
            </details>
            <ProductTools
              name={itemName}
              desc={itemDesc}
              portion={itemPortion}
              image={itemImageUrl}
              setDesc={setItemDesc}
              setImage={setItemImageUrl}
            />
            <div>
              <label className="block text-xs font-semibold mb-1">
                Ou use o link de uma foto ou a galeria abaixo
              </label>
              <input
                type="text"
                maxLength={600}
                value={itemImageUrl.startsWith('data:') ? '' : itemImageUrl}
                onChange={(e) => setItemImageUrl(e.target.value)}
                placeholder="Cole o endereço da foto"
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg mb-2"
              />
              <div className="flex flex-wrap gap-1.5">
                {STUDIO_IMAGE_GALLERY.slice(1).map((img) => (
                  <button
                    key={img.url}
                    type="button"
                    onClick={() => setItemImageUrl(img.url)}
                    className="px-2.5 py-1 rounded border border-black/10 text-[11px] bg-[#F7F6F2] hover:bg-black/5"
                  >
                    {img.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={itemAvailable}
                  onChange={(e) => setItemAvailable(e.target.checked)}
                />
                <span>Disponível no cardápio</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={itemFeatured}
                  onChange={(e) => setItemFeatured(e.target.checked)}
                />
                <span>Sugestão da casa</span>
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                className="btn-tactile flex-1 py-3 px-4 rounded-lg text-sm font-semibold text-white"
                style={{ backgroundColor: settings.primaryColor }}
              >
                {editingItemId ? 'Salvar Alterações' : 'Adicionar ao Cardápio'}
              </button>
              {editingItemId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingItemId(null);
                    setFamily('');
                    setAddons([]);
                    setItemName('');
                    setItemDesc('');
                    setItemImageUrl('');
                  }}
                  className="px-4 py-3 rounded-lg border border-black/15 text-sm font-semibold"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <div className="bg-white border border-black/10 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#161816]">Itens no Cardápio ({items.length})</p>
                <p className="text-xs text-[#5C5E5A]">
                  {items.filter((i) => i.kind === 'food').length} comidas ·{' '}
                  {items.filter((i) => i.kind === 'drink').length} bebidas
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => handleSeed(true)}
                  className="px-3 py-2 rounded-lg border border-black/15 text-xs font-semibold text-[#161816] hover:bg-black/5 disabled:opacity-50"
                >
                  {seeding ? 'Preenchendo...' : 'Preencher Itens Faltantes'}
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => handleSeed(false)}
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: settings.primaryColor }}
                >
                  {seeding ? 'Restaurando...' : 'Restaurar 14 Itens Padrão'}
                </button>
              </div>
            </div>

            <input
              className="border rounded-lg p-3 w-full"
              type="search"
              aria-label="Buscar produto"
              placeholder="Buscar produto"
              value={productQuery}
              onChange={(e) => queryProduct(e.target.value)}
            />
            {items
              .filter((item) => item.name.toLowerCase().includes(productQuery.trim().toLowerCase()))
              .map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-black/10 rounded-xl p-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-16 h-12 rounded-lg bg-[#ECEAE2] overflow-hidden shrink-0">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-[#5C5E5A]">
                          {item.kind === 'drink' ? 'Bar' : 'Prato'}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#161816] truncate">{item.name}</p>
                      <p className="text-xs text-[#5C5E5A] font-mono-num">
                        {formatBRL(item.priceCents)} · {item.kind === 'drink' ? 'Bar' : 'Cozinha'} ·{' '}
                        {item.available ? 'Disponível' : 'Esgotado'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        saveMenuItem({ ...item, available: !item.available })
                          .then(() => showToast('Disponibilidade atualizada.'))
                          .catch((e) => showToast(String(e)))
                      }
                      className="px-3 py-1.5 rounded-lg border border-black/15 text-xs font-semibold hover:bg-black/5"
                    >
                      {item.available ? 'Pausar' : 'Ativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        startEditItem(item);
                        setEditingItemId(null);
                        setItemName(item.name + ' (cópia)');
                      }}
                    >
                      Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditItem(item)}
                      className="px-3 py-1.5 rounded-lg border border-black/15 text-xs font-semibold hover:bg-black/5"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        confirm('Remover ' + item.name + ' do cardápio?') &&
                        removeMenuItem(item.id)
                          .then(() => showToast('Item removido.'))
                          .catch((e) => showToast(String(e)))
                      }
                      className="p-2 rounded-lg text-red-700 hover:bg-red-50"
                      aria-label={`Remover ${item.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* TAB 3: CATEGORIES */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleAddCategory}
            className="lg:col-span-5 bg-white border border-black/10 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-xl font-semibold">Nova Categoria</h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Nome da categoria</label>
              <input
                type="text"
                required
                maxLength={60}
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Ex.: Sobremesas Mineiras"
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tipo</label>
                <select
                  value={catKind}
                  onChange={(e) => setCatKind(e.target.value as ItemKind)}
                  className="w-full px-3 py-2.5 text-sm border border-black/15 rounded-lg bg-white"
                >
                  <option value="food">Comidas (Cozinha)</option>
                  <option value="drink">Bebidas (Bar)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Ordem</label>
                <input
                  type="number"
                  value={catOrder}
                  onChange={(e) => setCatOrder(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-black/15 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="btn-tactile w-full py-3 rounded-lg text-sm font-semibold text-white"
              style={{ backgroundColor: settings.primaryColor }}
            >
              Criar Categoria
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="bg-white border border-black/10 rounded-xl p-4 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#161816]">{cat.name}</p>
                  <p className="text-xs text-[#5C5E5A]">
                    {cat.kind === 'drink' ? 'Bebidas (Bar)' : 'Comidas (Cozinha)'} · Ordem {cat.order}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      saveCategory({ ...cat, active: !cat.active }).then(() =>
                        showToast('Categoria atualizada.'),
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-black/15 text-xs font-semibold"
                  >
                    {cat.active ? 'Ocultar' : 'Ativar'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      confirm('Excluir a categoria ' + cat.name + '?') &&
                      removeCategory(cat.id)
                        .then(() => showToast('Categoria excluída.'))
                        .catch((e) => showToast(String(e)))
                    }
                    className="p-2 rounded-lg text-red-700 hover:bg-red-50"
                    aria-label={`Excluir ${cat.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: WHITE-LABEL BRANDING & COLORS */}
      {activeTab === 'branding' && (
        <label className="tools">
          Logo da loja
          <input
            type="text"
            value={draftSettings.logo?.startsWith('data:') ? '' : draftSettings.logo || ''}
            onChange={(e) => setDraftSettings({ ...draftSettings, logo: e.target.value })}
          />
        </label>
      )}
      {activeTab === 'branding' && (
        <form onSubmit={handleSaveSettings} className="space-y-8">
          {/* 1-Click White-Label Presets */}
          <div className="bg-white border border-black/10 rounded-xl p-6">
            <h2 className="font-display text-xl font-semibold text-[#161816] mb-1">Estilos de loja</h2>
            <p className="text-xs text-[#5C5E5A] mb-4">
              Clique em um perfil para aplicar instantaneamente nome, endereço e paleta de cores para
              demonstração a novos restaurantes.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {WHITE_LABEL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setDraftSettings((prev) => ({
                      ...prev,
                      name: preset.name,
                      tagline: preset.tagline,
                      neighborhood: preset.neighborhood,
                      address: preset.address,
                      primaryColor: preset.primaryColor,
                      accentColor: preset.accentColor,
                      bgColor: preset.bgColor,
                      heroImageUrl: preset.heroImageUrl,
                    }))
                  }
                  className="text-left p-4 rounded-xl border border-black/12 hover:border-black/30 transition-colors bg-[#F7F6F2]"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className="w-4 h-4 rounded-full border border-black/15"
                      style={{ backgroundColor: preset.primaryColor }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-black/15"
                      style={{ backgroundColor: preset.accentColor }}
                    />
                  </div>
                  <p className="text-sm font-semibold text-[#161816]">{preset.name}</p>
                  <p className="text-xs text-[#5C5E5A] mt-0.5">{preset.label}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Branding Fields */}
          <div className="bg-white border border-black/10 rounded-xl p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold mb-1">Nome do Restaurante</label>
              <input
                type="text"
                maxLength={80}
                value={draftSettings.name}
                onChange={(e) => setDraftSettings({ ...draftSettings, name: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Bairro / Cidade</label>
              <input
                type="text"
                maxLength={80}
                value={draftSettings.neighborhood}
                onChange={(e) => setDraftSettings({ ...draftSettings, neighborhood: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Slogan / Descrição Principal</label>
              <input
                type="text"
                maxLength={160}
                value={draftSettings.tagline}
                onChange={(e) => setDraftSettings({ ...draftSettings, tagline: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Endereço Completo</label>
              <input
                type="text"
                maxLength={200}
                value={draftSettings.address}
                onChange={(e) => setDraftSettings({ ...draftSettings, address: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Telefone</label>
                <input
                  type="text"
                  maxLength={40}
                  value={draftSettings.phone}
                  onChange={(e) => setDraftSettings({ ...draftSettings, phone: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Instagram</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draftSettings.instagram}
                  onChange={(e) => setDraftSettings({ ...draftSettings, instagram: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Foto de Capa (Hero URL)</label>
              <input
                type="text"
                maxLength={600}
                value={draftSettings.heroImageUrl}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroImageUrl: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>

            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Cor Primária (Botões/TV)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draftSettings.primaryColor}
                    onChange={(e) => setDraftSettings({ ...draftSettings, primaryColor: e.target.value })}
                    className="w-11 h-10 rounded cursor-pointer border border-black/15"
                  />
                  <span className="font-mono-num text-xs">{draftSettings.primaryColor}</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Cor de Destaque</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draftSettings.accentColor}
                    onChange={(e) => setDraftSettings({ ...draftSettings, accentColor: e.target.value })}
                    className="w-11 h-10 rounded cursor-pointer border border-black/15"
                  />
                  <span className="font-mono-num text-xs">{draftSettings.accentColor}</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Cor de Fundo</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draftSettings.bgColor}
                    onChange={(e) => setDraftSettings({ ...draftSettings, bgColor: e.target.value })}
                    className="w-11 h-10 rounded cursor-pointer border border-black/15"
                  />
                  <span className="font-mono-num text-xs">{draftSettings.bgColor}</span>
                </div>
              </div>
            </div>

            <div className="md:col-span-2 pt-3 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={savingSettings}
                className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold text-white"
                style={{ backgroundColor: draftSettings.primaryColor }}
              >
                <Save className="w-4 h-4" />
                <span>{savingSettings ? 'Salvando...' : 'Salvar Identidade Visual'}</span>
              </button>

              <button
                type="button"
                disabled={savingSettings}
                onClick={async () => {
                  const restored: RestaurantSettings = {
                    ...draftSettings,
                    name: DEFAULT_RESTAURANT_SETTINGS.name,
                    tagline: DEFAULT_RESTAURANT_SETTINGS.tagline,
                    neighborhood: DEFAULT_RESTAURANT_SETTINGS.neighborhood,
                    address: DEFAULT_RESTAURANT_SETTINGS.address,
                    phone: DEFAULT_RESTAURANT_SETTINGS.phone,
                    instagram: DEFAULT_RESTAURANT_SETTINGS.instagram,
                    heroImageUrl: DEFAULT_RESTAURANT_SETTINGS.heroImageUrl,
                    primaryColor: DEFAULT_RESTAURANT_SETTINGS.primaryColor,
                    accentColor: DEFAULT_RESTAURANT_SETTINGS.accentColor,
                    bgColor: DEFAULT_RESTAURANT_SETTINGS.bgColor,
                  };
                  setDraftSettings(restored);
                  setSavingSettings(true);
                  try {
                    await saveRestaurantSettings(restored);
                    showToast('Identidade restaurada para Cantim Savassi.');
                  } finally {
                    setSavingSettings(false);
                  }
                }}
                className="px-5 py-3 rounded-lg border border-black/15 text-sm font-semibold text-[#161816] hover:bg-black/5"
              >
                Restaurar Cantim Savassi
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 5: OPTIONAL MODULES (HOURS, KIDS SPACE, LIVE MUSIC, AMENITIES) */}
      {activeTab === 'options' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          {/* Horário de Funcionamento */}
          <div className="bg-white border border-black/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5" style={{ color: settings.primaryColor }} />
                <h2 className="font-display text-xl font-semibold">Horário de Funcionamento</h2>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftSettings.showHours}
                  onChange={(e) => setDraftSettings({ ...draftSettings, showHours: e.target.checked })}
                />
                <span>Exibir no site</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  ['seg', 'Segunda'],
                  ['ter', 'Terça'],
                  ['qua', 'Quarta'],
                  ['qui', 'Quinta'],
                  ['sex', 'Sexta'],
                  ['sab', 'Sábado'],
                  ['dom', 'Domingo'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="block text-xs font-semibold mb-1">{label}</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={draftSettings.hoursSchedule[key]}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        hoursSchedule: {
                          ...draftSettings.hoursSchedule,
                          [key]: e.target.value,
                        },
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono-num border border-black/15 rounded-lg"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                Resumo / Observação de Almoço e Noite
              </label>
              <input
                type="text"
                maxLength={160}
                value={draftSettings.hoursSummary}
                onChange={(e) => setDraftSettings({ ...draftSettings, hoursSummary: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
              />
            </div>
          </div>

          {/* Espaço Kids */}
          <div className="bg-white border border-black/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Smile className="w-5 h-5" style={{ color: settings.accentColor }} />
                <h2 className="font-display text-xl font-semibold">Espaço Kids (Opcional)</h2>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftSettings.showKidsSpace}
                  onChange={(e) => setDraftSettings({ ...draftSettings, showKidsSpace: e.target.checked })}
                />
                <span>Exibir no site</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Título</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draftSettings.kidsSpaceTitle}
                  onChange={(e) => setDraftSettings({ ...draftSettings, kidsSpaceTitle: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Horário das Monitoras</label>
                <input
                  type="text"
                  maxLength={100}
                  value={draftSettings.kidsSpaceHours}
                  onChange={(e) => setDraftSettings({ ...draftSettings, kidsSpaceHours: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Taxa / Informação</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draftSettings.kidsSpaceFee}
                  onChange={(e) => setDraftSettings({ ...draftSettings, kidsSpaceFee: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold mb-1">Descrição</label>
                <input
                  type="text"
                  maxLength={300}
                  value={draftSettings.kidsSpaceDescription}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, kidsSpaceDescription: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Cantor / Música ao Vivo */}
          <div className="bg-white border border-black/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Music className="w-5 h-5" style={{ color: settings.primaryColor }} />
                <h2 className="font-display text-xl font-semibold">Cantor / Música ao Vivo (Opcional)</h2>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftSettings.showLiveMusic}
                  onChange={(e) => setDraftSettings({ ...draftSettings, showLiveMusic: e.target.checked })}
                />
                <span>Exibir no site</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Título do Palco / Evento</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draftSettings.liveMusicTitle}
                  onChange={(e) => setDraftSettings({ ...draftSettings, liveMusicTitle: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Cantor / Estilo Musical</label>
                <input
                  type="text"
                  maxLength={120}
                  value={draftSettings.liveMusicArtist}
                  onChange={(e) => setDraftSettings({ ...draftSettings, liveMusicArtist: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Dias e Horários</label>
                <input
                  type="text"
                  maxLength={120}
                  value={draftSettings.liveMusicSchedule}
                  onChange={(e) => setDraftSettings({ ...draftSettings, liveMusicSchedule: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Couvert (opcional)</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draftSettings.liveMusicCover}
                  onChange={(e) => setDraftSettings({ ...draftSettings, liveMusicCover: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-black/15 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Comodidades */}
          <div className="bg-white border border-black/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">Diferenciais da Casa (Opcional)</h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftSettings.showAmenities}
                  onChange={(e) => setDraftSettings({ ...draftSettings, showAmenities: e.target.checked })}
                />
                <span>Exibir no site</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {draftSettings.amenities.map((am, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-black/15 text-xs"
                >
                  <span>{am}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftSettings({
                        ...draftSettings,
                        amenities: draftSettings.amenities.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-red-700 font-bold"
                    aria-label="Remover diferencial"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2 max-w-md">
              <input
                type="text"
                maxLength={80}
                value={newAmenity}
                onChange={(e) => setNewAmenity(e.target.value)}
                placeholder="Ex.: Pet Friendly, Manobrista..."
                className="flex-1 px-3 py-2 text-sm border border-black/15 rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newAmenity.trim()) return;
                  setDraftSettings({
                    ...draftSettings,
                    amenities: [...draftSettings.amenities, newAmenity.trim()].slice(0, 8),
                  });
                  setNewAmenity('');
                }}
                className="px-4 py-2 rounded-lg border border-black/15 text-xs font-semibold"
              >
                Adicionar
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold text-white"
            style={{ backgroundColor: settings.primaryColor }}
          >
            <Save className="w-4 h-4" />
            <span>{savingSettings ? 'Salvando...' : 'Salvar Horários e Módulos Opcionais'}</span>
          </button>
        </form>
      )}

      {/* TAB 6: INFINITEPAY & ORDER HISTORY */}
      {activeTab === 'payments' && (
        <div className="tools">
          <label>
            <input
              type="checkbox"
              checked={!!draftSettings.payOnDelivery}
              onChange={(e) => setDraftSettings({ ...draftSettings, payOnDelivery: e.target.checked })}
            />{' '}
            Aceitar pagamento na entrega
          </label>
          <small>
            {settings.online
              ? 'Checkout configurado para a InfiniteTag salva'
              : 'Pagamento online desativado. Confira a InfiniteTag e salve as alterações.'}
          </small>
        </div>
      )}
      {activeTab === 'payments' && (
        <div className="space-y-8">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-black/10 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-xl font-semibold text-[#161816]">
              Configuração InfinitePay & Modalidades
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">InfiniteTag do restaurante</label>
                <input
                  type="text"
                  maxLength={80}
                  disabled={role === 'manager'}
                  value={draftSettings.infinitePayHandle || ''}
                  onChange={(e) =>
                    setDraftSettings({
                      ...draftSettings,
                      infinitePayHandle: e.target.value.trim().replace(/^\$/, ''),
                    })
                  }
                  placeholder="Ex.: cantimsavassi"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-black/15 rounded-lg"
                />
                <p className="mt-2 text-xs text-[#5C5E5A]">
                  Os pagamentos vão direto para a conta dessa tag. Confira a conta na InfinitePay e habilite o
                  Checkout Integrado. Deixe em branco para desativar pagamentos online.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Taxa de Entrega Delivery (R$)</label>
                <input
                  inputMode="decimal"
                  value={fee ?? (draftSettings.deliveryFeeCents / 100).toFixed(2).replace('.', ',')}
                  onChange={(e) => setFee(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-black/15 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={draftSettings.enableTableService}
                  onChange={(e) =>
                    setDraftSettings({
                      ...draftSettings,
                      enableTableService: e.target.checked,
                    })
                  }
                />
                <span>Permitir pedido na Mesa</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={draftSettings.enableDelivery}
                  onChange={(e) =>
                    setDraftSettings({
                      ...draftSettings,
                      enableDelivery: e.target.checked,
                    })
                  }
                />
                <span>Permitir Delivery</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold text-white"
              style={{ backgroundColor: settings.primaryColor }}
            >
              <Save className="w-4 h-4" />
              <span>{savingSettings ? 'Salvando...' : 'Salvar Pagamentos'}</span>
            </button>
          </form>

          {/* Order Ledger */}
          <div className="bg-white border border-black/10 rounded-xl p-6">
            <h3 className="font-display text-xl font-semibold mb-4">
              Histórico de Pedidos & Pagamentos ({orders.length})
            </h3>
            {orders.length === 0 ? (
              <p className="text-sm text-[#5C5E5A]">Nenhum pedido registrado ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-black/10 text-xs text-[#5C5E5A]">
                      <th className="py-3 pr-4">Pedido</th>
                      <th className="py-3 pr-4">Cliente</th>
                      <th className="py-3 pr-4">Modo</th>
                      <th className="py-3 pr-4">Total</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {orders.map((order) => (
                      <tr key={order.id}>
                        <td className="py-3 pr-4 font-mono-num font-semibold">{order.orderNumber}</td>
                        <td className="py-3 pr-4">
                          <div className="font-medium">{order.customerName}</div>
                          <div className="text-xs text-[#5C5E5A] font-mono-num">{order.customerPhone}</div>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {order.serviceType === 'table'
                            ? `Mesa ${order.tableNumber || '-'}`
                            : order.serviceType === 'delivery'
                              ? 'Delivery'
                              : 'Balcão'}
                        </td>
                        <td className="py-3 pr-4 font-mono-num font-semibold">
                          {formatBRL(order.totalCents)}
                        </td>
                        <td className="py-3 pr-4 text-xs font-medium">
                          {
                            {
                              pending: 'Novo',
                              paid: 'Pago',
                              preparing: 'Em preparo',
                              ready: 'Pronto',
                              completed: 'Finalizado',
                              cancelled: 'Cancelado',
                            }[order.status]
                          }
                        </td>
                        <td className="py-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={
                                order.paymentProvider !== 'counter' ||
                                !!order.paidAt ||
                                order.status === 'cancelled'
                              }
                              onClick={() => {
                                if (confirm('Confirmar recebimento no estabelecimento?'))
                                  handleOrderStatus(order, 'paid');
                              }}
                              className="px-2.5 py-1 rounded border border-black/15 text-xs font-semibold hover:bg-black/5"
                            >
                              Confirmar Pago
                            </button>
                            <button
                              type="button"
                              disabled={
                                !!order.paidAt ||
                                order.status === 'cancelled' ||
                                order.paymentProvider === 'infinitepay'
                              }
                              onClick={() => handleOrderStatus(order, 'cancelled')}
                              className="px-2.5 py-1 rounded border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              Cancelar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
