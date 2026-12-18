import { quote, type Offers } from './src/pricing.ts';
import type { MenuItem, RestaurantSettings } from './src/types/restaurant';
export function ensure(ok: unknown, message = 'Dados inválidos'): asserts ok {
  if (!ok) throw new Error(message);
}
export const clean = (value: unknown, max = 180) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
export interface Inventory {
  [key: string]: { qty: number; cost: number };
}
export function calculate(
  b: any,
  store: { settings: RestaurantSettings; items: MenuItem[]; offers: Offers; stock: Inventory },
  visits: number,
) {
  const { settings, items, offers, stock } = store;
  ensure(Array.isArray(b.lines) && b.lines.length > 0 && b.lines.length <= 80);
  const used = new Map<string, number>();
  const lines = b.lines.map((l: any) => {
    const item = items.find((i) => i.id === l.itemId && i.available);
    ensure(
      item && Number.isSafeInteger(l.quantity) && l.quantity > 0 && l.quantity <= 99,
      'Item indisponível ou quantidade inválida',
    );
    const qty = (used.get(item.id) || 0) + l.quantity;
    used.set(item.id, qty);
    const inventory = stock[item.id];
    ensure(!inventory || inventory.qty >= qty, 'Estoque insuficiente para ' + item.name);
    return {
      itemId: item.id,
      name: item.name,
      kind: item.kind,
      priceCents: item.priceCents,
      quantity: l.quantity,
      notes: clean(l.notes),
      cost: inventory?.cost || 0,
    };
  });
  const serviceType = b.serviceType;
  const tableNumber = serviceType === 'table' ? clean(b.tableNumber, 8).replace(/^0+/, '') : '';
  const deliveryAddress = serviceType === 'delivery' ? clean(b.deliveryAddress, 320) : '';
  ensure(
    serviceType === 'pickup' ||
      (serviceType === 'table' && settings.enableTableService && /^[1-9]\d{0,3}$/.test(tableNumber)) ||
      (serviceType === 'delivery' &&
        settings.enableDelivery &&
        deliveryAddress &&
        (!b.counter || settings.payOnDelivery)),
    'Confira a modalidade, mesa ou endereço',
  );
  const customerName = clean(b.customerName, 80),
    customerPhone = clean(b.customerPhone, 30).replace(/\D/g, '');
  ensure(customerName && /^(55)?\d{10,11}$/.test(customerPhone), 'Confira o nome e telefone com DDD');
  const code = clean(b.code).toUpperCase();
  ensure(!code || code === offers.coupon, 'Cupom inválido');
  const deal = quote(lines, offers, code, visits);
  const deliveryFeeCents = deliveryAddress ? settings.deliveryFeeCents : 0;
  const totalCents = deal.total + deliveryFeeCents;
  ensure(
    Number.isSafeInteger(totalCents) && totalCents > 0 && b.totalCents === totalCents,
    'Valor atualizado. Confira a sacola e tente novamente.',
  );
  return {
    items: lines,
    serviceType,
    tableNumber,
    deliveryAddress,
    customerName,
    customerPhone,
    notes: clean(b.notes, 400),
    subtotalCents: deal.subtotal,
    discount: deal.savings,
    deliveryFeeCents,
    totalCents,
  };
}
async function provider(path: string, payload: object, key: string, send = fetch) {
  const r = await send('https://api.checkout.infinitepay.io/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Api-Key': key },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  ensure(r.ok, 'InfinitePay indisponível. Confira a cobrança antes de tentar novamente.');
  return r.json();
}
export function trusted(raw: string) {
  const url = new URL(raw);
  ensure(
    url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      ['checkout.infinitepay.io', 'link.infinitepay.io', 'pay.infinitepay.io', 'infinitepay.io'].includes(
        url.hostname,
      ),
    'Link de pagamento inválido',
  );
  return url.href;
}
export async function link(order: any, shop: string, key: string, base: string, send = fetch) {
  const phone = order.customerPhone;
  const data = await provider(
    'links',
    {
      handle: order.handle,
      order_nsu: order.id,
      items: [{ description: 'Pedido ' + order.orderNumber, quantity: 1, price: order.totalCents }],
      customer: { name: order.customerName, phone_number: '+' + (phone.length > 11 ? '' : '55') + phone },
      redirect_url: base + '/' + shop + '?checkout=return',
      webhook_url: base + '/api/store/' + shop + '/webhook',
      options: {
        single_payment: true,
        valid_until: new Date(order.expires).toISOString(),
        require_delivery_address: order.serviceType === 'delivery',
      },
    },
    key,
    send,
  );
  return trusted(data.url || data.checkout_url || data.payment_url);
}
export async function confirmPayment(o: any, key: string, tx: string, slug: string, send = fetch) {
  ensure(tx && slug && o.handle && key);
  const payload = { order_nsu: o.id, handle: o.handle, transaction_nsu: tx, slug };
  const d = await provider('payment_check', payload, key, send);
  ensure(
    d.success === true &&
      d.paid === true &&
      d.amount === o.totalCents &&
      Object.entries(payload).every(([k, v]) => d[k] === undefined || d[k] === v) &&
      (!d.invoice_slug || d.invoice_slug === slug),
    'Pagamento não confirmado',
  );
}
