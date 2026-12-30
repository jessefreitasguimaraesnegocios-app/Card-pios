import { useState, useEffect } from 'react';
import { api, table, benefits, watch } from '../lib/store';
import { formatBRL } from '../utils/format';
import type { RestaurantSettings } from '../types/restaurant';
export function GuestTools({
  tracking,
  settings,
  count,
  total,
  open,
}: {
  tracking: boolean;
  settings: RestaurantSettings;
  count: number;
  total: number;
  open: () => void;
}) {
  const [pending, resume] = useState<any>(null);
  useEffect(
    () => (!table && !tracking && settings.online ? watch('pending', resume) : undefined),
    [settings.online, tracking],
  );
  const [msg, set] = useState('');
  const [dark, toggle] = useState(document.documentElement.classList.contains('night'));
  const { offers: o, visits } = benefits;
  async function call(kind: string) {
    try {
      await api('call', { table, kind });
      set('Solicitação enviada à equipe.');
    } catch (e) {
      set(String(e));
    }
  }
  return (
    <aside className="guest">
      <div className="quick">
        {tracking ? (
          <button onClick={() => document.getElementById('meu-pedido')?.scrollIntoView({ block: 'center' })}>
            Meu pedido
          </button>
        ) : (
          pending?.url && <a href={pending.url}>Retomar pagamento {pending.number}</a>
        )}
        <button
          aria-label="Alternar tema"
          onClick={() => {
            toggle(!dark);
            localStorage.setItem('night', String(!dark));
            document.documentElement.classList.toggle('night', !dark);
          }}
        >
          {dark ? 'Claro' : 'Escuro'}
        </button>
        {settings.enableTableService && table && (
          <>
            <span>Mesa {table}</span>
            <button onClick={() => call('Garçom')}>Chamar garçom</button>
            <button onClick={() => call('Conta')}>Pedir conta</button>
          </>
        )}
        {count > 0 && (
          <button className="bag" onClick={open}>
            Sacola ({count}) · {formatBRL(total)}
          </button>
        )}
        {msg && (
          <button role="status" onClick={() => set('')}>
            {msg} ×
          </button>
        )}
      </div>
      {o.combo + o.happy + o.loyalty > 0 && (
        <div className="offers">
          {o.combo > 0 && <p>Prato + bebida com {o.combo}% de desconto</p>}
          {o.happy > 0 && (
            <p>
              Happy hour das {o.start}h às {o.end}h · {o.happy}% nas bebidas
            </p>
          )}
          {o.loyalty > 0 && (
            <p>
              Fidelidade neste aparelho · {visits % 6}/5 pedidos pagos. No sexto, ganhe {o.loyalty}%.
            </p>
          )}
          <small>Vale o maior desconto.</small>
        </div>
      )}
    </aside>
  );
}
