import { accepting } from './src/service.ts';
import { calculate, clean, ensure, confirmPayment, link, trusted } from './payment.ts';
import { owner, createStore, subscription, type Store, type database } from './storage.ts';
import { day, initial } from './src/pricing.ts';
import { randomUUID, createHash } from 'node:crypto';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const integer = (v: number, max = 1e8) => Number.isInteger(v) && v >= 0 && v <= max;
const emailOk = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const isPlatformAdmin = (email: string) =>
  !!email && email === (process.env.PLATFORM_ADMIN || owner).toLowerCase();
export function role(s: Store, email: string) {
  return !email
    ? ''
    : isPlatformAdmin(email)
      ? 'super'
      : email === s.owner
        ? 'owner'
        : s.staff.find((x) => x.email === email)?.role || '';
}
export function release(s: Store, o: any) {
  if (o.status === 'cancelled') return;
  for (const l of o.items) if (l.reserved && s.stock[l.itemId]) s.stock[l.itemId].qty += l.quantity;
  for (const [id, n] of Object.entries(o.usedIngredients || {}))
    if (s.ingredients?.[id]) s.ingredients[id].qty += Number(n);
  o.status = 'cancelled';
}
function expire(s: Store) {
  let changed = false;
  for (const o of s.orders)
    if (!o.counter && !o.paidAt && o.status === 'pending' && o.expires <= Date.now()) {
      release(s, o);
      changed = true;
    }
  return changed;
}
export function catalog(s: Store, device: string) {
  const sales: Record<string, number> = Object.create(null);
  const paid = s.orders.filter((o) => o.paidAt && o.status !== 'cancelled');
  for (const o of paid) for (const i of o.items) sales[i.itemId] = (sales[i.itemId] || 0) + i.quantity;
  const best = Object.keys(sales)
    .sort((a, b) => sales[b] - sales[a])
    .slice(0, 3);
  return {
    settings: s.settings,
    categories: s.categories.sort((a, b) => a.order - b.order),
    items: s.items
      .sort((a, b) => a.order - b.order)
      .map((i) => ({
        ...i,
        available:
          i.available &&
          s.stock[i.id]?.qty !== 0 &&
          Object.entries(s.recipes?.[i.id] || {}).every(([k, n]) => (s.ingredients?.[k]?.qty || 0) >= n),
        sold: best.includes(i.id) ? sales[i.id] : 0,
      })),
    offers: { ...s.offers, coupon: '' },
    visits: paid.filter((o) => o.device === device).length,
  };
}
export function operate(
  repo: ReturnType<typeof database>,
  send = fetch,
  checkpoint: () => Promise<void> = async () => {},
) {
  return async (id: string, a: string, b: any, email: string) => {
    if (id === 'super-admin') {
      ensure(isPlatformAdmin(email), 'Somente Super Admin');
      if (a === 'stores')
        return repo.ids().map((slug) => {
          const t = repo.read(slug);
          return {
            slug,
            name: t.settings.name,
            owner: t.owner,
            enabled: t.enabled,
            logo: t.settings.logo,
            cycles: t.cycles,
            planName: t.planName,
            monthlyCents: t.monthlyCents,
            planLink: t.planLink,
            trialUntil: t.trialUntil,
            pauseOverdue: t.pauseOverdue,
            features: t.features,
            bytes: Buffer.byteLength(JSON.stringify(t)),
            ...subscription(t),
          };
        });
      const slug = clean(b.slug, 50);
      ensure(
        /^[a-z0-9][a-z0-9-]{1,48}$/.test(slug) &&
          !['api', 'src', 'assets', 'node-modules', 'super-admin'].includes(slug),
        'Endereço inválido',
      );
      if (a === 'create') {
        ensure(
          !repo.ids().includes(slug) && emailOk(clean(b.email)) && clean(b.name),
          'Confira endereço, nome e e-mail',
        );
        const t = createStore(clean(b.name), clean(b.email).toLowerCase());
        t.settings = {
          ...t.settings,
          phone: '',
          address: '',
          instagram: '',
          neighborhood: '',
          tagline: '',
          showKidsSpace: false,
          showLiveMusic: false,
          showAmenities: false,
          amenities: [],
          hoursSummary: '',
          hoursLunchNote: '',
          enableDelivery: false,
          deliveryFeeCents: 0,
          serviceMode: 'closed',
          setupDone: false,
        };
        t.items = [];
        t.categories = [];
        repo.save(slug, t);
      } else {
        const target = repo.read(slug);
        if (a === 'enable') {
          ensure(slug !== 'principal');
          ensure(typeof b.enabled === 'boolean');
          target.enabled = b.enabled;
        } else if (a === 'plan') {
          ensure(integer(b.monthlyCents) && typeof b.name === 'string');
          const trial = clean(b.trialUntil, 10);
          ensure(
            !trial ||
              (/^\d{4}-\d{2}-\d{2}$/.test(trial) && new Date(trial).toISOString().slice(0, 10) === trial),
          );
          if (Array.isArray(b.features))
            target.features = ['offers', 'staff'].filter((k) => b.features.includes(k));
          target.pauseOverdue = slug !== 'principal' && b.pauseOverdue === true;
          target.trialUntil = trial;
          target.planName = clean(b.name, 60);
          target.monthlyCents = b.monthlyCents;
          target.planLink = b.url ? trusted(b.url) : '';
        } else if (a === 'cycle') {
          ensure(
            /^\d{4}-\d{2}-\d{2}$/.test(b.until) &&
              new Date(b.until).toISOString().slice(0, 10) === b.until &&
              b.until > (subscription(target).until || '') &&
              clean(b.ref) &&
              integer(b.amount) &&
              b.amount,
          );
          return repo.atomic(() => {
            repo.db.prepare('INSERT INTO cycles VALUES (?)').run(clean(b.ref));
            target.cycles.push({
              until: b.until,
              ref: clean(b.ref),
              amount: b.amount,
              at: Date.now(),
              by: email,
            });
            repo.save(slug, target);
            return { ok: true };
          });
        } else throw Error('Ação desconhecida');
        repo.save(slug, target);
      }
      return { ok: true };
    }
    const s = repo.read(id),
      r = role(s, email),
      superuser = r === 'super',
      manage = superuser || r === 'owner' || r === 'manager';
    const overdue = s.pauseOverdue && subscription(s).status === 'Em atraso';
    const device = hash(clean(b.device, 100));
    const handle = clean(s.settings.infinitePayHandle).replace(/^\$/, '');
    const base = process.env.APP_URL?.replace(/\/$/, '') || '';
    const validTag = (v: string) => /^[\w.-]{1,80}$/.test(v) && /[a-z0-9]/i.test(v);
    const online = validTag(handle) && /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(base);
    if (expire(s)) repo.save(id, s);
    const save = () => {
      repo.save(id, s);
      return { ok: true };
    };
    if (a === 'track') {
      const o = s.orders.find((x) => x.id === b.orderNsu && x.device === device);
      ensure(o && clean(b.device, 100).length >= 32, 'Pedido indisponível neste aparelho');
      return {
        number: o.orderNumber,
        table: o.tableNumber,
        status: o.status,
        paid: !!o.paidAt,
        counter: !!o.counter,
        review: !!o.review,
        total: o.totalCents,
        message: o.customerMessage,
        url: o.status === 'pending' && !o.counter && !o.paidAt && !o.review ? o.checkoutUrl : undefined,
      };
    }
    if (a === 'access') return { role: r };
    if (a === 'verify' || a === 'webhook') {
      const oid = b.order_nsu || b.orderNsu;
      const tx = clean(b.transaction_nsu || b.transactionNsu, 150),
        slug = clean(b.invoice_slug || b.slug, 150);
      const o = s.orders.find((x) => x.id === oid);
      ensure(o && !o.counter && (a === 'webhook' || o.device === device));
      if (o.tx === tx && tx) return { paid: !!o.paidAt, success: true };
      await confirmPayment(o, tx, slug, send);
      return repo.atomic(() => {
        const fresh = repo.read(id),
          order = fresh.orders.find((x) => x.id === oid);
        if (order.tx === tx) return { paid: !!order.paidAt, success: true };
        if (order.tx) {
          // A public link can receive a second payment. Never fulfill the order again.
          order.extraTransactions ??= [];
          if (!order.extraTransactions.includes(tx)) {
            order.extraTransactions.push(tx);
            order.review = true;
            repo.save(id, fresh);
          }
          return { paid: false, review: true, success: true };
        }
        repo.db.prepare('INSERT INTO payments VALUES (?,?)').run(tx, oid);
        expire(fresh);
        order.tx = tx;
        if (order.status === 'cancelled') order.review = true;
        else {
          order.customerMessage = 'Pagamento confirmado';
          order.status = 'paid';
          order.paidAt = Date.now();
        }
        repo.save(id, fresh);
        return { paid: !!order.paidAt, success: true };
      });
    }
    ensure(s.enabled || r || a === 'catalog', 'Loja suspensa');
    if (a === 'coupon')
      return { valid: !!s.offers.coupon && s.offers.coupon === clean(b.code).toUpperCase() };
    if (a === 'catalog') {
      const result = catalog(s, device);
      if (!s.enabled && !r) {
        result.items = [];
        result.categories = [];
        result.settings = {
          ...s.settings,
          tagline: 'Atendimento suspenso',
          enableTableService: false,
          enableDelivery: false,
          online: false,
          accepting: false,
        };
        return result;
      }
      result.settings = {
        ...s.settings,
        online,
        accepting: s.enabled && !overdue && accepting(s.settings),
      };
      return result;
    }
    if (a === 'board')
      return s.orders
        .filter((o) => o.status !== 'cancelled' && (o.counter || o.paidAt))
        .filter((o) => o.status !== 'completed')
        .slice(0, 80)
        .map((o) => ({
          id: o.id,
          orderNsu: o.id,
          orderNumber: o.orderNumber,
          displayLabel: o.tableNumber ? 'Mesa ' + o.tableNumber : o.orderNumber,
          serviceType: o.serviceType,
          tableNumber: o.tableNumber,
          hasFood: o.kitchenStatus !== 'not_applicable',
          hasDrink: o.barStatus !== 'not_applicable',
          kitchenStatus: o.kitchenStatus,
          barStatus: o.barStatus,
          overallStatus: o.status,
          customerMessage: o.device === device ? o.customerMessage : '',
          items: [],
        }));
    if (a === 'pending') {
      const open = s.orders.find((o) => o.device === device && o.status === 'pending' && o.checkoutUrl);
      return open ? { url: open.checkoutUrl, number: open.orderNumber } : {};
    }
    if (a === 'call') {
      ensure(
        s.enabled &&
          s.settings.enableTableService &&
          /^[1-9]\d{0,3}$/.test(b.table) &&
          ['Garçom', 'Conta'].includes(b.kind),
      );
      if (!s.calls.some((c) => c.table === b.table && c.kind === b.kind))
        s.calls.unshift({ table: b.table, kind: b.kind, id: randomUUID(), at: Date.now() });
      return save();
    }
    if (a === 'checkout') {
      ensure(
        s.enabled && typeof b.attempt === 'string' && b.attempt.length === 36 && clean(b.device).length >= 32,
      );
      const result = (o: any) => ({
        orderNsu: o.id,
        orderNumber: o.orderNumber,
        mode: o.counter ? 'counter' : 'live',
        checkoutUrl: o.checkoutUrl,
      });
      ensure(b.counter === undefined || typeof b.counter === 'boolean');
      const previous = s.orders.find((o) => o.attempt === b.attempt && o.device === device);
      if (previous) {
        ensure(!previous.paidAt, 'Pedido já pago. Não pague novamente.');
        ensure(previous.status !== 'cancelled', 'Pedido expirado. Inicie outra tentativa.');
        ensure(
          previous.counter || previous.checkoutUrl,
          'Cobrança em análise. Consulte a equipe antes de repetir.',
        );
        return result(previous);
      }
      ensure(!overdue && accepting(s.settings), 'Loja fechada para novos pedidos');
      const counter = b.counter === true;
      if (!counter) ensure(online, 'Pagamento online indisponível. Consulte a equipe.');
      const record = calculate(b, s, catalog(s, device).visits);
      ensure(
        !s.orders.some(
          (o) =>
            o.device === device &&
            !o.paidAt &&
            o.status !== 'cancelled' &&
            o.discount &&
            s.offers.loyalty &&
            record.discount,
        ),
        'Conclua o pagamento do pedido anterior.',
      );
      const station = (kind: string) =>
        record.items.some((i: any) => i.kind === kind) ? 'pending' : 'not_applicable';
      const oid = randomUUID();
      const o = {
        ...record,
        id: oid,
        attempt: b.attempt,
        device,
        orderNsu: oid,
        orderNumber: '#' + String(s.orders.length + 1).padStart(4, '0'),
        createdAt: Date.now(),
        handle,
        counter,
        status: 'pending',
        paymentProvider: counter ? 'counter' : 'infinitepay',
        kitchenStatus: station('food'),
        barStatus: station('drink'),
        expires: Date.now() + 1800000,
        customerMessage: counter ? 'Pedido recebido' : 'Aguardando pagamento',
      };
      for (const line of o.items)
        if (s.stock[line.itemId]) {
          s.stock[line.itemId].qty -= line.quantity;
          line.reserved = true;
        }
      const usage: Record<string, number> = {};
      for (const l of o.items)
        for (const [k, n] of Object.entries(s.recipes?.[l.itemId] || {}))
          usage[k] = (usage[k] || 0) + n * l.quantity;
      for (const [k, n] of Object.entries(usage)) {
        ensure(s.ingredients?.[k]?.qty >= n, 'Ingrediente insuficiente');
        s.ingredients[k].qty -= n;
      }
      Object.assign(o, { usedIngredients: usage });
      s.orders.unshift(o);
      save();
      if (counter) return result(o);
      await checkpoint();
      const url = await link(o, id, base, send);
      const fresh = repo.read(id),
        order = fresh.orders.find((x) => x.id === oid);
      order.checkoutUrl = url;
      repo.save(id, fresh);
      return result(order);
    }
    ensure(r, 'Acesso restrito');
    const stationRole = r === 'cook' || r === 'bar';
    const stationField = r === 'cook' ? 'kitchenStatus' : 'barStatus';
    if (a === 'orders')
      return s.orders
        .filter((o) => manage || o.paidAt || o.counter)
        .filter(
          (o) =>
            !(stationRole || r === 'waiter') ||
            (!['completed', 'cancelled'].includes(o.status) &&
              (!stationRole || o[stationField] !== 'not_applicable')),
        )
        .map((o) =>
          manage
            ? o
            : {
                ...o,
                items: stationRole
                  ? o.items.filter((i: any) => i.kind === (r === 'cook' ? 'food' : 'drink'))
                  : o.items,
                customerPhone: '',
                deliveryAddress: '',
                checkoutUrl: '',
                device: '',
                tx: '',
                extraTransactions: undefined,
              },
        );
    if (a === 'panel') {
      let plan = '';
      try {
        if (process.env.PLATFORM_PLAN_URL) plan = trusted(process.env.PLATFORM_PLAN_URL);
      } catch {}
      return {
        role: r,
        calls: stationRole ? [] : s.calls,
        ...(manage
          ? {
              stock: s.stock,
              ingredients: s.ingredients || {},
              recipes: s.recipes || {},
              features: s.features,
              expenses: s.expenses,
              offers: s.offers,
              staff: s.staff,
              billing: subscription(s),
              overdue,
              plan: s.planLink || plan,
              planName: s.planName,
              monthlyCents: s.monthlyCents,
              cycles: s.cycles,
            }
          : {}),
      };
    }
    if (a === 'resolve') {
      ensure(!stationRole, 'Somente atendimento');
      s.calls = s.calls.filter((c) => c.id !== b.id);
      return save();
    }
    if (a === 'workflow') {
      const o = s.orders.find((o) => o.id === b.id),
        u = b.updates;
      ensure(
        o && o.status !== 'cancelled' && o.status !== 'completed' && (o.counter || o.paidAt),
        'Pedido indisponível',
      );
      if (stationRole)
        ensure(
          Object.keys(u).length === 1 &&
            ['ready', 'preparing'].includes(u[stationField]) &&
            o[stationField] !== 'not_applicable',
          'Use apenas sua estação',
        );
      if (r === 'waiter') ensure(Object.keys(u).length === 1 && u.status === 'completed', 'Somente entrega');
      if (u.status === 'paid') {
        ensure(manage && o.counter && !o.paidAt, 'Pagamento online exige confirmação da InfinitePay');
        o.paidAt = Date.now();
        if (o.status === 'pending') o.status = 'paid';
      } else if (u.status === 'cancelled') {
        ensure(manage && !o.paidAt, 'Confira o pagamento antes de cancelar');
        release(s, o);
      } else if (u.status === 'completed') {
        ensure(o.paidAt, 'Registre o pagamento antes de concluir');
        ensure(
          [o.kitchenStatus, o.barStatus].every((v) => v === 'ready' || v === 'not_applicable'),
          'Aguarde o preparo de todos os itens',
        );
        o.status = 'completed';
        o.customerMessage = 'Entrega concluída';
      } else ensure(!u.status, 'Atualize cada estação separadamente');
      for (const field of ['barStatus', 'kitchenStatus'])
        if (['ready', 'preparing'].includes(u[field]) && o[field] !== 'not_applicable') {
          ensure(o[field] !== 'ready' || u[field] === 'ready', 'Esta estação já finalizou');
          o[field] = u[field];
          o.status = [o.kitchenStatus, o.barStatus].every((x) => x === 'ready' || x === 'not_applicable')
            ? 'ready'
            : 'preparing';
        }
      if (stationRole)
        o.customerMessage =
          o.status === 'ready'
            ? 'Tudo pronto para a entrega.'
            : o[stationField] === 'ready'
              ? 'Parte do pedido está pronta. A equipe está finalizando o restante.'
              : 'Seu pedido está em preparo.';
      if (typeof u.customerMessage === 'string') o.customerMessage = clean(u.customerMessage);
      return save();
    }
    ensure(manage, 'Somente gestão');
    if (['staff', 'offers'].includes(a) && s.features)
      ensure(s.features.includes(a) || superuser, 'Função fora do plano atual');
    if (a === 'ingredient') {
      const key = b.id || randomUUID();
      ensure(
        typeof key === 'string' &&
          /^[a-f0-9-]{36}$/.test(key) &&
          clean(b.name) &&
          integer(b.qty) &&
          ['g', 'ml', 'un'].includes(b.unit),
      );
      s.ingredients ??= {};
      s.ingredients[key] = { name: clean(b.name, 80), qty: b.qty, unit: b.unit };
    } else if (a === 'recipe') {
      ensure(
        s.items.some((i) => i.id === b.product) &&
          Object.hasOwn(s.ingredients || {}, b.ingredient) &&
          integer(b.qty),
      );
      s.recipes ??= {};
      s.recipes[b.product] ??= {};
      if (b.qty) s.recipes[b.product][b.ingredient] = b.qty;
      else delete s.recipes[b.product][b.ingredient];
    } else if (a === 'service') {
      if (b.mode === 'open') ensure(!overdue && s.enabled, 'Confira sua assinatura e a situação da loja');
      ensure(['open', 'closed', 'auto', 'pause', 'resume'].includes(b.mode));
      if (b.finishSetup === true) {
        ensure(
          b.mode === 'open' && s.items.some((i) => i.available),
          'Cadastre um produto disponível antes de abrir',
        );
        s.settings.setupDone = true;
      }
      if (b.mode === 'pause') s.settings.pauseUntil = Date.now() + 1800000;
      else {
        s.settings.pauseUntil = 0;
        if (b.mode !== 'resume') s.settings.serviceMode = b.mode;
      }
      if (b.minutes !== undefined) {
        ensure(integer(b.minutes, 360) && b.minutes > 0);
        s.settings.prepMinutes = b.minutes;
      }
    } else if (a === 'reorder') {
      ensure(
        Array.isArray(b.ids) &&
          b.ids.length === s.categories.length &&
          new Set(b.ids).size === s.categories.length,
      );
      for (const cat of s.categories) {
        const n = b.ids.indexOf(cat.id);
        ensure(n >= 0);
        cat.order = n + 1;
      }
    } else if (a === 'import') {
      ensure(Array.isArray(b.rows) && b.rows.length && b.rows.length <= 150, 'Envie até 150 produtos');
      for (const row of b.rows) {
        const name = clean(row.name, 90),
          group = clean(row.group, 60);
        ensure(
          name && group && integer(row.price) && row.price > 0 && ['food', 'drink'].includes(row.kind),
          'Confira nome, categoria e preço',
        );
        let cat = s.categories.find((c) => c.name.toLowerCase() === group.toLowerCase());
        if (!cat) {
          cat = {
            id: randomUUID(),
            name: group,
            order: s.categories.length + 1,
            kind: row.kind,
            active: true,
          };
          s.categories.push(cat);
        }
        ensure(
          !s.items.some((i) => i.categoryId === cat.id && i.name.toLowerCase() === name.toLowerCase()),
          'Produto repetido na categoria',
        );
        s.items.push({
          id: randomUUID(),
          name,
          kind: cat.kind,
          categoryId: cat.id,
          priceCents: row.price,
          description: clean(row.description, 500),
          available: true,
          featured: false,
          imageUrl: '',
          portionInfo: '',
          order: s.items.length + 1,
        });
      }
    } else if (a === 'expense') {
      ensure(integer(b.amount) && b.amount && clean(b.label));
      s.expenses.push({ day: day(), amount: b.amount, label: clean(b.label) });
    } else if (a === 'stock') {
      ensure(s.items.some((i) => i.id === b.id) && integer(b.qty) && integer(b.cost));
      s.stock[b.id] = { qty: b.qty, cost: b.cost };
    } else if (a === 'offers') {
      const offers = { ...initial };
      for (const field of ['combo', 'happy', 'start', 'end', 'discount', 'loyalty'] as const) {
        ensure(integer(b[field], ['start', 'end'].includes(field) ? 23 : 90));
        offers[field] = b[field];
      }
      offers.coupon = clean(b.coupon, 30).toUpperCase();
      s.offers = offers;
    } else if (a === 'staff') {
      ensure(superuser || r === 'owner');
      const email = clean(b.email).toLowerCase();
      ensure(emailOk(email));
      s.staff = s.staff.filter((x) => x.email !== email);
      if (['manager', 'kitchen', 'cook', 'bar', 'waiter'].includes(b.role))
        s.staff.push({ email, role: b.role });
    } else if (a === 'settings') {
      ensure(clean(b.value.name) && integer(b.value.deliveryFeeCents));
      if (r === 'manager') b.value.infinitePayHandle = s.settings.infinitePayHandle;
      else if ('infinitePayHandle' in b.value) {
        const raw = b.value.infinitePayHandle;
        ensure(typeof raw === 'string', 'InfiniteTag inválida');
        const tag = raw.trim().replace(/^\$/, '');
        ensure(!raw.trim() || validTag(tag), 'Confira a InfiniteTag do restaurante');
        b.value.infinitePayHandle = tag;
      }
      for (const field of [
        'accepting',
        'setupDone',
        'serviceMode',
        'pauseUntil',
        'prepMinutes',
        'online',
        'unavailable',
      ])
        delete b.value[field];
      s.settings = { ...s.settings, ...b.value };
    } else if (a === 'items' || a === 'categories') {
      const key = clean(b.id, 100);
      ensure(/^[\w-]+$/.test(key) && !(key in Object.prototype));
      const list: any[] = s[a];
      const index = list.findIndex((i) => i.id === key);
      if (b.value) {
        if (a === 'items' && b.value.addonIds !== undefined)
          ensure(
            Array.isArray(b.value.addonIds) && b.value.addonIds.every((k: unknown) => typeof k === 'string'),
          );
        ensure(clean(b.value.name) && ['food', 'drink'].includes(b.value.kind));
        if (a === 'items')
          ensure(
            integer(b.value.priceCents) &&
              b.value.priceCents > 0 &&
              s.categories.some((c) => c.id === b.value.categoryId),
          );
        list[index < 0 ? list.length : index] = { ...b.value, id: key };
      } else if (index >= 0) {
        ensure(a !== 'categories' || !s.items.some((i) => i.categoryId === key), 'Categoria em uso');
        list.splice(index, 1);
      }
    } else if (a === 'seed') {
      const seed = createStore('', s.owner);
      let count = 0;
      for (const k of ['categories', 'items'] as const)
        for (const i of seed[k])
          if (!s[k].some((v) => v.id === i.id)) {
            (s[k] as any[]).push(i);
            count++;
          }
      save();
      return { count };
    } else throw Error('Ação desconhecida');
    return save();
  };
}
