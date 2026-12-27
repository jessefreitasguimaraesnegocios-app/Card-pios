import { useEffect, useState, useRef, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Store,
  Plus,
  Search,
  ArrowUpRight,
  LogOut,
  RefreshCw,
  X,
  ReceiptText,
  Utensils,
  ChevronRight,
} from 'lucide-react';
import { subscribeAuth, signInAdminWithGoogle, signOutAdmin } from './lib/firebase';
import { api } from './lib/store';
import { formatBRL } from './utils/format';
import './platform.css';

type Cycle = { ref: string; amount: number; until: string; at: number };
type Shop = {
  name: string;
  slug: string;
  owner: string;
  logo?: string;
  enabled: boolean;
  status: string;
  until?: string;
  cycles: Cycle[];
  monthlyCents?: number;
  planName?: string;
  planLink?: string;
  trialUntil?: string;
  bytes: number;
  features?: string[];
  pauseOverdue?: boolean;
};
const date = (v?: string) => (v ? v.split('-').reverse().join('/') : '—');
const normalize = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const message = (err: unknown) => (err instanceof Error ? err.message : 'Falha na conexão.');
export default function SuperAdmin() {
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(
    () =>
      subscribeAuth((u) => {
        setUser(u);
        setError('');
      }),
    [],
  );
  async function login() {
    setBusy(true);
    setError('');
    try {
      await signInAdminWithGoogle();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="platform">
      <header>
        <div>
          <strong>
            <Utensils size={20} /> Cardápios
          </strong>
          <span>Super Admin</span>
          {user && (
            <button
              onClick={() => signOutAdmin().catch((e) => setError(message(e)))}
              title={user.email || ''}
            >
              <LogOut size={16} /> Sair
            </button>
          )}
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {user ? (
        <Management key={user.uid} email={user.email || ''} />
      ) : (
        <main className="gate">
          <h1>Super Admin</h1>
          {user === undefined ? (
            <p>Verificando sessão…</p>
          ) : (
            <>
              <p>
                Entre com a conta Google responsável pela plataforma para gerenciar restaurantes e
                mensalidades.
              </p>
              <button className="primary" disabled={busy} onClick={login}>
                {busy ? 'Aguardando o Google…' : 'Entrar com Google'}
              </button>
              <a href="/">Voltar ao cardápio</a>
            </>
          )}
        </main>
      )}
    </div>
  );
}

function Management({ email }: { email: string }) {
  const [offline, offlineName] = useState('');
  const [shops, setShops] = useState<Shop[]>();
  const [error, fail] = useState('');
  const [success, notify] = useState('');
  const [filter, select] = useState('Todos');
  const [query, search] = useState('');
  const [busy, wait] = useState(false);
  const [slugText, setSlug] = useState('');
  const [modal, show] = useState<Shop | 'new' | null>(null);
  const [formError, warn] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const current = modal && modal !== 'new' ? modal : null;
  async function load() {
    wait(true);
    fail('');
    try {
      const response = await api('stores');
      offlineName(response.unavailable ? response.principal : '');
      setShops(response.unavailable ? [] : response);
    } catch (e) {
      setShops(undefined);
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  function open(value: Shop | 'new') {
    warn('');
    notify('');
    setSlug('');
    show(value);
  }
  useEffect(() => {
    if (modal) dialog.current?.showModal();
  }, [modal]);
  async function save(action: string, data: object) {
    wait(true);
    warn('');
    try {
      await api(action, data);
      show(null);
      notify(
        action === 'create'
          ? 'Restaurante criado.'
          : action === 'cycle'
            ? 'Mensalidade registrada.'
            : 'Situação atualizada.',
      );
      if (action === 'create') {
        search('');
        select('Todos');
      }
      await load();
    } catch (e) {
      warn(message(e));
    } finally {
      wait(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (current)
      void save('cycle', { ...data, slug: current.slug, amount: Math.round(Number(data.amount) * 100) });
    else void save('create', data);
  }
  if (!shops)
    return (
      <main className="gate">
        {error ? (
          <>
            <h1>{error === 'Somente Super Admin' ? 'Acesso restrito' : 'Falha ao carregar'}</h1>
            <p role="alert">
              {error === 'Somente Super Admin'
                ? email + ' não tem permissão para administrar a plataforma.'
                : error}
            </p>
            <button onClick={load}>Tentar novamente</button>
            <a href="/">Voltar ao cardápio</a>
          </>
        ) : (
          <p>Verificando permissões…</p>
        )}
      </main>
    );
  const visible = shops
    .filter(
      (s) =>
        (filter === 'Todos' ||
          (filter === 'Suspensos' ? !s.enabled : filter === 'Ativos' ? s.enabled : s.status === filter)) &&
        normalize([s.name, s.owner, s.slug].join(' ')).includes(normalize(query.trim())),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const stats = [
    ['Todos', shops.length],
    ['Ativos', shops.filter((s) => s.enabled).length],
    ['Aguardando pagamento', shops.filter((s) => !s.until).length],
    ['Em atraso', shops.filter((s) => s.status === 'Em atraso').length],
  ] as const;
  return (
    <main>
      <div className="line">
        <div>
          <h1>Restaurantes</h1>
          <p>{email}</p>
        </div>
        <button className="primary" onClick={() => open('new')} disabled={busy || !!offline}>
          <Plus size={18} />
          Novo restaurante
        </button>
      </div>
      {success && <p role="status">{success}</p>}
      {offline && (
        <div role="alert">
          <strong>Armazenamento indisponível</strong>Os cadastros e as mensalidades estão temporariamente
          indisponíveis. O cardápio inicial de {offline} está disponível para consulta.{' '}
          <a href="/principal">Ver cardápio</a>
        </div>
      )}
      <section
        style={{ padding: '16px', background: '#163e32', borderRadius: 16, color: 'white', marginBlock: 16 }}
      >
        <p>Receita mensal prevista · lojas em dia</p>
        <strong style={{ fontSize: 28 }}>
          {formatBRL(
            shops.reduce((n, x) => n + (x.enabled && x.status === 'Em dia' ? x.monthlyCents || 0 : 0), 0),
          )}
        </strong>
        <p>
          {shops.filter((s) => s.status === 'Em teste').length} em teste ·{' '}
          {shops.filter((s) => !s.enabled).length} suspensas
        </p>
        <details>
          <summary>Uso de recursos</summary>
          <p>
            {Math.round(shops.reduce((n, s) => n + s.bytes, 0) / 1024)} KB de dados das lojas. Veja o consumo
            total nos painéis.
          </p>
          <a
            style={{ color: 'white' }}
            target="_blank"
            rel="noreferrer"
            href="https://console.firebase.google.com/project/project-0209e1b9-c563-4680-a18/firestore"
          >
            Firebase ↗
          </a>
          <a
            style={{ color: 'white' }}
            target="_blank"
            rel="noreferrer"
            href="https://vercel.com/apps-projects-0baa6883/~/usage"
          >
            Vercel ↗
          </a>
        </details>
      </section>
      <div className="numbers">
        {stats.map(([name, count]) => (
          <button key={name} aria-pressed={filter === name} onClick={() => select(name)}>
            {name}
            <b>{offline ? '—' : count}</b>
          </button>
        ))}
      </div>
      <div className="filters">
        <label>
          <Search size={18} />
          <input
            type="search"
            aria-label="Buscar restaurantes"
            placeholder="Nome, link ou e-mail"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select aria-label="Filtrar restaurantes" value={filter} onChange={(e) => select(e.target.value)}>
          {['Todos', 'Ativos', 'Suspensos', 'Em teste', 'Em dia', 'Aguardando pagamento', 'Em atraso'].map(
            (f) => (
              <option key={f}>{f}</option>
            ),
          )}
        </select>
        <button aria-label="Atualizar lista" onClick={load} disabled={busy}>
          <RefreshCw size={17} />
        </button>
      </div>
      <section aria-label="Lista de restaurantes">
        <div className="record labels">
          <span>Restaurante</span>
          <span>Responsável</span>
          <span>Mensalidade</span>
          <span>Gestão</span>
        </div>
        {offline && <p className="empty">Use o botão de atualizar após a reativação do armazenamento.</p>}
        {visible.map((s) => (
          <article key={s.slug} className="record">
            <div className="identity">
              <i>{s.logo ? <img alt="" src={s.logo} /> : <Store size={21} />}</i>
              <div>
                <strong>{s.name}</strong>
                <a href={'/' + s.slug}>
                  /{s.slug}
                  <ArrowUpRight size={14} />
                </a>
              </div>
            </div>
            <div>
              {s.owner}
              <small>{s.enabled ? 'Ativo' : 'Suspenso'}</small>
            </div>
            <div>
              <span className={'badge ' + (s.status === 'Em dia' ? 'paid' : s.until ? 'late' : '')}>
                {s.status}
              </span>
              {s.until && <small>Até {date(s.until)}</small>}
            </div>
            <button disabled={busy} aria-label={'Gerenciar ' + s.name} onClick={() => open(s)}>
              Gerenciar
              <ChevronRight size={15} />
            </button>
          </article>
        ))}
        {!offline && !visible.length && (
          <p className="empty">Nenhum restaurante encontrado. Confira a busca ou altere o filtro.</p>
        )}
      </section>
      {modal && (
        <dialog
          ref={dialog}
          onCancel={(e) => {
            if (busy) e.preventDefault();
            else show(null);
          }}
          aria-labelledby="modal-title"
        >
          <div className="line">
            <h2 id="modal-title">{current?.name || 'Novo restaurante'}</h2>
            <button aria-label="Fechar" disabled={busy} onClick={() => show(null)}>
              <X size={18} />
            </button>
          </div>
          {current ? (
            <>
              <p>
                {current.owner} · {Math.round(current.bytes / 1024)} KB de dados
              </p>
              <details>
                <summary>Plano e teste grátis · {current.planName || 'Configurar'}</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void save('plan', {
                      slug: current.slug,
                      name: f.get('plan'),
                      monthlyCents: Math.round(Number(f.get('price')) * 100),
                      url: f.get('url'),
                      trialUntil: f.get('trial'),
                      features: f.getAll('features'),
                      pauseOverdue: f.has('pauseOverdue'),
                    });
                  }}
                >
                  <label>
                    Plano
                    <input name="plan" defaultValue={current.planName} />
                  </label>
                  <label>
                    Mensalidade em reais
                    <input
                      name="price"
                      required
                      min="0"
                      step=".01"
                      type="number"
                      defaultValue={(current.monthlyCents || 0) / 100}
                    />
                  </label>
                  <label>
                    Teste grátis até
                    <input name="trial" type="date" defaultValue={current.trialUntil} />
                  </label>
                  <label>
                    Link de assinatura InfinitePay
                    <input name="url" type="url" defaultValue={current.planLink} />
                  </label>
                  {['offers', 'staff'].map((k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        name="features"
                        value={k}
                        defaultChecked={!current.features || current.features.includes(k)}
                      />
                      {k === 'offers' ? 'Editar promoções' : 'Gerenciar equipe'}
                    </label>
                  ))}
                  {current.slug !== 'principal' && (
                    <label className="check">
                      <input name="pauseOverdue" type="checkbox" defaultChecked={current.pauseOverdue} />
                      Pausar novos pedidos após vencer o teste ou o período pago. A confirmação de uma
                      renovação válida libera os pedidos se a loja estiver aberta.
                    </label>
                  )}
                  <button disabled={busy} className="primary">
                    Guardar plano
                  </button>
                </form>
              </details>
              <button
                onClick={() =>
                  navigator.clipboard
                    .writeText(location.origin + '/' + current.slug + '#admin')
                    .then(() => warn('Link administrativo copiado.'))
                    .catch(() => warn('Copie o endereço da loja e acrescente #admin.'))
                }
              >
                Copiar acesso do dono
              </button>
              <div className="line">
                <a href={'/' + current.slug}>
                  Abrir cardápio <ArrowUpRight size={16} />
                </a>
                {current.slug !== 'principal' && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          (current.enabled ? 'Suspender' : 'Reativar') +
                            ' o atendimento de ' +
                            current.name +
                            '?',
                        )
                      )
                        void save('enable', { slug: current.slug, enabled: !current.enabled });
                    }}
                  >
                    {current.enabled ? 'Suspender' : 'Reativar'}
                  </button>
                )}
              </div>
              <h3>
                <ReceiptText size={18} />
                Mensalidades
              </h3>
              {current.cycles.length ? (
                [...current.cycles].reverse().map((c) => (
                  <p key={c.ref}>
                    {formatBRL(c.amount)} · até {date(c.until)} · {c.ref}
                  </p>
                ))
              ) : (
                <p>Nenhum pagamento registrado.</p>
              )}
              <form onSubmit={submit}>
                <label>
                  Referência do pagamento
                  <input required name="ref" maxLength={180} pattern=".*\S.*" />
                </label>
                <label>
                  Valor recebido (R$)
                  <input name="amount" type="number" step="0.01" min="0.01" required />
                </label>
                <label>
                  Pago até
                  <input name="until" type="date" min={current.until} required />
                </label>
                <label className="check">
                  <input type="checkbox" required />
                  Conferi o recebimento na InfinitePay
                </label>
                <button className="primary" disabled={busy}>
                  Registrar mensalidade
                </button>
              </form>
            </>
          ) : (
            <form onSubmit={submit}>
              <label>
                Nome do restaurante
                <input
                  name="name"
                  required
                  maxLength={100}
                  onChange={(e) =>
                    setSlug(
                      normalize(e.target.value)
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '')
                        .slice(0, 49),
                    )
                  }
                />
              </label>
              <label>
                Endereço do cardápio
                <input
                  name="slug"
                  value={slugText}
                  onChange={(e) => setSlug(e.target.value.toLowerCase())}
                  required
                  placeholder="exemplo-bistro"
                  pattern="[a-z0-9][a-z0-9\-]{1,48}"
                  title="Use de 2 a 49 letras minúsculas, números ou hífens."
                />
                <small>
                  {location.host}/{slugText || 'exemplo-bistro'}
                </small>
              </label>
              <label>
                E-mail Google do proprietário
                <input type="email" name="email" required />
              </label>
              <button className="primary" disabled={busy}>
                Criar restaurante
              </button>
            </form>
          )}
          {formError && <p role="alert">{formError}</p>}
        </dialog>
      )}
    </main>
  );
}
