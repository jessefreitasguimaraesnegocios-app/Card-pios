import { useState } from 'react';
import { shop } from '../lib/store';
import { change, saveRestaurantSettings } from '../lib/firebase';
import { photo } from './ProductTools';
import type { RestaurantSettings } from '../types/restaurant';
export function Wizard({
  settings: s,
  items,
  go,
  user,
  canPay,
}: {
  settings: RestaurantSettings;
  items: number;
  go: (t: string) => void;
  user: string;
  canPay: boolean;
}) {
  const key = 'setup-v1-' + shop + user;
  const [draft, set] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') || { step: 0 };
    } catch {
      return { step: 0 };
    }
  });
  const [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const i = draft.step;
  const data = { ...s, ...draft.fields } as RestaurantSettings;
  function patch(v: any) {
    const d = { ...draft, ...v };
    set(d);
    localStorage.setItem(key, JSON.stringify(d));
  }
  function field(k: keyof RestaurantSettings, label: string, type = 'text') {
    return (
      <label>
        {label}
        <input
          type={type}
          value={String(data[k] ?? '')}
          onChange={(e) => patch({ fields: { ...draft.fields, [k]: e.target.value } })}
        />
      </label>
    );
  }
  async function next() {
    wait(true);
    warn('');
    try {
      if (!data.name.trim()) throw Error('Informe o nome da loja.');
      if (i === 2 && !items) {
        const name = draft.dish?.trim(),
          group = draft.group?.trim() || 'Pratos';
        const priceText = (draft.price || '').trim().replace(',', '.');
        const price = Math.round(Number(priceText) * 100);
        if (!name || !/^\d+(\.\d{1,2})?$/.test(priceText) || !price)
          throw Error('Preencha o nome e o preço. Exemplo: 32,50.');
        await change('import', { rows: [{ name, group, price, kind: draft.kind || 'food' }] });
      }
      if (
        draft.fields?.infinitePayHandle !== undefined &&
        data.infinitePayHandle !== s.infinitePayHandle &&
        !window.confirm('Confirma a nova conta de recebimento ' + data.infinitePayHandle + '?')
      )
        return;
      if (i === 4 && data.enableDelivery && !data.payOnDelivery && !s.online)
        throw Error('Para entregar, aceite pagamento na entrega ou configure a InfiniteTag.');
      if (i === 5) {
        if (!window.confirm('Abrir a loja agora e aceitar novos pedidos?')) return;
        await change('service', { mode: 'open', minutes: s.prepMinutes || 30, finishSetup: true });
        localStorage.removeItem(key);
        go('share');
        return;
      }
      if (i === 4 && data.enableDelivery) {
        const v = String(draft.fee ?? s.deliveryFeeCents / 100)
          .trim()
          .replace(',', '.');
        if (!/^\d+(\.\d{1,2})?$/.test(v)) throw Error('Confira a taxa de entrega. Exemplo: 6,50.');
        await saveRestaurantSettings({ ...data, deliveryFeeCents: Math.round(Number(v) * 100) });
      } else if (draft.fields) await saveRestaurantSettings({ ...s, ...draft.fields });
      patch({ step: i + 1, fields: null, fee: undefined });
      window.scrollTo(0, 0);
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="ocard">
      <small>Passo {i + 1} de 6 · Rascunho salvo neste aparelho</small>
      <progress max={6} value={i + 1} />
      <h2>
        {['Sua loja', 'Onde e quando', 'Primeiro produto', 'Como receber', 'Atendimento', 'Tudo pronto?'][i]}
      </h2>
      {i === 0 && (
        <>
          {field('name', 'Nome do restaurante')}
          {field('phone', 'Telefone com DDD', 'tel')}
          <label>
            Enviar logotipo
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                try {
                  if (e.target.files?.[0])
                    patch({ fields: { ...draft.fields, logo: await photo(e.target.files[0]) } });
                } catch {
                  warn('Escolha outra imagem');
                }
              }}
            />
          </label>
          {data.logo && <img width={80} src={data.logo} alt="Logo" />}
        </>
      )}
      {i === 1 && (
        <>
          {field('address', 'Endereço')}
          {field('neighborhood', 'Bairro')}
          <p>Use 11:00 – 22:00 ou Fechado. Horário de Brasília.</p>
          {Object.entries(data.hoursSchedule).map(([k, v], n) => (
            <label key={k}>
              {['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'][n]}
              <input
                value={v}
                onChange={(e) =>
                  patch({
                    fields: {
                      ...draft.fields,
                      hoursSchedule: { ...data.hoursSchedule, [k]: e.target.value },
                    },
                  })
                }
              />
            </label>
          ))}
        </>
      )}
      {i === 2 && (
        <>
          {items ? (
            <p>
              {items === 1 ? '1 produto cadastrado' : items + ' produtos cadastrados'}. Você pode continuar ou
              editar o cardápio.
            </p>
          ) : (
            <>
              <p>Crie o primeiro item aqui. Você poderá adicionar fotos e outros produtos depois.</p>
              <label>
                Nome do produto
                <input
                  maxLength={90}
                  value={draft.dish || ''}
                  placeholder="Ex. Risoto de abóbora"
                  onChange={(e) => patch({ dish: e.target.value })}
                />
              </label>
              <label>
                Preço em reais
                <input
                  inputMode="decimal"
                  placeholder="32,50"
                  value={draft.price || ''}
                  onChange={(e) => patch({ price: e.target.value })}
                />
              </label>
              <label>
                Categoria
                <input
                  maxLength={60}
                  value={draft.group ?? 'Pratos'}
                  onChange={(e) => patch({ group: e.target.value })}
                />
              </label>
              <label>
                Quem prepara
                <select
                  className="block w-full border rounded-lg p-2"
                  value={draft.kind || 'food'}
                  onChange={(e) =>
                    patch({ kind: e.target.value, group: e.target.value === 'drink' ? 'Bebidas' : 'Pratos' })
                  }
                >
                  <option value="food">Cozinha</option>
                  <option value="drink">Bar</option>
                </select>
              </label>
            </>
          )}
          <button onClick={() => go('menu')}>
            {items ? 'Editar cardápio' : 'Prefiro importar uma planilha'} →
          </button>
        </>
      )}
      {i === 3 &&
        (canPay ? (
          <>
            <p>
              Habilite o Checkout Integrado na InfinitePay. Confira a conta antes de salvar. Para receber
              apenas no local, deixe vazio.
            </p>
            {field('infinitePayHandle', 'InfiniteTag do restaurante')}
          </>
        ) : (
          <p>O proprietário configura a conta de recebimento.</p>
        ))}
      {i === 4 && (
        <>
          {(
            [
              ['enableTableService', 'Pedidos na mesa'],
              ['enableDelivery', 'Entrega'],
              ['payOnDelivery', 'Pagamento na entrega'],
            ] as const
          ).map(([k, t]) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={!!data[k]}
                onChange={(e) => patch({ fields: { ...draft.fields, [k]: e.target.checked } })}
              />{' '}
              {t}
            </label>
          ))}
          {data.enableDelivery && !data.payOnDelivery && !s.online && (
            <p>Sem pagamento online, marque Pagamento na entrega para aceitar entregas.</p>
          )}
          {data.enableDelivery && (
            <label>
              Taxa de entrega em R$
              <input
                inputMode="decimal"
                value={draft.fee ?? (s.deliveryFeeCents / 100).toFixed(2).replace('.', ',')}
                onChange={(e) => patch({ fee: e.target.value })}
              />
            </label>
          )}
        </>
      )}
      {i === 5 && (
        <>
          <p>
            {s.name} · {items} produtos ·{' '}
            {s.infinitePayHandle ? '$' + s.infinitePayHandle : 'Pagamento presencial'}
          </p>
          <p>O link já pode ser consultado. Ao abrir, a loja passa a aceitar pedidos agora.</p>
          <a href={'/' + shop} target="_blank" rel="noreferrer">
            Ver antes de abrir ↗
          </a>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="oactions wizard-nav">
        {i > 0 && (
          <button disabled={busy} onClick={() => patch({ step: i - 1 })}>
            Voltar
          </button>
        )}
        <button disabled={busy || (i === 5 && !items)} className="obtn" onClick={next}>
          {busy ? 'Salvando…' : i === 5 ? 'Publicar e abrir loja' : 'Salvar e continuar'}
        </button>
      </div>
      <button onClick={() => go('home')}>Continuar mais tarde</button>
    </section>
  );
}
