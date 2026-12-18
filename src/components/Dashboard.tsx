import { useEffect, useState, useRef, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { api, watch, shop } from '../lib/store';
import { legacyOrders } from '../lib/firebase';
import { day } from '../pricing';
import type { OrderRecord, MenuItem, RestaurantSettings } from '../types/restaurant';
import { formatBRL as money } from '../utils/format';

function receipt(order: OrderRecord) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const ticket = doc.createElement('pre');
  ticket.style.cssText = 'white-space:pre-wrap;font:14px monospace';
  ticket.textContent = [
    order.orderNumber,
    order.customerName,
    order.tableNumber ? 'Mesa ' + order.tableNumber : order.deliveryAddress || 'Retirada',
    ...order.items.map((l) => l.quantity + ' × ' + l.name + ' ' + (l.notes || '')),
    order.notes,
    money(order.totalCents),
    order.paidAt ? 'Pago' : 'Receber no local',
  ].join('\n');
  doc.body.appendChild(ticket);
  frame.contentWindow?.print();
  setTimeout(() => frame.remove(), 60000);
}
function Tables() {
  const [number, set] = useState('1');
  const [qr, image] = useState('');
  const url = location.origin + '/' + shop + '?mesa=' + number;
  useEffect(() => {
    let valid = true;
    image('');
    if (/^[1-9]\d{0,3}$/.test(number)) QRCode.toDataURL(url, { width: 380 }).then((v) => valid && image(v));
    return () => {
      valid = false;
    };
  }, [url]);
  return (
    <details>
      <summary>QR Code por mesa</summary>
      <div className="row">
        <label>
          Mesa
          <input type="number" min="1" max="9999" value={number} onChange={(e) => set(e.target.value)} />
        </label>
        {qr && (
          <>
            <img alt={'Mesa ' + number} width="160" src={qr} />
            <a href={qr} download={shop + '-mesa-' + number + '.png'}>
              Baixar QR Code
            </a>
            <a href={url}>Testar mesa {number}</a>
          </>
        )}
      </div>
      {/localhost|127\.0\.0\.1/.test(location.hostname) && (
        <small>Link local. Gere novamente no endereço público antes de imprimir para clientes.</small>
      )}
    </details>
  );
}
export function Dashboard({
  orders,
  items,
  settings,
}: {
  orders: OrderRecord[];
  items: MenuItem[];
  settings: RestaurantSettings;
}) {
  const [p, set] = useState<any>(null);
  const [msg, notice] = useState('');
  const [period, select] = useState(day());
  const [old, history] = useState<OrderRecord[]>([]);
  const [print, auto] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => watch('panel', set), []);
  useEffect(() => {
    const active = orders.filter(
      (o) =>
        o.status !== 'cancelled' &&
        o.status !== 'completed' &&
        (o.paidAt || o.paymentProvider === 'counter'),
    );
    const fresh = active.filter((o) => seen.current && !seen.current.has(o.id));
    seen.current = new Set(active.map((o) => o.id));
    for (const o of fresh) {
      if (print) receipt(o);
      const ctx = audio.current;
      if (ctx) {
        const tone = ctx.createOscillator();
        tone.frequency.value = 740;
        tone.connect(ctx.destination);
        tone.start();
        tone.stop(ctx.currentTime + 0.25);
      }
    }
  }, [orders, print]);
  const [legacy, show] = useState(false);
  useEffect(() => {
    if (legacy) return legacyOrders(history, () => notice('Histórico indisponível para esta conta.'));
  }, [legacy]);
  async function run(action: string, data: object) {
    try {
      await api(action, data);
      set(await api('panel'));
      notice('Alterações salvas.');
    } catch (e) {
      notice(String(e));
    }
  }
  function submit(action: string, extra: object = {}) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const data: any = { ...extra };
      new FormData(e.currentTarget).forEach((value, key) => {
        data[key] = ['cost', 'amount'].includes(key)
          ? Math.round(Number(value) * 100)
          : ['qty', 'combo', 'start', 'end', 'happy', 'discount', 'loyalty'].includes(key)
            ? Number(value)
            : value;
      });
      if (action === 'cycle' && !confirm('O recebimento desta mensalidade foi conferido na InfinitePay?'))
        return;
      run(action, data);
    };
  }
  if (!p) return <p>Carregando gestão…</p>;
  const sales = orders.filter((o) => o.paidAt && day(new Date(o.paidAt)).startsWith(period));
  const ranking = new Map<string, number>();
  let revenue = 0,
    cost = 0;
  for (const o of sales) {
    revenue += o.totalCents;
    for (const i of o.items) {
      cost += ((i as any).cost || 0) * i.quantity;
      ranking.set(i.name, (ranking.get(i.name) || 0) + i.quantity);
    }
  }
  const expenses = (p.expenses || []).filter((x: any) => x.day.startsWith(period));
  const expense = expenses.reduce((n: number, x: any) => n + x.amount, 0);
  return (
    <section className="tools">
      <h2>Operação · {settings.name}</h2>
      {msg && (
        <button role="status" onClick={() => notice('')}>
          {msg} ×
        </button>
      )}
      <button
        onClick={() => {
          audio.current ??= new AudioContext();
          audio.current.resume();
          notice('Som de novos pedidos ativado.');
        }}
      >
        Ativar som
      </button>
      <label>
        <input type="checkbox" checked={print} onChange={(e) => auto(e.target.checked)} /> Abrir impressão a
        cada pedido
      </label>
      {p.calls.map((c: any) => (
        <button key={c.id} onClick={() => run('resolve', { id: c.id })}>
          Mesa {c.table} · {c.kind} · Marcar atendido
        </button>
      ))}
      <details>
        <summary>Comandas e impressão</summary>
        {orders.slice(0, 80).map((o) => (
          <div className="row" key={o.id}>
            {o.orderNumber} · {o.customerName} · {money(o.totalCents)}{' '}
            {o.review
              ? 'Pagamento tardio · conciliar'
              : o.paidAt
                ? 'Pago'
                : o.status === 'cancelled'
                  ? 'Cancelado'
                  : 'Em aberto'}
            <button onClick={() => receipt(o)}>Imprimir</button>
            {p.stock && o.paymentProvider === 'counter' && !o.paidAt && o.status !== 'cancelled' && (
              <button
                onClick={() => {
                  if (confirm('Confirmar valor recebido no estabelecimento?'))
                    run('workflow', { id: o.id, updates: { status: 'paid' } });
                }}
              >
                Registrar recebimento
              </button>
            )}
          </div>
        ))}
      </details>
      <Tables />
      {p.stock && (
        <>
          <details open>
            <summary>Resultado de vendas</summary>
            <div className="row">
              <button onClick={() => select(day())}>Hoje</button>
              <button onClick={() => select(day().slice(0, 7))}>Este mês</button>
              <input
                aria-label="Dia ou mês"
                type={period.length === 7 ? 'month' : 'date'}
                value={period}
                onChange={(e) => e.target.value && select(e.target.value)}
              />
            </div>
            <div className="metrics">
              {[
                ['Vendas · ' + sales.length, revenue],
                ['Custo dos itens', cost],
                ['Despesas', expense],
                ['Lucro estimado', revenue - cost - expense],
              ].map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{money(Number(v))}</strong>
                </div>
              ))}
            </div>
            <small>Somente pagamentos registrados. Itens sem custo informado entram com custo zero.</small>
            {[...ranking]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 8)
              .map(([name, n]) => (
                <div className="row" key={name}>
                  {name}
                  <meter min={0} max={Math.max(...ranking.values())} value={n} />
                  {n} vendidos
                </div>
              ))}
            {expenses.map((x: any, i: number) => (
              <p key={i}>
                {x.day} · {x.label} · {money(x.amount)}
              </p>
            ))}
            <form onSubmit={submit('expense')}>
              <input name="label" required placeholder="Despesa de hoje" />
              <label>
                R$
                <input required name="amount" type="number" step=".01" min=".01" />
              </label>
              <button>Lançar despesa</button>
            </form>
          </details>
          <details>
            <summary>Estoque e custo unitário</summary>
            <small>
              Sem registro, a venda é ilimitada. Informe o saldo disponível, descontadas as reservas.
            </small>
            {items.map((i) => (
              <form key={i.id + '-' + p.stock[i.id]?.qty} onSubmit={submit('stock', { id: i.id })}>
                {i.name}
                <label>
                  Unidades
                  <input name="qty" type="number" min="0" required defaultValue={p.stock[i.id]?.qty} />
                </label>
                <label>
                  Custo R$
                  <input
                    name="cost"
                    required
                    type="number"
                    min="0"
                    step=".01"
                    defaultValue={(p.stock[i.id]?.cost || 0) / 100}
                  />
                </label>
                <button>Atualizar</button>
              </form>
            ))}
          </details>
          <details>
            <summary>Promoções e fidelidade</summary>
            <small>
              Zero desativa. O combo vale para o pedido com prato e bebida. Horários de Brasília.
            </small>
            <form onSubmit={submit('offers')}>
              {Object.entries({
                combo: 'Combo %',
                happy: 'Bebidas %',
                start: 'Hora inicial',
                end: 'Hora final',
                coupon: 'Código',
                discount: 'Cupom %',
                loyalty: '6º pedido %',
              }).map(([k, l]) => (
                <label key={k}>
                  {l}
                  <input
                    name={k}
                    type={k === 'coupon' ? 'text' : 'number'}
                    min="0"
                    max={['start', 'end'].includes(k) ? 23 : 90}
                    defaultValue={p.offers[k]}
                  />
                </label>
              ))}
              <button>Salvar descontos</button>
            </form>
          </details>
          {p.role !== 'manager' && (
            <details>
              <summary>Equipe e permissões</summary>
              {p.staff.map((x: any) => (
                <button key={x.email} onClick={() => run('staff', { email: x.email, role: 'remove' })}>
                  {x.email} · {x.role} · Revogar
                </button>
              ))}
              <form onSubmit={submit('staff')}>
                <input name="email" type="email" required placeholder="E-mail Google" />
                <select name="role">
                  <option value="kitchen">Atendimento e KDS</option>
                  <option value="manager">Gerente</option>
                </select>
                <button>Conceder acesso</button>
              </form>
            </details>
          )}
          <details>
            <summary>
              Mensalidade · {p.billing.status} {p.billing.until}
            </summary>
            {p.plan ? (
              <a target="_blank" rel="noreferrer" href={p.plan}>
                Assinar na InfinitePay
              </a>
            ) : (
              <p>Plano da plataforma ainda sem link configurado.</p>
            )}
            {p.cycles.map((x: any) => (
              <p key={x.ref}>
                {x.until} · {money(x.amount)} · {x.ref}
              </p>
            ))}
          </details>
          {p.role === 'super' && (
            <details>
              <summary>Super Admin · Restaurantes</summary>
              <form onSubmit={submit('create')}>
                <input name="name" required placeholder="Restaurante" />
                <input name="slug" required placeholder="endereco-da-loja" />
                <input name="email" type="email" required placeholder="Google do responsável" />
                <button>Criar restaurante</button>
              </form>
              {p.stores.map((t: any) => (
                <div key={t.slug}>
                  <div className="row">
                    <a href={'/' + t.slug}>
                      {t.name} · /{t.slug}
                    </a>
                    {t.owner} · {t.status} {t.until}
                    {t.slug !== 'principal' && (
                      <button onClick={() => run('enable', { slug: t.slug })}>
                        {t.enabled ? 'Suspender' : 'Reativar'}
                      </button>
                    )}
                  </div>
                  <form onSubmit={submit('cycle', { slug: t.slug })}>
                    <input required name="ref" placeholder="Referência recebida" />
                    <label>
                      Valor R$
                      <input required name="amount" min=".01" step=".01" type="number" />
                    </label>
                    <label>
                      Pago até
                      <input required name="until" type="date" />
                    </label>
                    <button>Registrar mensalidade</button>
                  </form>
                </div>
              ))}
            </details>
          )}
          {shop === 'principal' && (
            <details onToggle={(e) => show(e.currentTarget.open)}>
              <summary>Histórico Firebase · últimos 80</summary>
              {old.map((o) => (
                <p key={o.id}>
                  {o.orderNumber} · {o.customerName} · {money(o.totalCents)} · {o.status}
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
