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
  return result;
}
export function watch(action: string, cb: (data: any) => void) {
  let active = true,
    timer: number,
    last = '';
  async function tick() {
    try {
      const result = await api(action);
      const key = JSON.stringify(result);
      if (active && last !== key) {
        cb(result);
        last = key;
      }
    } catch (e) {
      const status = document.getElementById('load-status');
      if (status) status.textContent = String(e);
    }
    if (active) timer = window.setTimeout(tick, action === 'catalog' ? 15000 : 4000);
  }
  tick();
  return () => {
    active = false;
    clearTimeout(timer);
  };
}
export let benefits = { offers: initial, visits: 0 };
export function updateBenefits(value: typeof benefits) {
  benefits = value;
}
