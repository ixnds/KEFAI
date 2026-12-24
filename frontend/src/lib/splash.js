/**
 * Pantalla de carga inicial (#kefai-splash, en index.html). Se retira con un
 * fundido cuando la app ya puede mostrarse; se queda un mínimo para que la
 * animación no parpadee en conexiones rápidas.
 */

const MIN_VISIBLE_MS = 220;
const BOOT_THEME_KEY = 'kefai:boot-theme';

export function hideBootSplash() {
  const splash = document.getElementById('kefai-splash');
  if (!splash || splash.dataset.leaving) return;
  splash.dataset.leaving = 'true';
  const wait = Math.max(0, MIN_VISIBLE_MS - performance.now());
  window.setTimeout(() => {
    splash.classList.add('is-leaving');
    window.setTimeout(() => splash.remove(), 360);
  }, wait);
}

/** Recuerda el fondo del tema para pintar la próxima carga con él. */
export function rememberBootTheme(surface, dark) {
  try {
    window.localStorage.setItem(BOOT_THEME_KEY, JSON.stringify({ surface, dark }));
  } catch {
    // Sin almacenamiento la carga usa el tema predeterminado.
  }
}
