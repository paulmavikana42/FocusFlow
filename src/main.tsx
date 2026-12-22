/**
 * @file src/main.tsx
 * @description Point d'entrée React de FocusFlow.
 * Enregistre le Service Worker PWA uniquement sur les protocoles `http:` / `https:`
 * afin d'éviter toute erreur dans Electron (où l'application tourne sous `app://`).
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (
  typeof window !== 'undefined' &&
  (window.location.protocol === 'http:' || window.location.protocol === 'https:')
) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
