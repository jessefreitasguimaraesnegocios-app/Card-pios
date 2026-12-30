const team = process.argv.includes('--team');
const total = team ? 4050 : 3250;
const fs = require('fs');
const { chromium } = require('playwright-core'),
  { createRequire } = require('node:module'),
  { pathToFileURL } = require('node:url'),
  assert = require('node:assert/strict');
const req = createRequire(process.cwd() + '/package.json');
(async () => {
  const vite = await import(pathToFileURL(req.resolve('vite')).href);
  const { database, owner } = req('./storage.ts'),
    { operate } = req('./operations.ts');
  const db = database(':memory:');
  process.env.APP_URL = 'https://local.example';
  process.env.PLATFORM_ADMIN = owner;
  let checkout,
    checks = 0;
  const run = operate(db, async (url, opts) => {
    const data = JSON.parse(opts.body);
    assert.equal(data.handle, 'bistroteste');
    if (url.endsWith('/links')) {
      checkout = data;
      return Response.json({ url: 'https://checkout.infinitepay.io/pay/fixture' });
    }
    assert.ok(url.endsWith('/payment_check'));
    assert.equal(data.order_nsu, checkout.order_nsu);
    checks++;
    return Response.json({ success: true, paid: data.slug === 'confirmed', amount: total });
  });
  const server = await vite.createServer({
    server: { host: '127.0.0.1', port: 5198, open: false, hmr: false },
    plugins: [
      {
        name: 'local-user',
        enforce: 'pre',
        transform(src, id) {
          if (id.endsWith('/src/lib/firebase.ts'))
            return src.replace(
              'return onAuthStateChanged(auth, callback);',
              "callback(window.qa ? {uid:'test',email:window.qa}:null);return ()=>{};",
            );
        },
      },
    ],
  });
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  let p,
    step = 'init',
    errors = [];
  const base = server.resolvedUrls.local[0];
  const shot = async (name) => {
    if (process.env.MOBILE_SHOTS)
      await p.screenshot({ path: process.env.MOBILE_SHOTS + '/' + name + '.png' });
  };
  async function mobile(email, width) {
    const page = await browser.newPage({ viewport: { width, height: 812 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(3800);
    await page.addInitScript((e) => (window.qa = e), email);
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.log('ERROR', e.message.slice(0, 100));
    });
    page.on('dialog', (d) => d.accept());
    await page.context().route('**/*', async (r) => {
      const u = new URL(r.request().url());
      if (u.href === 'https://checkout.infinitepay.io/pay/fixture') {
        const back = new URL(checkout.redirect_url);
        back.searchParams.set('order_nsu', checkout.order_nsu);
        back.searchParams.set('transaction_nsu', 'txn-qr');
        back.searchParams.set('slug', 'confirmed');
        return r.fulfill({
          contentType: 'text/html',
          body:
            '<meta name="viewport" content="width=device-width"><p>Pagamento simulado</p><a href="' +
            base +
            back.pathname.slice(1) +
            back.search +
            '">Continuar</a>',
        });
      }
      if (u.hostname !== '127.0.0.1') return r.abort();
      if (!u.pathname.startsWith('/api/')) return r.continue();
      const [, , , shop, a] = u.pathname.split('/');
      try {
        const result = await run(shop, a, r.request().postDataJSON(), email);
        if (!['catalog', 'orders', 'board', 'access', 'panel', 'pending'].includes(a))
          console.log(shop, a, 'OK');
        return r.fulfill({ json: result });
      } catch (e) {
        console.log(a, e.message);
        return r.fulfill({ status: 400, json: { error: e.message } });
      }
    });
    return page;
  }
  const tap = async (t, scope = '') => {
    step = String(t);
    await p
      .locator(scope || 'body')
      .getByRole('button', { name: t, exact: typeof t === 'string' })
      .first()
      .tap();
  };
  const fill = async (s, v) => {
    step = s;
    await p.locator(s).first().fill(v);
  };
  const next = async (n) => {
    await tap('Salvar e continuar');
    await p.getByText('Passo ' + n + ' de 6', { exact: false }).waitFor();
  };
  try {
    const email = 'dona@example.org',
      slug = 'bistro-manga';

    await run('super-admin', 'create', { name: 'Bistrô Manga', slug, email }, owner);
    const s = db.read(slug);
    s.settings.infinitePayHandle = 'bistroteste';
    s.settings.enableTableService = true;
    db.save(slug, s);
    await run(
      slug,
      'import',
      {
        rows: [
          { name: 'Risoto de abóbora', group: 'Pratos', price: 3250, kind: 'food' },
          ...(team ? [{ name: 'Suco de manga', group: 'Bebidas', price: 800, kind: 'drink' }] : []),
        ],
      },
      email,
    );
    await run(slug, 'service', { mode: 'open', finishSetup: true }, email);
    const admin = (p = await mobile(email, 375));
    await p.goto(base + slug + '#admin');
    await tap('Mais');
    await tap('Mesas');
    await p.locator('.ocard input').fill('12');
    await p.locator('.ocard a[href*="mesa=12"]').waitFor();
    const download = p.waitForEvent('download');
    await tap('Baixar arte PNG');
    const png = req('pngjs').PNG.sync.read(fs.readFileSync(await (await download).path()));
    const url = req('jsqr')(new Uint8ClampedArray(png.data), png.width, png.height).data;
    assert.equal(url, base + slug + '?mesa=12');
    console.log('QR OK', url);
    await tap(/Pedidos/, '.odock');
    const staff = {};
    if (team)
      for (const [role, width] of [
        ['cook', 320],
        ['bar', 360],
        ['waiter', 390],
      ]) {
        const actor = role + '@example.org';
        await run(slug, 'staff', { email: actor, role }, email);
        staff[role] = p = await mobile(actor, width);
        await p.goto(base + slug + '#admin');
        await p
          .getByText(/Fila livre/)
          .first()
          .waitFor({ timeout: 10000 });
      }
    const customer = (p = await mobile('', Number(process.env.WIDTH || 360)));
    await p.goto(url);
    await p.getByText('Mesa 12', { exact: true }).first().waitFor();
    await shot('arrival');
    await p.getByText('Cardápio · Mesa 12').waitFor();
    await fill('input[placeholder*="Buscar prato"]', 'Risoto');
    await p.getByText('Risoto de abóbora', { exact: true }).first().tap();
    await p.locator('[role=dialog] input[list]').first().fill('Sem cebola');
    await tap(/Adicionar ·/);
    if (team) {
      await fill('input[placeholder*="Buscar prato"]', 'Suco');
      await p.getByText('Suco de manga', { exact: true }).first().tap();
      await p.locator('[role=dialog] input[list]').first().fill('Sem gelo');
      await tap(/Adicionar ·/);
    }
    await shot('added');
    await tap('Abrir sacola de pedidos');
    await fill('[placeholder*="Mariana"]', 'Carla');
    await fill('[placeholder*="99999"]', '11944445555');
    assert.equal(await p.locator('[placeholder="Ex.: 7"]').inputValue(), '12');
    await shot('cart');
    await tap('Finalizar com InfinitePay');
    await p.getByText('Pagar agora na InfinitePay').waitFor();
    await shot('pay');
    const order = () => db.read(slug).orders[0];
    assert.equal(order().tableNumber, '12');
    assert.equal(order().items[0].notes, 'Sem cebola');
    assert.equal(order().totalCents, total);
    assert.equal((await run(slug, 'board', {}, '')).length, 0);
    assert.equal(checkout.handle, 'bistroteste');
    console.log('redirect', checkout.redirect_url);
    await p.getByRole('link', { name: /Pagar agora/ }).tap();
    assert.equal(p.context().pages().length, 1);
    await p.getByText('Continuar', { exact: true }).tap();
    await p.getByText('Pagamento confirmado na InfinitePay.').waitFor({ timeout: 7000 });
    await shot('paid');
    console.log('retorno', p.url(), order().status);
    assert.equal(order().status, 'paid');
    assert.equal(new URL(p.url()).search, '?mesa=12');
    await assert.rejects(run(slug, 'track', { device: 'x'.repeat(36), orderNsu: checkout.order_nsu }, ''));
    await run(
      slug,
      'webhook',
      { invoice_slug: 'confirmed', transaction_nsu: order().tx, order_nsu: checkout.order_nsu },
      '',
    );
    assert.equal(checks, 1);
    const status = async (text) => {
      p = customer;
      await p.locator('#meu-pedido').getByText(text, { exact: true }).waitFor({ timeout: 16000 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      console.log(text);
    };
    await status('Pedido recebido');
    if (team) {
      const { cook, bar, waiter } = staff;
      const check = async (page, t) => {
        p = page;
        step = t;
        await page.locator('article').getByText(t, { exact: true }).first().waitFor({ timeout: 15000 });
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        console.log(t);
      };
      await check(cook, 'Sem cebola');
      assert.equal(await cook.getByText('Sem gelo').count(), 0);
      await shot('cozinha');
      await check(bar, 'Sem gelo');
      assert.equal(await bar.getByText('Sem cebola').count(), 0);
      await shot('bar');
      await check(waiter, 'Aguardando preparo');
      const denied = (role, updates) =>
        assert.rejects(run(slug, 'workflow', { id: order().id, updates }, role + '@example.org'));
      await denied('cook', { barStatus: 'ready' });
      await denied('waiter', { kitchenStatus: 'ready' });
      p = cook;
      await tap('Iniciar preparo');
      await check(cook, 'Cozinha · Em preparo');
      p = bar;
      await tap('Iniciar preparo');
      await check(bar, 'Bar · Em preparo');
      await tap('Marcar como pronto');
      await check(waiter, 'Bar · Pronto');
      await denied('waiter', { status: 'completed' });
      assert.equal(await waiter.getByText('Confirmar entrega').count(), 0);
      await status('Em preparo');
      await customer.getByText('Chamar garçom', { exact: true }).tap();
      p = waiter;
      await p.getByText(/Garçom · Atender/).waitFor({ timeout: 12000 });
      await tap(/Garçom · Atender/);
      await p.getByText(/Chamado atendido/).waitFor();
      p = cook;
      await tap('Marcar como pronto');
      await check(waiter, 'Pode entregar');
      await shot('garcom');
      await denied('bar', { status: 'completed' });
      await status('Pedido pronto');
      await waiter.reload();
      await check(waiter, 'Pode entregar');
      await tap('Confirmar entrega');
      await status('Entregue');
      for (const page of [cook, bar, waiter]) await page.getByText(/Fila livre/).waitFor({ timeout: 13000 });
      assert.equal(db.read(slug).calls.length, 0);
      await denied('waiter', { status: 'completed' });
    } else {
      p = admin;
      await p.getByText('Carla', { exact: true }).first().waitFor({ timeout: 20000 });
      await tap('Preparar');
      await status('Em preparo');
      p = admin;
      await tap('Pronto Cozinha');
      await status('Pedido pronto');
      await p.reload();
      await status('Pedido pronto');
      await shot('ready');
      p = admin;
      await tap('Concluir entrega');
      await status('Entregue');
    }
    await tap('Fechar acompanhamento');
    assert.equal(db.read(slug).orders.length, 1);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log('FAIL', step, e.message.slice(0, 380));
    if (p) {
      console.log((await p.locator('body').innerText()).slice(0, 650));
      await shot('failure');
    }
    process.exitCode = 1;
  } finally {
    await browser.close();
    await server.close();
    db.db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
