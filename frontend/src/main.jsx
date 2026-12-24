import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';

// Orden de estilos: Preflight → tokens → base → primitivos → (estilos por área) → legado.
// Los WPs posteriores añaden sus `styles/*.css` después de components.css.
import './index.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './workspace.css';
import './styles/theme.css';
import './styles/mobile.css';
import './styles/pomodoro.css';
import './styles/focus-scenes.css';
import './styles/behavior.css';
import './styles/shopping.css';
import './styles/layout.css';
import './styles/icons.css';
import './styles/performance.css';
import './styles/palette.css';
import './styles/brand.css';
import './styles/jarvis.css';
import './styles/smooth-polish.css';
import App from './App';
import { hideBootSplash } from './lib/splash';

const Styleguide = lazy(() => import('./components/dev/Styleguide'));

const showStyleguide = new URLSearchParams(window.location.search).has('styleguide');
if (showStyleguide) hideBootSplash();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {showStyleguide ? (
      <Suspense fallback={null}>
        <Styleguide />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Service worker generado por vite-plugin-pwa (autoUpdate): las versiones
  // nuevas se activan solas y la app se recarga con el código más reciente.
  import('virtual:pwa-register')
    .then(({ registerSW }) => registerSW({
      immediate: true,
      onRegisterError: (error) => console.error('[kefai] No se pudo habilitar la app instalable:', error),
    }))
    .catch((error) => console.error('[kefai] No se pudo cargar el registro de la app instalable:', error));
  // Caché del service worker manual anterior.
  window.caches?.delete('kefai-shell-v2').catch(() => {});
}
