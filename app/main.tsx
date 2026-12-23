import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { unlockAlertAudio } from './core/alertSound';
import { initPwaInstallListeners } from './core/usePwaInstall';

initPwaInstallListeners();
unlockAlertAudio();

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root container #root not found.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
