import test from 'node:test';
import assert from 'node:assert/strict';
import { database, createStore, owner, subscription } from './storage.ts';
import { operate } from './operations.ts';
import { quote, initial } from './src/pricing.ts';
import { trusted } from './payment.ts';
import { randomUUID } from 'node:crypto';
process.env.APP_URL = 'https://test.example';
process.env.INFINITEPAY_API_KEY = 'fixture';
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
    if (String(url).endsWith('/links')) {
      calls++;
      assert.equal(b.items[0].price, item.priceCents);
      assert.equal(b.options.require_delivery_address, false);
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
test('falha de rede não cria link duplicado e a loja não usa a chave de outra', async () => {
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
