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
    return Response.json({ success: true, paid: data.slug === 'confirmed', amount: 3250 });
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
    await page.route('**/*', async (r) => {
      const u = new URL(r.request().url());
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
    p = await mobile(owner, 375);
    await p.goto(base + 'super-admin');
    await tap(/Novo restaurante/);
    await fill('input[name=name]', 'Bistrô Manga');
    assert.equal(await p.locator('input[name=slug]').inputValue(), slug);
    await fill('input[name=email]', email);
    await tap('Criar restaurante');
    await p.getByText('Restaurante criado.').waitFor();
    assert.equal(db.read(slug).settings.serviceMode, 'closed');
    console.log('Cadastro OK');
    const admin = (p = await mobile(email, 375));
    await p.goto(base + slug + '#admin');
    await p.getByText('Sua loja', { exact: true }).waitFor();
    await shot('step1');
    await p.getByLabel('Telefone com DDD').fill('11988887777');
    await next(2);
    await p.getByLabel('Endereço', { exact: true }).fill('Rua das Flores, 25');
    await next(3);
    await p.reload();
    await p.getByText('Primeiro produto', { exact: true }).waitFor();
    await shot('newstep');
    await nextBad();
    async function nextBad() {
      await tap('Salvar e continuar');
      await p.getByText(/Preencha o nome e o preço/).waitFor();
    }
    await fill('[placeholder*="Risoto"]', 'Risoto de abóbora');
    await fill('[placeholder="32,50"]', '32,50');
    await next(4);
    assert.equal(db.read(slug).items[0].priceCents, 3250);
    await next(5);
    await p.getByLabel('Entrega', { exact: true }).check();
    await tap('Salvar e continuar');
    await p.getByRole('alert').waitFor();
    await p.getByLabel('Pagamento na entrega').check();
    await p.getByLabel(/Taxa de entrega em/).fill('6,50');
    await next(6);
    await tap('Publicar e abrir loja');
    await p.getByText('Divulgue sua loja').waitFor();
    await tap('Mais');
    await tap('Mesas');
    await p.locator('.ocard input').fill('7');
    const url = await p.locator('.ocard a').first().getAttribute('href');
    assert.ok(url.endsWith('bistro-manga?mesa=7'));
    await tap(/Pedidos/, '.odock');
    console.log('onboarding OK');
    const client = (p = await mobile('', 360));
    await p.goto(url);
    await p.getByText('Risoto de abóbora', { exact: true }).first().waitFor();
    await shot('client');
    await tap('Adicionar');
    if (await p.getByRole('button', { name: /Adicionar ·/ }).count()) await tap(/Adicionar ·/);
    await tap('Abrir sacola de pedidos');
    await fill('[placeholder*="Mariana"]', 'Maria');
    await fill('[placeholder*="99999"]', '11988889999');
    assert.equal(await p.locator('[placeholder="Ex.: 7"]').inputValue(), '7');
    await shot('bag');
    await tap('Enviar pedido');
    await p.getByText('Senha #0001').waitFor();
    await shot('confirmation');
    const o = db.read(slug).orders[0];
    assert.equal(o.totalCents, 3250);
    assert.equal(o.tableNumber, '7');
    const t = Date.now();
    p = admin;
    step = 'pedido recebido';
    await p.getByText('Maria', { exact: true }).first().waitFor({ timeout: 14000 });
    console.log('recebido em ms', Date.now() - t);
    await shot('received');
    await tap('Preparar');
    await p.locator('.otimer').filter({ hasText: 'Em preparo' }).waitFor();
    await tap('Pronto Cozinha');
    await p.locator('.otimer').filter({ hasText: 'Pronto' }).waitFor();
    await tap('Registrar recebimento');
    await tap('Concluir entrega');
    await tap(/Finalizados/);
    await p
      .locator('.ocard')
      .getByText(/Maria.*32/)
      .waitFor();
    await tap('Início');
    await p.getByText(/32,50/).first().waitFor();
    await p.getByText(/Faltam custos/).waitFor();
    await shot('sales');
    assert.equal(db.read(slug).orders[0].status, 'completed');
    assert.equal(db.read(slug).orders.length, 1);
    console.log('concluído', errors);
    assert.equal(db.read(slug).settings.setupDone, true);
    p = await mobile('', 320);
    await p.goto(base + slug);
    await tap('Adicionar');
    if (await p.getByRole('button', { name: /Adicionar ·/ }).count()) await tap(/Adicionar ·/);
    await tap('Abrir sacola de pedidos');
    await tap('Entrega');
    await fill('[placeholder*="Mariana"]', 'Joana');
    await fill('[placeholder*="99999"]', '11966667777');
    await fill('[placeholder*="Rua, número"]', 'Rua da Prata, 33');
    await tap('Enviar pedido');
    await p.getByText('Senha #0002').waitFor();
    const delivery = db.read(slug).orders[0];
    assert.equal(delivery.totalCents, 3900);
    assert.equal(delivery.serviceType, 'delivery');
    p = admin;
    await tap('Mais');
    await tap('Entregas');
    await p.getByText(/Joana/).waitFor();
    console.log('entrega imediata', await p.getByText(/Joana/).count());
    await tap(/Pedidos/, '.odock');
    await tap('Atualizar pedidos');
    await p.getByText('Joana', { exact: true }).waitFor();
    await tap('Mais');
    await tap('Entregas');
    await p.getByText(/Rua da Prata/).waitFor();
    await shot('delivery');
    console.log('delivery ok', db.read(slug).orders.length);

    await tap('Configurar entregas');
    await fill('[placeholder*="cantimsavassi"]', 'bistroteste');
    await tap('Salvar Pagamentos');
    await p.getByText(/Checkout configurado para/).waitFor();
    p = await mobile('', 390);
    await p.goto(base + slug);
    await tap('Adicionar');
    if (await p.getByRole('button', { name: /Adicionar ·/ }).count()) await tap(/Adicionar ·/);
    await tap('Abrir sacola de pedidos');
    await fill('[placeholder*="Mariana"]', 'Carla');
    await fill('[placeholder*="99999"]', '11944445555');
    await tap('Finalizar com InfinitePay');
    await p.getByText('Pagar agora na InfinitePay').waitFor();
    assert.equal(checkout.items[0].price, 3250);
    assert.equal(checkout.webhook_url, 'https://local.example/api/store/bistro-manga/webhook');
    const notify = (invoice_slug) =>
      run(
        slug,
        'webhook',
        { invoice_slug, transaction_nsu: 'txn', order_nsu: checkout.order_nsu, paid: true },
        '',
      );
    await assert.rejects(notify('declined'), /Pagamento não confirmado/);
    assert.equal(db.read(slug).orders[0].status, 'pending');
    assert.equal(
      (await run(slug, 'board', {}, '')).some((x) => x.id === checkout.order_nsu),
      false,
    );
    await p.goto(
      base +
        slug +
        '?checkout=return&order_nsu=' +
        checkout.order_nsu +
        '&transaction_nsu=txn&slug=confirmed',
    );
    await p.getByText('Pagamento confirmado na InfinitePay.').waitFor();
    await notify('confirmed');
    assert.equal(checks, 2);
    assert.equal(db.read(slug).orders.length, 3);
    p = admin;
    await tap(/Pedidos/, '.odock');
    await p.getByText('Carla', { exact: true }).waitFor();
    await tap('Início');
    await p.getByText(/65,00/).first().waitFor();
    console.log('Checkout simulado, recusa, confirmação, repetição e faturamento OK');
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
