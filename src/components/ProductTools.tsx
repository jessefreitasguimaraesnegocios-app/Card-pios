import { useState } from 'react';
import { change } from '../lib/firebase';
import type { Category } from '../types/restaurant';
export async function photo(file: File, cut = false) {
  if (!file.type.startsWith('image/') || file.size > 15000000) throw Error('Escolha uma imagem de até 15 MB');
  const pic = await createImageBitmap(file),
    c = document.createElement('canvas'),
    ctx = c.getContext('2d')!;
  const scale = Math.min(1, 480 / Math.max(pic.width, pic.height));
  const w = (c.width = Math.max(1, Math.round(pic.width * scale))),
    h = (c.height = Math.max(1, Math.round(pic.height * scale)));
  ctx.drawImage(pic, 0, 0, w, h);
  pic.close();
  if (cut) {
    const img = ctx.getImageData(0, 0, w, h),
      a = img.data;
    for (const seed of [0, w - 1, w * (h - 1), w * h - 1]) {
      const pos = seed * 4,
        r = a[pos],
        g = a[pos + 1],
        b = a[pos + 2],
        q = [seed];
      while (q.length) {
        const i = q.pop()!,
          j = i * 4;
        if (!a[j + 3] || Math.hypot(a[j] - r, a[j + 1] - g, a[j + 2] - b) > 52) continue;
        a[j + 3] = 0;
        if (i % w) q.push(i - 1);
        if (i % w < w - 1) q.push(i + 1);
        if (i >= w) q.push(i - w);
        if (i < w * (h - 1)) q.push(i + w);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  for (const q of [0.78, 0.6, 0.43, 0.29]) {
    const url = c.toDataURL('image/webp', q);
    if (url.length < 38000) return url;
  }
  throw Error('Use uma foto menor ou com menos detalhes.');
}
export function ProductTools({
  name,
  desc,
  portion,
  setDesc,
  image,
  setImage,
}: {
  name: string;
  desc: string;
  portion: string;
  setDesc: (s: string) => void;
  image: string;
  setImage: (s: string) => void;
}) {
  const [file, pick] = useState<File>(),
    [msg, say] = useState('');
  async function load(f?: File, cut = false) {
    if (!f) return;
    try {
      pick(f);
      setImage(await photo(f, cut));
      say('Confira a foto antes de salvar.');
    } catch (e) {
      say(String(e));
    }
  }
  async function suggest() {
    if (!name) return say('Informe o nome primeiro.');
    const api = (window as any).LanguageModel;
    let session: any;
    try {
      if (!api) throw Error();
      say('Criando texto neste aparelho…');
      session = await api.create({ expectedOutputs: [{ type: 'text', languages: ['pt'] }] });
      const result = await session.prompt(
        'Escreva uma frase curta em português para um cardápio, usando apenas os dados abaixo. Não invente ingredientes ou alegações. ' +
          JSON.stringify({ name, portion, desc }),
      );
      setDesc(result.trim().slice(0, 400));
      say('Sugestão de IA. Revise antes de salvar.');
    } catch {
      if (!desc) setDesc(name.trim() + (portion ? ' · ' + portion : '') + '. Peça agora e aproveite!');
      say('IA local indisponível neste navegador. Revise o texto manualmente.');
    } finally {
      session?.destroy();
    }
  }
  return (
    <div className="oproduct">
      <button type="button" onClick={suggest}>
        Sugerir descrição com IA
      </button>
      <label>
        Foto do celular
        <input type="file" accept="image/*" onChange={(e) => load(e.target.files?.[0])} />
      </label>
      {image && <img alt="Prévia do produto" className="rounded-lg object-cover max-h-36" src={image} />}
      {file && (
        <div className="oactions">
          <button type="button" onClick={() => load(file, true)}>
            Remover fundo liso
          </button>
          <button type="button" onClick={() => load(file)}>
            Original
          </button>
        </div>
      )}
      <small role="status">{msg}</small>
    </div>
  );
}
export function Importer({ go }: { go: (s: string) => void }) {
  const [rows, set] = useState<any[]>([]),
    [msg, say] = useState(''),
    [busy, wait] = useState(false);
  async function read(file?: File) {
    set([]);
    if (!file) return;
    try {
      if (file.size > 2000000) throw Error('Máximo de 2 MB.');
      const raw = file.name.toLowerCase().endsWith('.xlsx')
        ? (await (await import('read-excel-file/browser')).default(file))[0].data
        : (await file.text())
            .trim()
            .split(/\r?\n/)
            .map((line) => line.split(';'));
      const list = raw
        .slice(1)
        .filter((a) => a.some(Boolean))
        .map(([n, g, v, k, d]) => ({
          name: String(n || '').trim(),
          group: String(g || '').trim(),
          price: Math.round(Number(String(v).replace(',', '.')) * 100),
          kind: String(k).toLowerCase() === 'bebida' ? 'drink' : 'food',
          description: String(d || ''),
        }));
      if (
        !list.length ||
        list.length > 150 ||
        list.some((r) => !r.name || !r.group || !r.price || r.price < 0)
      )
        throw Error('Confira as colunas e use de 1 a 150 produtos.');
      set(list);
      say('Confira os nomes e valores.');
    } catch (e) {
      say(String(e));
    }
  }
  return (
    <div className="ocard">
      <button onClick={() => go('categories')}>Gerenciar categorias →</button>
      <details>
        <summary>Importar Excel ou CSV</summary>
        <p>
          Primeira linha com títulos. Use as colunas Nome, Categoria, Preço em reais, Tipo (bebida ou comida)
          e Descrição. CSV separado por ponto e vírgula.
        </p>
        <a
          download="modelo.csv"
          href={
            'data:text/csv;charset=utf-8,' +
            encodeURIComponent('Nome;Categoria;Preço;Tipo;Descrição\nSuco;Bebidas;8,50;bebida;Laranja')
          }
        >
          Baixar modelo
        </a>
        <input type="file" accept=".xlsx,.csv" onChange={(e) => read(e.target.files?.[0])} />
        {rows.map((r, i) => (
          <p key={i}>
            {r.name} · {r.group} · R$ {(r.price / 100).toFixed(2)}
          </p>
        ))}
        {rows.length > 0 && (
          <button
            disabled={busy}
            onClick={async () => {
              wait(true);
              try {
                await change('import', { rows });
                say('Produtos importados.');
                set([]);
              } catch (e) {
                say(String(e));
              } finally {
                wait(false);
              }
            }}
          >
            Importar {rows.length} produtos
          </button>
        )}
        <p role="status">{msg}</p>
      </details>
      <small>
        Para outro tamanho, duplique o produto e ajuste nome, porção e preço. Use Tamanhos e complementos para
        agrupar as opções.
      </small>
    </div>
  );
}
export function SortGroups({ categories }: { categories: Category[] }) {
  const [start, drag] = useState(-1),
    [error, say] = useState('');
  async function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= categories.length || from === to) return;
    const ids = categories.map((c) => c.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    try {
      await change('reorder', { ids });
      say('Ordem salva');
    } catch (e) {
      say(String(e));
    }
  }
  return (
    <section className="ocard">
      <h2>Ordem no cardápio</h2>
      {categories.map((c, i) => (
        <div
          key={c.id}
          draggable
          onDragStart={() => drag(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => move(start, i)}
          className="oactions"
        >
          <strong style={{ flex: 1 }}>{c.name}</strong>
          <button disabled={!i} aria-label={'Subir ' + c.name} onClick={() => move(i, i - 1)}>
            ↑
          </button>
          <button
            disabled={i === categories.length - 1}
            aria-label={'Descer ' + c.name}
            onClick={() => move(i, i + 1)}
          >
            ↓
          </button>
        </div>
      ))}
      <small>{error}</small>
    </section>
  );
}
