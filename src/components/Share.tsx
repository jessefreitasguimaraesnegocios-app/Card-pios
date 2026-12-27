import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { shop, api } from '../lib/store';
import type { RestaurantSettings } from '../types/restaurant';
function download(url: string, name: string) {
  const a = document.createElement('a');
  a.download = name;
  a.href = url;
  a.click();
}
export function Share({ s, tables }: { s: RestaurantSettings; tables: boolean }) {
  const [table, set] = useState('1'),
    [qr, image] = useState(''),
    [msg, say] = useState(''),
    [text, write] = useState('Conheça nosso cardápio');
  const url = location.origin + '/' + shop + (tables ? '?mesa=' + table : '');
  useEffect(() => {
    image('');
    let ok = true;
    if (!tables || /^[1-9]\d{0,3}$/.test(table))
      QRCode.toDataURL(url, {
        width: 650,
        errorCorrectionLevel: 'M',
        color: { dark: '#132e28', light: '#ffffff' },
      }).then((x) => ok && image(x));
    return () => {
      ok = false;
    };
  }, [url]);
  async function art(pdf: boolean) {
    try {
      const c = document.createElement('canvas');
      c.width = 1080;
      c.height = 1350;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = /^#[a-f0-9]{6}$/i.test(s.primaryColor) ? s.primaryColor : '#16382c';
      ctx.fillRect(0, 0, 1080, 1350);
      ctx.fillStyle = '#fff9ef';
      ctx.fillRect(48, 48, 984, 1254);
      ctx.fillStyle = '#153e33';
      ctx.textAlign = 'center';
      ctx.font = 'bold 72px Georgia';
      ctx.fillText(s.name, 540, 198, 900);
      ctx.font = 'bold 50px Arial';
      ctx.fillText(tables ? 'Mesa ' + table : text, 540, 312, 884);
      const img = new Image();
      img.src = qr;
      await img.decode();
      ctx.drawImage(img, 215, 392, 650, 650);
      ctx.font = '40px Arial';
      ctx.fillText('Aponte a câmera e veja o cardápio', 540, 1140, 900);
      ctx.font = '30px Arial';
      ctx.fillText(url.replace('https://', ''), 540, 1220, 880);
      const png = c.toDataURL(),
        name = shop + (tables ? '-mesa-' + table : '-divulgacao');
      if (!pdf) return download(png, name + '.png');
      const { PDFDocument } = await import('pdf-lib'),
        doc = await PDFDocument.create(),
        page = doc.addPage([432, 540]);
      page.drawImage(await doc.embedPng(png), { x: 0, y: 0, width: 432, height: 540 });
      const blob = URL.createObjectURL(
        new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' }),
      );
      download(blob, name + '.pdf');
      setTimeout(() => URL.revokeObjectURL(blob), 30000);
    } catch {
      say('Não foi possível gerar o arquivo. Tente novamente.');
    }
  }
  return (
    <div className="ocard">
      <h2>{tables ? 'Placa de mesa' : 'Divulgue sua loja'}</h2>
      {tables ? (
        <label>
          Número da mesa
          <input inputMode="numeric" value={table} onChange={(e) => set(e.target.value)} />
        </label>
      ) : (
        <label>
          Chamada para sua arte
          <input value={text} maxLength={45} onChange={(e) => write(e.target.value)} />
        </label>
      )}
      {tables && !s.enableTableService && (
        <p>Ative os pedidos na mesa em Recebimentos antes de distribuir as placas.</p>
      )}
      {qr ? (
        <>
          <img width="184" className="mx-auto" src={qr} alt="QR Code do cardápio" />
          <a href={url} target="_blank" rel="noreferrer">
            {url}
          </a>
          <div className="oactions">
            <button className="obtn" onClick={() => art(true)}>
              Baixar placa PDF
            </button>
            <button onClick={() => art(false)}>Baixar arte PNG</button>
            <button onClick={() => download(qr, shop + '.png')}>Só QR Code</button>
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(url)
                  .then(() => say('Link copiado. Cole na bio ou envie aos clientes.'))
                  .catch(() => say('Selecione o endereço acima para copiar.'))
              }
            >
              Copiar link para bio
            </button>
            <a
              target="_blank"
              rel="noreferrer"
              href={'https://wa.me/?text=' + encodeURIComponent(text + ' · ' + s.name + ' ' + url)}
            >
              WhatsApp ↗
            </a>
          </div>
        </>
      ) : (
        <p>Informe uma mesa de 1 a 9999.</p>
      )}
      <p role="status">{msg}</p>
    </div>
  );
}
export function PayGuide({ settings: s }: { settings: RestaurantSettings }) {
  const [msg, say] = useState('');
  return (
    <section className="ocard">
      <h2>Receba na sua conta</h2>
      <div
        style={{
          background: '#153e33',
          color: 'white',
          borderRadius: 16,
          padding: 18,
          display: 'grid',
          gap: 8,
        }}
      >
        <small style={{ color: '#c1dbd3' }}>Exemplo de perfil · InfinitePay</small>
        <strong>Meu restaurante</strong>
        <span style={{ border: '2px dashed #fbd287', padding: 10, borderRadius: 10 }}>
          $meurestaurante　← sua tag
        </span>
      </div>
      <p>
        1. Na InfinitePay, abra seu perfil e copie a InfiniteTag. Confira se o Checkout Integrado está
        habilitado.
      </p>
      <p>2. Cole sua tag no campo abaixo. Confira o nome da conta antes de salvar.</p>
      <p>3. Verifique a configuração salva. O teste não cobra nem valida a titularidade da conta.</p>
      <button
        onClick={async () => {
          try {
            const { settings } = await api('catalog');
            say(
              settings.online
                ? 'Configuração pronta para $' +
                    settings.infinitePayHandle +
                    '. Confirme a conta na InfinitePay.'
                : settings.infinitePayHandle
                  ? 'A configuração da loja precisa de revisão.'
                  : 'Salve a InfiniteTag para ativar o pagamento online.',
            );
          } catch {
            say('Sem conexão. Tente novamente.');
          }
        }}
      >
        Testar configuração salva
      </button>
      <strong role="status">{msg}</strong>
    </section>
  );
}
