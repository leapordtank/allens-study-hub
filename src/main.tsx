import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/chrome.css';
import './styles/dark.css';
import './styles/window.css';
import './styles/desktop.css';
import './styles/document.css';
import { App } from './App';
import { registerSW } from 'virtual:pwa-register';
import { watchUpdates } from './os/updates';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  registerSW({ immediate: true, onRegisteredSW: (_url, r) => watchUpdates(r) });
}
