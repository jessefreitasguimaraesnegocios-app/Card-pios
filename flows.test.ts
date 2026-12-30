import test from 'node:test';
import assert from 'node:assert/strict';
import { database, createStore, owner, subscription } from './storage.ts';
import { operate } from './operations.ts';
import { quote, initial } from './src/pricing.ts';
import { trusted } from './payment.ts';
import { randomUUID } from 'node:crypto';
process.env.APP_URL = 'https://test.example';
process.env.PLATFORM_ADMIN = owner;
function fixture() {
  const repo = database(':memory:');
  const s = createStore('Bar', owner);
  s.settings.infinitePayHandle = 'bar';
  const item = s.items.find((i) => i.available)!;
  s.stock[item.id] = { qty: 2, cost: 100 };
  repo.save('principal', s);
  let calls = 0;
  const run = operate(repo, async (url, opts) => {
    const b = JSON.parse(String(opts?.body));
    assert.equal(b.handle, 'bar');
    assert.equal(new Headers(opts?.headers).has('X-Api-Key'), false);
    if (String(url).endsWith('/links')) {
      calls++;
      assert.equal(b.items[0].price, item.priceCents);
      assert.equal(b.options, undefined);
      assert.equal(b.customer.phone_number, '+5511999999999');
      return Response.json({ url: 'https://checkout.infinitepay.io/pay/mock' });
    }
    return Response.json({ success: true, paid: true, amount: b.slug === 'bad' ? 1 : item.priceCents });
  });
  const b = {
    customerName: 'Cliente',
    customerPhone: '11999999999',
    serviceType: 'table',
    tableNumber: '3',
    lines: [{ quantity: 1, itemId: item.id, priceCents: 1 }],
    totalCents: item.priceCents,
    device: randomUUID(),
    attempt: randomUUID(),
    handle: 'wrong',
  };
  return { repo, run, b, item, calls: () => calls, get: () => repo.read('principal') };
}
test('link único, valor, comprador, confirmação concorrente e estoque', async () => {
  const { run, b, calls, get, item } = fixture();
  await assert.rejects(run('principal', 'checkout', { ...b, totalCents: 1 }, ''));
  const order = await run('principal', 'checkout', b, '');
  assert.deepEqual(await run('principal', 'checkout', b, ''), order);
  assert.equal(calls(), 1);
  const body = { ...b, orderNsu: order.orderNsu, transactionNsu: 'tx', slug: 'ok' };
  await assert.rejects(run('principal', 'verify', { ...body, slug: 'bad' }, ''));
  await assert.rejects(run('principal', 'verify', { ...body, device: 'other' }, ''));
  await assert.rejects(
    run('principal', 'workflow', { id: order.orderNsu, updates: { status: 'paid' } }, owner),
  );
  await Promise.all(['webhook', 'verify'].map((a) => run('principal', a, body, '')));
  assert.equal(get().stock[item.id].qty, 1);
  assert.equal(get().orders[0].status, 'paid');
  await assert.rejects(run('principal', 'checkout', b, ''), /já pago/);
  const next = await run('principal', 'checkout', { ...b, attempt: randomUUID() }, '');
  await assert.rejects(run('principal', 'webhook', { ...body, orderNsu: next.orderNsu }, ''));
  await assert.rejects(run('principal', 'checkout', { ...b, attempt: randomUUID() }, ''));
});
test('expiração libera estoque e pagamento tardio vai para conciliação', async () => {
  const { run, b, repo, get, item } = fixture();
  const order = await run('principal', 'checkout', b, '');
  const s = get();
  s.orders[0].expires = 1;
  repo.save('principal', s);
  await run(
    'principal',
    'webhook',
    { order_nsu: order.orderNsu, transaction_nsu: 'late', invoice_slug: 'abc' },
    '',
  );
  assert.equal(get().orders[0].review, true);
  assert.equal(get().stock[item.id].qty, 2);
});
test('isolamento, QR, equipe, caixa e ciclos', async () => {
  const { run, b, get } = fixture();
  const email = 'team@example.com';
  await run('super-admin', 'create', { slug: 'beta', name: 'Beta', email }, owner);
  await assert.rejects(run('principal', 'panel', {}, email));
  await assert.rejects(run('beta', 'checkout', b, ''));
  await run('principal', 'call', { kind: 'Conta', table: '3' }, '');
  assert.equal((await run('beta', 'panel', {}, email)).calls.length, 0);
  await run('principal', 'staff', { email, role: 'kitchen' }, owner);
  await assert.rejects(run('principal', 'expense', { amount: 100, label: 'a' }, email));
  const o = await run('principal', 'checkout', { ...b, counter: true }, '');
  const data = { id: o.orderNsu, updates: { status: 'paid' } };
  await assert.rejects(run('principal', 'workflow', data, email));
  await run('principal', 'workflow', data, owner);
  await assert.rejects(
    run('principal', 'workflow', { ...data, updates: { status: 'completed' } }, email),
    /preparo/,
  );
  await run(
    'principal',
    'workflow',
    { ...data, updates: { kitchenStatus: 'ready', barStatus: 'ready' } },
    email,
  );
  await run('principal', 'workflow', { ...data, updates: { status: 'completed' } }, email);
  assert.equal(get().orders[0].status, 'completed');
  const cycle = { slug: 'beta', ref: '1', until: '2027-01-01', amount: 10000 };
  await assert.rejects(run('beta', 'cycle', cycle, email));
  await run('super-admin', 'cycle', cycle, owner);
  await assert.rejects(run('super-admin', 'cycle', { ...cycle, until: '2027-02-01' }, owner));
  await run('super-admin', 'cycle', { ...cycle, ref: '2', until: '2027-02-01' }, owner);
  assert.equal(subscription(get()).status, 'Aguardando pagamento');
  assert.equal(subscription({ ...get(), cycles: [cycle] }, '2027-01-02').status, 'Em atraso');
});
test('descontos não cumulativos e origem da cobrança', () => {
  const lines = [
    { priceCents: 1000, quantity: 1, kind: 'food' },
    { priceCents: 500, quantity: 2, kind: 'drink' },
  ];
  const deals = { ...initial, combo: 10, loyalty: 25, discount: 20, coupon: 'C', happy: 30 };
  assert.equal(quote(lines, deals, 'c', 5).total, 1500);
  assert.equal(quote(lines, deals, 'C', 0).total, 1600);
  assert.equal(quote(lines, deals, '', 0, new Date('2026-12-10T21:00:00Z')).total, 1700);
  assert.throws(() => trusted('https://checkout.infinitepay.io.fake.example/'));
});

test('entrega, estoque, despesa e privacidade do painel público', async () => {
  const { repo, run, get, b, item } = fixture();
  const s = get();
  s.settings.enableDelivery = true;
  s.settings.deliveryFeeCents = 450;
  s.settings.payOnDelivery = true;
  repo.save('principal', s);
  const delivery = {
    ...b,
    serviceType: 'delivery',
    deliveryAddress: 'Rua X',
    counter: true,
    totalCents: b.totalCents + 450,
  };
  await assert.rejects(run('principal', 'checkout', { ...delivery, deliveryAddress: '' }, ''));
  const o = await run('principal', 'checkout', delivery, '');
  assert.equal(get().orders[0].deliveryFeeCents, 450);
  const board = await run('principal', 'board', {}, '');
  assert.equal(board[0].customerPhone, undefined);
  assert.equal(board[0].deliveryAddress, undefined);
  await run('principal', 'workflow', { id: o.orderNsu, updates: { status: 'cancelled' } }, owner);
  assert.equal(get().stock[item.id].qty, 2);
  await run('principal', 'expense', { amount: 500, label: 'Gás' }, owner);
  assert.equal((await run('principal', 'panel', {}, owner)).expenses[0].amount, 500);
});
test('falha de rede não cria link duplicado e loja sem tag não usa a conta de outra', async () => {
  const { repo, b, get } = fixture();
  let count = 0;
  const run = operate(repo, async () => {
    count++;
    throw Error('timeout');
  });
  await assert.rejects(run('principal', 'checkout', b, ''));
  await assert.rejects(run('principal', 'checkout', b, ''));
  assert.equal(count, 1);
  const s = get();
  s.orders = [];
  s.settings.infinitePayHandle = '';
  repo.save('outro', s);
  await assert.rejects(run('outro', 'checkout', b, ''));
  assert.equal(count, 1);
});

test('gestão global exige Super Admin e fica fora das lojas', async () => {
  const { run } = fixture();
  const email = 'dono@example.com';
  const data = { slug: 'cafe', name: 'Café', email };
  await assert.rejects(run('super-admin', 'stores', {}, ''));
  await assert.rejects(run('super-admin', 'create', { ...data, slug: 'super-admin' }, owner));
  await assert.rejects(run('principal', 'create', data, owner));
  await run('super-admin', 'create', data, owner);
  for (const action of ['stores', 'create', 'enable', 'cycle'])
    await assert.rejects(run('super-admin', action, data, email), /Somente Super Admin/);
  assert.equal((await run('cafe', 'panel', {}, owner)).stores, undefined);
  await run('super-admin', 'enable', { slug: 'cafe', enabled: false }, owner);
  const list = await run('super-admin', 'stores', {}, owner);
  assert.equal(list.find((t: any) => t.slug === 'cafe').enabled, false);
  await assert.rejects(run('super-admin', 'enable', { slug: 'principal', enabled: false }, owner));
});

test('recebedor por loja, sem chave, com confirmação pela tag original', async () => {
  const { repo, b, item } = fixture();
  const email = 'loja@example.com';
  const s = repo.read('principal');
  s.owner = email;
  s.settings.infinitePayHandle = '';
  repo.save('bistro', s);
  const run = operate(repo, async (url, opts) => {
    const body = JSON.parse(String(opts?.body));
    assert.equal(new Headers(opts?.headers).has('X-Api-Key'), false);
    assert.equal(body.handle, 'bistro.01');
    if (String(url).endsWith('/links')) {
      assert.equal(body.options, undefined);
      assert.equal(body.webhook_url, 'https://test.example/api/store/bistro/webhook');
      assert.equal(body.redirect_url, 'https://test.example/bistro?checkout=return&mesa=3');
      return Response.json({ url: 'https://checkout.infinitepay.io/pay/mock' });
    }
    assert.equal(String(url), 'https://api.checkout.infinitepay.io/payment_check');
    return Response.json({
      success: true,
      paid: body.slug !== 'unpaid',
      amount: item.priceCents,
      paid_amount: item.priceCents + 10,
    });
  });
  const set = (tag: string, actor = email) =>
    run('bistro', 'settings', { value: { ...s.settings, infinitePayHandle: tag } }, actor);
  const online = async () => (await run('bistro', 'catalog', {}, '')).settings.online;
  assert.equal(await online(), false);
  await assert.rejects(set('bad tag'));
  await assert.rejects(set('intruso', 'x@example.com'));
  await set(' $bistro.01 ');
  await run('bistro', 'staff', { email: 'manager@example.com', role: 'manager' }, email);
  await set('intruso', 'manager@example.com');
  assert.equal(repo.read('bistro').settings.infinitePayHandle, 'bistro.01');
  assert.equal(await online(), true);
  const order = await run('bistro', 'checkout', { ...b, handle: 'bar' }, '');
  await set('outra');
  const notify = (slug: string, tx = 'venda') =>
    run(
      'bistro',
      'webhook',
      { order_nsu: order.orderNsu, transaction_nsu: tx, invoice_slug: slug, paid: true },
      '',
    );
  await assert.rejects(notify('unpaid'));
  assert.equal(repo.read('bistro').orders[0].status, 'pending');
  assert.equal((await notify('ok')).paid, true);
  await notify('ok', 'outra-venda');
  await notify('ok', 'outra-venda');
  const saved = repo.read('bistro').orders[0];
  assert.deepEqual(saved.extraTransactions, ['outra-venda']);
  assert.equal(saved.tx, 'venda');
  assert.equal(saved.review, true);
  assert.equal(repo.read('principal').orders.length, 0);
  await set('');
  assert.equal(await online(), false);
});
import { accepting } from './src/service.ts';
test('horários de Brasília, pausa, virada de dia e loja fechada', async () => {
  const { run, b, get } = fixture();
  const set = get().settings;
  set.serviceMode = 'auto';
  set.hoursSchedule.seg = '18:00 – 02:00';
  set.hoursSchedule.ter = 'Fechado';
  assert.equal(accepting(set, Date.parse('2026-12-22T04:55Z')), true);
  assert.equal(accepting(set, Date.parse('2026-12-22T05:00Z')), false);
  await assert.rejects(run('principal', 'service', { mode: 'closed' }, ''));
  await run('principal', 'service', { mode: 'closed', minutes: 44 }, owner);
  assert.equal((await run('principal', 'catalog', {}, '')).settings.accepting, false);
  await assert.rejects(run('principal', 'checkout', b, ''), /fechada/);
  await run('principal', 'service', { mode: 'open' }, owner);
  await run('principal', 'service', { mode: 'pause' }, owner);
  await assert.rejects(run('principal', 'checkout', b, ''), /fechada/);
  assert.equal(get().settings.prepMinutes, 44);
  await run('principal', 'service', { mode: 'open' }, owner);
  assert.equal((await run('principal', 'catalog', {}, '')).settings.accepting, true);
});
test('loja isolada, importação atômica, categorias, teste e permissões do plano', async () => {
  const { repo, run } = fixture(),
    email = 'dono@example.org';
  await run('super-admin', 'create', { slug: 'cantina', name: 'Cantina', email }, owner);
  assert.equal((await run('cantina', 'catalog', {}, '')).settings.accepting, false);
  const row = { name: 'Café', group: 'Bebidas', kind: 'drink', price: 600 };
  await assert.rejects(run('cantina', 'import', { rows: [row, row] }, email));
  assert.equal(repo.read('cantina').items.length, 0);
  await run(
    'cantina',
    'import',
    { rows: [row, { ...row, name: 'Pão', group: 'Lanche', kind: 'food' }] },
    email,
  );
  const ids = repo
    .read('cantina')
    .categories.map((x) => x.id)
    .reverse();
  await run('cantina', 'reorder', { ids }, email);
  assert.deepEqual(
    (await run('cantina', 'catalog', {}, '')).categories.map((x: any) => x.id),
    ids,
  );
  const plan = { slug: 'cantina', name: 'Base', monthlyCents: 5000, trialUntil: '2099-12-31', features: [] };
  await assert.rejects(run('super-admin', 'plan', plan, email));
  await run('super-admin', 'plan', plan, owner);
  assert.equal(subscription(repo.read('cantina')).status, 'Em teste');
  assert.equal(subscription(repo.read('cantina'), '2100-01-01').status, 'Em atraso');
  await assert.rejects(run('cantina', 'staff', { email: 'extra@example.org', role: 'manager' }, email));
  await assert.rejects(run('cantina', 'offers', {}, email));
});
test('receita reserva insumos, bloqueia falta e devolve ao cancelar', async () => {
  const { run, get, b, item } = fixture();
  await run('principal', 'ingredient', { name: 'Farinha', qty: 150, unit: 'g' }, owner);
  const id = Object.keys(get().ingredients)[0];
  await run('principal', 'recipe', { product: item.id, ingredient: id, qty: 100 }, owner);
  const order = await run('principal', 'checkout', { ...b, counter: true }, '');
  assert.equal(get().ingredients[id].qty, 50);
  await assert.rejects(
    run('principal', 'checkout', { ...b, attempt: randomUUID(), counter: true }, ''),
    /Ingrediente/,
  );
  assert.equal(get().ingredients[id].qty, 50);
  await run('principal', 'workflow', { id: order.orderNsu, updates: { status: 'cancelled' } }, owner);
  assert.equal(get().ingredients[id].qty, 150);
});

test('pausa opcional por atraso não afeta loja sem adesão e reabre após renovação', async () => {
  const { run, repo } = fixture();
  const email = 'loja@example.com';
  const slug = 'trial';
  await run('super-admin', 'create', { slug, name: 'Loja', email }, owner);
  await run(slug, 'service', { mode: 'open' }, email);
  const status = async () => (await run(slug, 'catalog', {}, '')).settings.accepting;
  const plan = { slug, name: 'Mensal', trialUntil: '2000-01-01', monthlyCents: 4900 };
  await run('super-admin', 'plan', plan, owner);
  assert.equal(await status(), true);
  await run('super-admin', 'plan', { ...plan, pauseOverdue: true }, owner);
  assert.equal(await status(), false);
  await assert.rejects(run(slug, 'service', { mode: 'open' }, email));
  await run('super-admin', 'cycle', { slug, ref: 'recibo-1', amount: 4900, until: '2099-01-01' }, owner);
  assert.equal(await status(), true);
  assert.equal(repo.read(slug).cycles.length, 1);
});
