import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';
import './index.css';
const platform = /^\/super-admin\/?$/.test(location.pathname);
if (platform) document.title = 'Super Admin · Cardápios';
else document.documentElement.classList.toggle('night', localStorage.getItem('night') === 'true');
const Page = lazy(() => (platform ? import('./SuperAdmin') : import('./App')));
createRoot(document.getElementById('root')!).render(
  <Suspense fallback={<p className="p-8">Carregando…</p>}>
    <Page />
  </Suspense>,
);
