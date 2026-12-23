import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-thai/200.css';
import '@fontsource/ibm-plex-sans-thai/300.css';
import '@fontsource/ibm-plex-sans-thai/400.css';
import '@fontsource/ibm-plex-sans-thai/500.css';
import '@fontsource/ibm-plex-sans-thai/600.css';
import '@fontsource/ibm-plex-sans-thai/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/jetbrains-mono/800.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/800.css';
import './index.css';
import './styles/app.css';
import './styles/ce-loaders.css';
import './styles/ce-frameless-3d-glow.css';
import './styles/ce-empire-v7-complete-ui-kit.css';
import './styles/ce-empire-v8-master-ui-kit.css';
import './styles/ce-empire-v10-motion-vfx.css';
import './styles/ce-empire-asset-fx-v18.css';
import './styles/ce-empire-v11-widgets-cards.css';
import './styles/ce-quick-sheet.css';
import './styles/clean.css';
import './styles/ce-luxury-fx.css';
import './styles/ce-ref-2026.css';
import './styles/ce-a11y-pass.css';
import './styles/ce-form-grid-v19.css';
import './styles/ce-cat-grid.css';
import App from './App';
import { triggerHapticRipple } from './lib/ce-empire-v10-vfx-engine';
import { StoreProvider } from './lib/store';
import { UiProvider } from './components/ui';
import { initTelegram } from './lib/telegram';

initTelegram();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__ceInstallPrompt = e;
    window.dispatchEvent(new Event('ce-pwa-installable'));
  });
  if (
    'serviceWorker' in navigator &&
    !window.__CE_STANDALONE__ &&
    (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <StoreProvider>
      <UiProvider>
        <App />
      </UiProvider>
    </StoreProvider>
  </React.StrictMode>,
);

document.addEventListener('pointerdown', (e) => {
  if (e.target && e.target.closest && e.target.closest('button, .btn-gold')) triggerHapticRipple(e.clientX, e.clientY);
}, { passive: true });
