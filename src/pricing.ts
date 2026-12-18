export interface Offers {
  combo: number;
  happy: number;
  start: number;
  end: number;
  coupon: string;
  discount: number;
  loyalty: number;
}
export const initial: Offers = {
  combo: 0,
  happy: 0,
  start: 17,
  end: 19,
  coupon: '',
  discount: 0,
  loyalty: 0,
};
export const zone = 'America/Sao_Paulo';
export const day = (date = new Date()) => date.toLocaleDateString('sv-SE', { timeZone: zone });
export function quote(
  lines: { priceCents: number; quantity: number; kind: string }[],
  offers: Offers,
  code: string,
  visits: number,
  now = new Date(),
) {
  const hour = Number(now.toLocaleString('en-GB', { hour: '2-digit', timeZone: zone, hourCycle: 'h23' }));
  const active =
    offers.start < offers.end
      ? hour >= offers.start && hour < offers.end
      : hour >= offers.start || hour < offers.end;
  const subtotal = lines.reduce((a, i) => a + i.priceCents * i.quantity, 0);
  const drinks = lines.filter((i) => i.kind === 'drink').reduce((a, i) => a + i.priceCents * i.quantity, 0);
  const options: [string, number][] = [
    ['Combo prato + bebida', drinks && drinks < subtotal ? subtotal * offers.combo : 0],
    ['Happy hour', active ? drinks * offers.happy : 0],
    [
      'Cupom',
      offers.coupon && code.trim().toUpperCase() === offers.coupon ? subtotal * offers.discount : 0,
    ],
    ['Fidelidade', visits % 6 === 5 ? subtotal * offers.loyalty : 0],
  ];
  const [label, value] = options.sort((a, b) => b[1] - a[1])[0];
  const savings = Math.round(value / 100);
  return { subtotal, savings, label: savings ? label : '', total: subtotal - savings };
}
