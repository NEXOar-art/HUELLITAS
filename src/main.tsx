import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Clean up any stale development service worker left in browsers from earlier sessions
// so it can never serve outdated HTML or cause a blank screen.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      for (const reg of registrations) {
        const scriptUrl =
          reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
        if (scriptUrl.includes('dev-sw.js')) {
          void reg.unregister();
        }
      }
    })
    .catch(() => {
      // Ignore SW inspection failures in restricted browser contexts
    });
}

function renderBootFallback(container: HTMLElement) {
  container.textContent = '';
  const wrapper = document.createElement('div');
  wrapper.className =
    'min-h-screen bg-[#FAF8F4] text-[#1E2B26] flex items-center justify-center p-6';

  const card = document.createElement('div');
  card.className =
    'max-w-md w-full bg-white border border-[#E2DACB] rounded-3xl p-8 text-center';

  const title = document.createElement('h1');
  title.className = 'font-display text-2xl font-semibold text-[#173F35] mb-3';
  title.textContent = 'HUELLITAS necesita recargar';

  const desc = document.createElement('p');
  desc.className = 'text-sm text-[#55665E] leading-relaxed mb-6';
  desc.textContent =
    'No pudimos iniciar la aplicación correctamente. Tocá el botón para limpiar la caché local y volver a abrir HUELLITAS.';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className =
    'px-6 py-3 rounded-xl bg-[#173F35] text-white text-sm font-medium hover:bg-[#102E26] transition-colors cursor-pointer';
  btn.textContent = 'Recargar HUELLITAS';
  btn.addEventListener('click', () => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .finally(() => window.location.reload());
    } else {
      window.location.reload();
    }
  });

  card.appendChild(title);
  card.appendChild(desc);
  card.appendChild(btn);
  wrapper.appendChild(card);
  container.appendChild(wrapper);
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(<App />);
  } catch (err) {
    console.error('HUELLITAS boot error:', err);
    renderBootFallback(rootEl);
  }
}
