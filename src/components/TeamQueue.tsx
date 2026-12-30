import { useEffect, useState } from 'react';
import { api, watch } from '../lib/store';
import { signOutAdmin, updateOrderWorkflowAdmin } from '../lib/firebase';
import type { OrderRecord } from '../types/restaurant';
type Call = { id: string; table: string; kind: string };
export function TeamQueue({ role, orders, sync }: { role: string; orders: OrderRecord[]; sync: number }) {
  const waiter = role === 'waiter',
    field = role === 'cook' ? 'kitchenStatus' : 'barStatus';
  const [calls, setCalls] = useState<Call[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => (waiter ? watch('panel', (p) => setCalls(p.calls)) : undefined), [waiter]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const priority = (o: OrderRecord) =>
    waiter ? (o.status === 'ready' && o.paidAt ? 0 : 1) : Number(o[field] === 'ready');
  const queue = [...orders].sort(
    (a, b) => priority(a) - priority(b) || Number(a.createdAt) - Number(b.createdAt),
  );
  const action = 'w-full rounded-xl bg-emerald-900 text-white font-semibold p-3 disabled:opacity-50';
  async function resolve(c: Call) {
    setBusy(true);
    try {
      await api('resolve', { id: c.id });
      setCalls((list) => list.filter((x) => x.id !== c.id));
      setNotice('Chamado atendido · Mesa ' + c.table);
    } catch {
      setNotice('Confira a conexão e tente atender novamente.');
    } finally {
      setBusy(false);
    }
  }
  async function advance(o: OrderRecord, label: string) {
    if (
      waiter &&
      !confirm(
        'Confirmar entrega de ' +
          o.orderNumber +
          ' para ' +
          o.customerName +
          (o.tableNumber ? ' na mesa ' + o.tableNumber : '') +
          '?',
      )
    )
      return;
    setBusy(true);
    const ok = await updateOrderWorkflowAdmin(
      o,
      waiter ? { status: 'completed' } : { [field]: o[field] === 'pending' ? 'preparing' : 'ready' },
    );
    setNotice(
      ok
        ? o.orderNumber +
            ' · ' +
            (waiter ? 'Entrega concluída' : label === 'Iniciar preparo' ? 'Em preparo' : 'Preparo finalizado')
        : 'Confira o pedido e tente novamente.',
    );
    setBusy(false);
  }
  return (
    <main className="mx-auto max-w-xl p-4 space-y-4 text-stone-900">
      <header className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">
          {waiter ? 'Garçom' : role === 'cook' ? 'Cozinha' : 'Bar'} · {queue.length}
        </h1>
        <button className="p-3 underline" onClick={() => signOutAdmin()}>
          Sair
        </button>
      </header>
      <div role="status" className="text-sm font-semibold">
        {sync < 0 ? 'Sem conexão. Atualizando…' : notice || 'Atualização automática'}
      </div>
      {waiter &&
        calls.map((c) => (
          <button
            key={c.id}
            disabled={busy}
            className="w-full rounded-xl p-4 bg-amber-100 font-semibold"
            onClick={() => resolve(c)}
          >
            Mesa {c.table} · {c.kind} · Atender
          </button>
        ))}
      {!queue.length && <p>{sync > 0 ? 'Fila livre. Novos pedidos aparecem aqui.' : 'Buscando pedidos…'}</p>}
      {queue.map((o) => {
        const ready = o.status === 'ready';
        const label = waiter
          ? 'Confirmar entrega'
          : o[field] === 'pending'
            ? 'Iniciar preparo'
            : 'Marcar como pronto';
        return (
          <article
            key={o.id}
            className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3 break-words shadow-sm"
          >
            <div className="flex items-center justify-between">
              <strong className="text-2xl">
                {o.tableNumber
                  ? 'Mesa ' + o.tableNumber
                  : o.serviceType === 'delivery'
                    ? 'Entrega'
                    : 'Retirada'}
              </strong>
              <span>{o.orderNumber}</span>
            </div>
            <p>
              {o.customerName} ·{' '}
              {new Date(Number(o.createdAt)).toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
            <ul className="border-y border-stone-200 py-3 space-y-2">
              {o.items.map((i, n) => (
                <li key={n} className="font-semibold">
                  {i.quantity} × {i.name}
                  {i.notes && <p className="bg-amber-100 p-2 rounded-lg">{i.notes}</p>}
                </li>
              ))}
            </ul>
            {o.notes && <p className="bg-amber-100 p-2 rounded-lg">{o.notes}</p>}
            {(['kitchenStatus', 'barStatus'] as const).map(
              (k) =>
                o[k] !== 'not_applicable' && (
                  <p key={k} className="text-sm font-semibold">
                    {k === 'kitchenStatus' ? 'Cozinha' : 'Bar'} ·{' '}
                    {o[k] === 'ready' ? 'Pronto' : o[k] === 'preparing' ? 'Em preparo' : 'Na fila'}
                  </p>
                ),
            )}
            {waiter && (
              <p className="font-semibold">
                {ready ? (o.paidAt ? 'Pode entregar' : 'Aguardando caixa') : 'Aguardando preparo'}
              </p>
            )}
            {(waiter ? ready && o.paidAt : o[field] !== 'ready') ? (
              <button className={action} disabled={busy || sync < 0} onClick={() => advance(o, label)}>
                {label}
              </button>
            ) : (
              !waiter && (
                <p className="text-emerald-800 font-bold">
                  {ready ? 'Aguardando entrega' : 'Aguardando outra estação'}
                </p>
              )
            )}
          </article>
        );
      })}
    </main>
  );
}
