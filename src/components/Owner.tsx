import { useState, useEffect, useRef } from 'react';
import {
  House,
  ClipboardList,
  Utensils,
  ChartNoAxesCombined,
  Menu,
  ChevronRight,
  Store,
  LifeBuoy,
  Wallet,
  Truck,
  Armchair,
  Share2,
  Package,
  Users,
  Palette,
  CalendarClock,
  BadgePercent,
  Settings,
  Check,
  ArrowLeft,
  LogOut,
  CreditCard,
  Layers,
  ChefHat,
  AlarmClock,
  Camera,
  BookOpen,
  ShieldCheck,
} from 'lucide-react';
import { shop } from '../lib/store';
import { change, saveRestaurantSettings, signOutAdmin } from '../lib/firebase';
import { formatBRL as money } from '../utils/format';
import { day } from '../pricing';
import { accepting } from '../service';
import type { OrderRecord, RestaurantSettings } from '../types/restaurant';

import './owner.css';
const pages = [
  ['home', 'Início', House],
  ['kds', 'Pedidos', ClipboardList],
  ['menu', 'Cardápio', Utensils],
  ['finance', 'Financeiro', ChartNoAxesCombined],
  ['more', 'Mais', Menu],
  ['setup', 'Primeiros passos', Check],
  ['service', 'Funcionamento', Store],
  ['categories', 'Categorias', Layers],
  ['tables', 'Mesas', Armchair],
  ['delivery', 'Entregas', Truck],
  ['payments', 'Recebimentos', Wallet],
  ['stock', 'Estoque', Package],
  ['staff', 'Equipe', Users],
  ['offers', 'Promoções', BadgePercent],
  ['share', 'Divulgação', Share2],
  ['branding', 'Aparência', Palette],
  ['options', 'Horários e serviços', CalendarClock],
  ['billing', 'Assinatura', CreditCard],
  ['help', 'Ajuda', LifeBuoy],
] as const;
const guides = [
  [
    'menu',
    'Como cadastro um prato?',
    'Escolha a categoria e preencha nome e preço. Tire uma foto ou use a galeria. Salve e veja o resultado no cardápio.',
  ],
  [
    'categories',
    'Como organizo as categorias?',
    'Crie uma categoria de comida ou bebida. Use as setas para mudar a ordem no celular.',
  ],
  [
    'payments',
    'Como recebo as vendas?',
    'Abra a InfinitePay, confira a tag da conta e habilite o Checkout Integrado. Informe a tag e toque em Salvar pagamentos.',
  ],
  [
    'kds',
    'Como imprimo e acompanho pedidos?',
    'Ative som e impressão em um único aparelho. Em Comandas, toque em Imprimir. Autorize a impressão quando o navegador pedir.',
  ],
  [
    'tables',
    'Como preparo as mesas?',
    'Informe o número da mesa, confira o link e baixe a placa. Teste o código com outro celular.',
  ],
  [
    'staff',
    'Como convido alguém?',
    'Cadastre o e-mail Google e a função. Envie o endereço da loja ao funcionário para ele entrar com a própria conta.',
  ],
  [
    'service',
    'Como pauso as vendas?',
    'Escolha Pausar 30 min para uma pausa curta. Para encerrar o expediente, use Fechar.',
  ],
  [
    'stock',
    'Como recebo avisos de estoque?',
    'Informe quantidade e custo por produto. O resumo mostra os itens com até cinco unidades.',
  ],
  ['menu', 'Como altero um preço?', 'Encontre o produto na lista, toque em Editar e salve o novo preço.'],
];
export const title = (id: string) => pages.find((p) => p[0] === id)?.[1] || 'Painel';
export function OwnerNav({
  tab,
  go,
  role,
  count,
  settings,
}: {
  tab: string;
  go: (s: string) => void;
  role: string;
  count: number;
  settings: RestaurantSettings;
}) {
  const allowed = (id: string) =>
    role === 'kitchen' ? ['kds', 'help'].includes(id) : !(role === 'manager' && id === 'staff');
  const list = pages.filter(([id]) => allowed(id));
  const [query, search] = useState('');
  return (
    <>
      <div className="ohead">
        <div>
          <small>{settings.name}</small>
          <h1>{tab === 'home' ? 'Hoje na loja' : title(tab)}</h1>
        </div>
        {tab !== 'home' && role !== 'kitchen' && (
          <button aria-label="Voltar ao início" onClick={() => go('home')}>
            <ArrowLeft />
          </button>
        )}
        <a href={'/' + shop} target="_blank" rel="noreferrer">
          <BookOpen size={18} />
          Ver loja
        </a>
        <button aria-label="Sair da conta" onClick={() => signOutAdmin()}>
          <LogOut size={19} />
        </button>
      </div>
      <nav className="odock" aria-label="Painel do restaurante">
        {list
          .filter(([id]) => role === 'kitchen' || pages.slice(0, 5).some((x) => x[0] === id))
          .map(([id, label, Icon]) => (
            <button
              key={id}
              aria-current={
                tab === id || (id === 'more' && !pages.slice(0, 5).some((x) => x[0] === tab))
                  ? 'page'
                  : undefined
              }
              onClick={() => go(id)}
            >
              <Icon size={21} />
              {label}
              {id === 'kds' && count > 0 && <b>{count}</b>}
            </button>
          ))}
      </nav>
      {tab === 'more' && (
        <div className="olist">
          {list.slice(5).map(([id, label, Icon]) => (
            <button key={id} onClick={() => go(id)}>
              <Icon />
              {label}
              <ChevronRight />
            </button>
          ))}
          {role === 'super' && (
            <a href="/super-admin">
              <ShieldCheck />
              Super Admin
              <ChevronRight />
            </a>
          )}
        </div>
      )}
      {tab !== 'help' && (
        <button className="ohelp" onClick={() => go('help')} aria-label="Abrir ajuda">
          ?
        </button>
      )}
      {tab === 'help' && (
        <div className="ocard">
          <input
            placeholder="Buscar uma dúvida"
            aria-label="Buscar uma dúvida"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {guides
            .filter(
              ([id, ...texts]) => allowed(id) && texts.join(' ').toLowerCase().includes(query.toLowerCase()),
            )
            .map(([id, q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
                <button
                  className="obtn"
                  onClick={() => {
                    go(id);
                    setTimeout(() => {
                      const el = document.querySelector<HTMLElement>(
                        '.owner .ocard input:not([type=hidden]),.owner form input,.owner .tools button,.owner .ocard button',
                      );
                      if (el) {
                        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
                        el.animate([{ outline: '4px solid #d77821' }, { outline: '4px solid transparent' }], {
                          duration: 1300,
                          iterations: 2,
                        });
                      }
                    }, 200);
                  }}
                >
                  Abrir {title(id)} →
                </button>
              </details>
            ))}
        </div>
      )}
    </>
  );
}
export function Overview({
  orders,
  p,
  go,
  settings,
  items,
}: {
  orders: OrderRecord[];
  p: any;
  go: (s: string) => void;
  settings: RestaurantSettings;
  items: number;
}) {
  const days = Array.from({ length: 7 }, (_, i) => day(new Date(Date.now() - (6 - i) * 86400000)));
  const paid = orders.filter((o) => o.paidAt && o.status !== 'cancelled');
  const today = paid.filter((o) => day(new Date(o.paidAt!)) === days[6]);
  const values = days.map((d) =>
    paid.reduce((n, o) => n + (day(new Date(o.paidAt!)) === d ? o.totalCents : 0), 0),
  );
  const total = values[6],
    diff = total - values[5],
    expenses = p.expenses.reduce((n: number, e: any) => n + (e.day === days[6] ? e.amount : 0), 0);
  const missingCost = today.some((o) =>
    o.items.some((i) => i.costKnown === false || (i.costKnown === undefined && !i.cost)),
  );
  const cost = today.flatMap((o) => o.items).reduce((n, i) => n + ((i as any).cost || 0) * i.quantity, 0);
  const active = orders.filter(
    (o) => !['completed', 'cancelled'].includes(o.status) && (o.paidAt || o.paymentProvider === 'counter'),
  );
  const low = [...Object.values(p.stock), ...Object.values(p.ingredients || {})].filter(
    (i: any) => i.qty <= 5,
  ).length;
  const open = accepting(settings) && settings.accepting !== false && !p.overdue;
  return (
    <>
      {!settings.setupDone && (
        <button className="otip" onClick={() => go('setup')}>
          <ChefHat /> {items ? 'Revisar configuração' : 'Configurar minha loja'} <ChevronRight />
        </button>
      )}
      <button className="ostatus" onClick={() => go('service')}>
        <i className={open ? 'yes' : ''} />
        <strong>{open ? 'Loja aberta' : 'Loja fechada'}</strong>
        <span>{settings.prepMinutes || 30} min de preparo</span>
        <ChevronRight />
      </button>
      <div className="ogrid">
        <section className="osales">
          <div>Vendas de hoje</div>
          <strong>{money(total)}</strong>
          <span>
            {diff === 0
              ? 'Mesmo valor de ontem'
              : money(Math.abs(diff)) + (diff > 0 ? ' acima' : ' abaixo') + ' de ontem'}
          </span>
          <div className="obars">
            {values.map((v, i) => (
              <div key={i} title={money(v)}>
                <span>
                  {v
                    ? money(v)
                        .replace(/,00$/, '')
                        .replace(/R\$\s?/, '')
                    : ''}
                </span>
                <i style={{ height: Math.max(3, (v / Math.max(...values, 1)) * 62) + 'px' }} />
                <small>{i === 6 ? 'Hoje' : days[i].slice(-2)}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="okpis">
          {[
            ['Pedidos pagos', today.length],
            ['Ticket médio', money(today.length ? Math.round(total / today.length) : 0)],
            ['Lucro estimado', missingCost ? 'Incompleto' : money(total - expenses - cost)],
            ['Estoque baixo', low],
          ].map(([label, n], i) => (
            <button key={label} onClick={() => go(i === 3 || (i === 2 && missingCost) ? 'stock' : 'finance')}>
              {label}
              <b>{n}</b>
            </button>
          ))}
        </section>
      </div>
      <small style={{ display: 'block', marginBottom: 12 }}>
        {missingCost
          ? 'Faltam custos nas vendas de hoje. Cadastre o custo dos produtos em Estoque para calcular o lucro das próximas vendas.'
          : 'Estimativa antes de taxas.'}
      </small>
      <button className="otip" onClick={() => go('kds')}>
        <ClipboardList />
        Pedidos em aberto · {active.length}
        <ChevronRight />
      </button>
      {active.some(
        (o) =>
          Date.now() - Number(o.createdAt) > (settings.prepMinutes || 30) * 60000 && o.status !== 'ready',
      ) && <p role="alert">Há pedidos acima do tempo de preparo.</p>}
      <div className="olist">
        {pages
          .filter(([id]) => ['tables', 'payments', 'share', 'stock'].includes(id))
          .map(([id, label, Icon]) => (
            <button key={id} onClick={() => go(id)}>
              <Icon />
              {label}
              <ChevronRight />
            </button>
          ))}
      </div>
    </>
  );
}
export function Service({ settings: s, go }: { settings: RestaurantSettings; go: (t: string) => void }) {
  const [minutes, set] = useState(s.prepMinutes || 30),
    [msg, status] = useState('');
  async function run(mode: string) {
    try {
      await change('service', { mode, minutes });
      status('Funcionamento atualizado.');
    } catch (e) {
      status(String(e));
    }
  }
  return (
    <section className="ocard">
      <h2>{s.accepting !== false && accepting(s) ? 'Aceitando pedidos' : 'Sem novos pedidos'}</h2>
      {(s.pauseUntil || 0) > Date.now() && (
        <p>
          Pausa até{' '}
          {new Date(s.pauseUntil!).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </p>
      )}
      <label>
        Preparo em minutos
        <input
          type="number"
          min={1}
          max={360}
          value={minutes || ''}
          onChange={(e) => set(Number(e.target.value))}
        />
      </label>
      <div className="oactions">
        {[
          ['open', 'Abrir agora'],
          ['pause', 'Pausar 30 min'],
          ['closed', 'Fechar'],
          ['auto', 'Seguir horários'],
        ].map(([id, l]) => (
          <button key={id} onClick={() => run(id)} className={s.serviceMode === id ? 'obtn' : ''}>
            {l}
          </button>
        ))}
      </div>
      <p>
        O modo automático usa o horário de Brasília. Exemplo de turno válido: 11:00 – 15:00. Sem intervalo
        válido, a loja fica fechada.
      </p>
      <button onClick={() => go('options')}>Editar horários →</button>
      <p role="status">{msg}</p>
    </section>
  );
}
export function Timer({ order, minutes }: { order: OrderRecord; minutes: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  const elapsed = Math.max(0, Math.floor((Date.now() - Number(order.createdAt)) / 60000));
  return (
    <div className={'otimer ' + (elapsed >= minutes && order.status !== 'ready' ? 'late' : '')}>
      <AlarmClock size={16} />
      {elapsed} min ·{' '}
      {order.status === 'ready'
        ? 'Pronto'
        : elapsed >= minutes
          ? 'Atrasado'
          : order.status === 'preparing'
            ? 'Em preparo'
            : 'Novo'}
    </div>
  );
}
