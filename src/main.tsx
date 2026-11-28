import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts.css';
import './themes.css';
import './styles.css';
import { App } from './App';
import { registerSW } from 'virtual:pwa-register';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  registerSW({ immediate: true });
}
