import { useState, useEffect } from 'react';
import { api } from '../lib/store';
import { formatBRL } from '../utils/format';
type Progress = {
  number: string;
  table?: string;
  status: string;
  paid: boolean;
  counter: boolean;
  review: boolean;
  total: number;
  message?: string;
  url?: string;
};
export function CustomerProgress({ id, banner, close }: { id: string; banner: string; close: () => void }) {
  const [order, set] = useState<Progress>();
  const [failed, error] = useState(false);
  useEffect(() => {
    let stop = false,
      timer: number,
      busy = false;
    async function refresh() {
      if (stop || document.hidden || busy) return;
      busy = true;
      clearTimeout(timer);
      try {
        const next: Progress = await api('track', { orderNsu: id });
        if (stop) return;
        set(next);
        error(false);
        if (['completed', 'cancelled'].includes(next.status)) {
          stop = true;
          return;
        }
        timer = window.setTimeout(refresh, 8000);
      } catch {
        if (!stop) {
          error(true);
          timer = window.setTimeout(refresh, 30000);
        }
      } finally {
        busy = false;
      }
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [id, banner]);
  const pending = order && !order.paid && !order.counter;
  const cancelled = order?.status === 'cancelled';
  const stage =
    order?.status === 'completed'
      ? 4
      : order?.status === 'ready'
        ? 3
        : order?.status === 'preparing'
          ? 2
          : pending
            ? 0
            : 1;
  return (
    <section
      id="meu-pedido"
      aria-live="polite"
      className="mx-auto my-3 w-[92%] max-w-xl rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950"
    >
      {order && (
        <>
          <div className="flex justify-between text-sm font-semibold">
            <span>
              {order.table ? 'Mesa ' + order.table + ' · ' : ''}
              {order.number}
            </span>
            {formatBRL(order.total)}
          </div>
          <h2 className="my-2 text-xl font-bold">
            {cancelled
              ? 'Pedido cancelado'
              : ['Aguardando pagamento', 'Pedido recebido', 'Em preparo', 'Pedido pronto', 'Entregue'][stage]}
          </h2>
          {!cancelled && (
            <div className="mb-3 flex gap-1" aria-hidden>
              {[1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={'h-1.5 flex-1 rounded ' + (i <= stage ? 'bg-emerald-700' : 'bg-emerald-200')}
                />
              ))}
            </div>
          )}
          <p className="text-sm">
            {order.review
              ? 'Fale com a equipe para conferir o pagamento.'
              : order.paid
                ? 'Pagamento confirmado'
                : cancelled
                  ? 'Consulte a equipe se já pagou.'
                  : order.counter
                    ? 'Pague à equipe'
                    : 'Se já pagou, aguarde a confirmação. Não pague novamente.'}
          </p>
          {order.message && <p className="mt-2 break-words font-semibold">{order.message}</p>}
          {order.url && !banner && !failed && (
            <a className="block py-3 font-bold underline" href={order.url}>
              Retomar pagamento
            </a>
          )}
        </>
      )}
      {failed ? (
        <p>Não foi possível atualizar o pedido. Tentaremos novamente.</p>
      ) : (
        !order && 'Buscando seu pedido…'
      )}
      {(failed || cancelled || stage === 4) && (
        <button className="py-3 underline" onClick={close}>
          Fechar acompanhamento
        </button>
      )}
    </section>
  );
}
