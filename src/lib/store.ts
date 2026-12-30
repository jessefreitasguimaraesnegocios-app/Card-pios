import { getAuth } from 'firebase/auth';
import { initial } from '../pricing';
export const shop = decodeURIComponent(location.pathname.split('/')[1] || 'principal');
const mesa = new URLSearchParams(location.search).get('mesa') || '';
export const table = /^[1-9]\d{0,3}$/.test(mesa) ? mesa : '';
export const uuid = () =>
  crypto.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint8Array(18)), (v) => v.toString(16).padStart(2, '0')).join('');
export const device = localStorage.getItem(shop + '-device') || uuid();
localStorage.setItem(shop + '-device', device);
export async function api(action: string, data: object = {}) {
  const token = await getAuth().currentUser?.getIdToken();
  const res = await fetch('/api/store/' + encodeURIComponent(shop) + '/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ ...data, device }),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || 'Serviço indisponível');
  if (action === 'workflow') window.dispatchEvent(new Event('refresh-orders'));
  return result;
}
let kitchenOpen = false;
export function setKitchenOpen(open: boolean) {
  kitchenOpen = open;
  if (open) window.dispatchEvent(new Event('refresh-orders'));
}
export function watch(action: string, cb: (data: any) => void) {
  let active = true,
    timer: number,
    last = '';
  let serial = 0;
  async function tick() {
    const current = ++serial;
    if (document.hidden) {
      timer = window.setTimeout(tick, 5000);
      return;
    }
    let delay = action === 'catalog' ? 60000 : 12000;
    try {
      const result = await api(action);
      if (!active || current !== serial) return;
      if (action === 'orders') window.dispatchEvent(new CustomEvent('order-sync', { detail: Date.now() }));
      const key = JSON.stringify(result);
      if (active && last === key) delay = action === 'catalog' ? 180000 : 20000;
      if (kitchenOpen && (action === 'orders' || (action === 'panel' && result.role === 'waiter')))
        delay = 6000;
      if (active && current === serial && last !== key) {
        cb(result);
        last = key;
      }
    } catch (e) {
      if (!active || current !== serial) return;
      if (action === 'orders') window.dispatchEvent(new CustomEvent('order-sync', { detail: -1 }));
      delay = action === 'orders' && kitchenOpen ? 12000 : 60000;
      const status = document.getElementById('load-status');
      if (status) status.textContent = String(e);
    }
    if (active && current === serial) timer = window.setTimeout(tick, delay);
  }
  function refresh() {
    clearTimeout(timer);
    void tick();
  }
  const resume = () => {
    if (!document.hidden) refresh();
  };
  document.addEventListener('visibilitychange', resume);
  if (action === 'orders') window.addEventListener('refresh-orders', refresh);
  tick();
  return () => {
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('refresh-orders', refresh);
    active = false;
    clearTimeout(timer);
  };
}
export let benefits = { offers: initial, visits: 0 };
export function updateBenefits(value: typeof benefits) {
  benefits = value;
}
