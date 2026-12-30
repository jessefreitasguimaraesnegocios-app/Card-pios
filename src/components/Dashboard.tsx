import { Overview } from './Owner';
import { useEffect, useState, useRef, type FormEvent } from 'react';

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
export function Dashboard({
  tab,
  go,
  orders,
  items,
  settings,
}: {
  tab: string;
  go: (s: string) => void;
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
    if (!msg) return;
    const t = setTimeout(() => notice(''), 4200);
    return () => clearTimeout(t);
  }, [msg]);
  useEffect(() => {
    const active = orders.filter(
      (o) =>
        o.status !== 'cancelled' && o.status !== 'completed' && (o.paidAt || o.paymentProvider === 'counter'),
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
      run(action, data);
    };
  }
  if (!p) return tab === 'home' ? <p>Carregando gestão…</p> : null;
  const sales = orders.filter(
    (o) => o.status !== 'cancelled' && o.paidAt && day(new Date(o.paidAt)).startsWith(period),
  );
  const missingCost = sales.some((o) =>
    o.items.some((i) => i.costKnown === false || (i.costKnown === undefined && !i.cost)),
  );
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
    <section
      className={['kds', 'finance', 'stock', 'staff', 'offers', 'billing'].includes(tab) ? 'tools' : 'odash'}
    >
      {tab === 'home' && p.stock && (
        <Overview p={p} orders={orders} go={go} settings={settings} items={items.length} />
      )}
      {p.overdue && <p role="alert">Novos pedidos pausados por vencimento. Consulte Mais → Assinatura.</p>}
      {p.role !== 'super' && p.features && ['staff', 'offers'].includes(tab) && !p.features.includes(tab) && (
        <p>Seu plano não permite editar esta seção. Consulte a assinatura.</p>
      )}
      {msg && (
        <button role="status" onClick={() => notice('')}>
          {msg} ×
        </button>
      )}
      {tab === 'kds' && (
        <>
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
            <input type="checkbox" checked={print} onChange={(e) => auto(e.target.checked)} /> Abrir impressão
            a cada pedido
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
                  ? o.extraTransactions?.length
                    ? 'Pagamento adicional · conciliar'
                    : 'Pagamento tardio · conciliar'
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
        </>
      )}
      {p.stock && (
        <>
          {tab === 'finance' && (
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
                    <strong>
                      {missingCost && (k === 'Lucro estimado' || k === 'Custo dos itens')
                        ? 'Dados incompletos'
                        : money(Number(v))}
                    </strong>
                  </div>
                ))}
              </div>
              <small>
                Somente pagamentos registrados. O lucro exige custos cadastrados na data da venda.
              </small>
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
          )}
          {tab === 'stock' && (
            <details open>
              <summary>Estoque e custo unitário</summary>
              <details>
                <summary>Ingredientes e receitas</summary>
                <p>
                  Use quantidades inteiras em gramas, mililitros ou unidades. O consumo é descontado a cada
                  pedido.
                </p>
                <form onSubmit={submit('ingredient')}>
                  <input name="name" placeholder="Ingrediente" required />
                  <input name="qty" type="number" min="0" required placeholder="Quantidade" />
                  <select name="unit">
                    <option>g</option>
                    <option>ml</option>
                    <option>un</option>
                  </select>
                  <button>Adicionar ingrediente</button>
                </form>
                {Object.entries(p.ingredients || {}).map(([id, v]: [string, any]) => (
                  <form key={id + v.qty} onSubmit={submit('ingredient', { id, name: v.name, unit: v.unit })}>
                    <label>
                      {v.name} ({v.unit})
                      <input type="number" name="qty" min="0" required defaultValue={v.qty} />
                    </label>
                    <button>Ajustar saldo</button>
                  </form>
                ))}
                {Object.keys(p.ingredients || {}).length > 0 && items.length > 0 && (
                  <form onSubmit={submit('recipe')}>
                    <label>
                      Produto
                      <select name="product">
                        {items.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Ingrediente
                      <select name="ingredient">
                        {Object.entries(p.ingredients).map(([id, v]: [string, any]) => (
                          <option key={id} value={id}>
                            {v.name} ({v.unit})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Consumo por item (zero remove)
                      <input type="number" required min="0" name="qty" />
                    </label>
                    <button>Salvar receita</button>
                  </form>
                )}
                {items.map((i) =>
                  Object.entries(p.recipes?.[i.id] || {}).map(([k, n]) => (
                    <p key={k}>
                      {i.name} · {String(n)} {p.ingredients[k]?.unit} de {p.ingredients[k]?.name}
                    </p>
                  )),
                )}
              </details>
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
          )}
          {tab === 'offers' && (
            <details open>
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
          )}
          {p.role !== 'manager' && tab === 'staff' && (
            <details open>
              <summary>Equipe e permissões</summary>
              {p.staff.map((x: any) => (
                <button key={x.email} onClick={() => run('staff', { email: x.email, role: 'remove' })}>
                  {x.email} ·{' '}
                  {(
                    { manager: 'Gerente', cook: 'Cozinha', bar: 'Bar', waiter: 'Garçom' } as Record<
                      string,
                      string
                    >
                  )[x.role] || 'Atendimento e cozinha'}{' '}
                  · Revogar
                </button>
              ))}
              <form onSubmit={submit('staff')}>
                <input name="email" type="email" required placeholder="E-mail Google" />
                <select name="role">
                  <option value="cook">Cozinha</option>
                  <option value="bar">Bar</option>
                  <option value="waiter">Garçom</option>
                  <option value="kitchen">Atendimento e cozinha</option>
                  <option value="manager">Gerente</option>
                </select>
                <button>Conceder acesso</button>
              </form>
            </details>
          )}
          {tab === 'billing' && (
            <details open>
              <summary>
                Mensalidade · {p.billing.status} {p.billing.until}
              </summary>
              <p>
                {p.planName || 'Plano atual'} ·{' '}
                {p.monthlyCents ? money(p.monthlyCents) + ' por mês' : 'Consultar mensalidade'}
              </p>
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
          )}
          {tab === 'finance' && shop === 'principal' && (
            <details onToggle={(e) => show(e.currentTarget.open)}>
              <summary>Histórico anterior · últimos 80</summary>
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
