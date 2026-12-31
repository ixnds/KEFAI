/**
 * Aplica la apariencia del documento sobre <html>: colores del tema (de los
 * que tokens.css deriva todos los neutros), densidad, cuadrícula y movimiento
 * reducido. Se llama una sola vez en WorkspaceApp; al desmontarse (por
 * ejemplo, al cerrar sesión) se restauran los valores por defecto de tokens.css.
 */

import { useLayoutEffect } from 'react';

import { rememberBootTheme } from '../lib/splash';
import { mixHex, normalizeHex, readableAccent, readableOn, relativeLuminance } from '../lib/color';

const THEME_PROPS = ['--theme-primary', '--theme-secondary', '--theme-tertiary', '--theme-surface', '--accent-fg', '--accent-text'];
const DEFAULT_THEME_COLOR = '#111113';

/** Fondos con luminancia baja usan el esquema oscuro de tokens.css. */
export const schemeForSurface = (surface) => (relativeLuminance(surface) < 0.3 ? 'dark' : 'light');

const setMetaThemeColor = (color) => {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', color);
};

/** Escribe un tema en <html>. Exportado para el styleguide. */
export function applyTheme({ primary, secondary, tertiary, surface } = {}) {
  const root = document.documentElement;
  const safePrimary = normalizeHex(primary);
  const safeSecondary = normalizeHex(secondary);
  const safeTertiary = normalizeHex(tertiary);
  const safeSurface = normalizeHex(surface);

  if (safePrimary) {
    root.style.setProperty('--theme-primary', safePrimary);
    root.style.setProperty('--accent-fg', readableOn(safePrimary));
  }
  if (safeSecondary) root.style.setProperty('--theme-secondary', safeSecondary);
  if (safeTertiary) root.style.setProperty('--theme-tertiary', safeTertiary);
  if (safeSurface) {
    root.style.setProperty('--theme-surface', safeSurface);
    root.dataset.scheme = schemeForSurface(safeSurface);
    setMetaThemeColor(safeSurface);
    rememberBootTheme(safeSurface, schemeForSurface(safeSurface) === 'dark');
  }
  // Texto en color principal legible (≥ 4.5:1) aunque el principal sea claro.
  if (safePrimary && safeSurface) {
    const dark = schemeForSurface(safeSurface) === 'dark';
    const background = dark ? mixHex(safeSurface, '#ffffff', 0.09) : safeSurface;
    root.style.setProperty('--accent-text', readableAccent(safePrimary, background, dark ? '#ffffff' : '#000000'));
  }
}

/** Quita el tema de <html> para volver a los valores de tokens.css. */
export function resetTheme() {
  const root = document.documentElement;
  THEME_PROPS.forEach((prop) => root.style.removeProperty(prop));
  root.dataset.scheme = 'dark';
  setMetaThemeColor(DEFAULT_THEME_COLOR);
}

export function useAppearance(settings) {
  const primary = settings?.theme?.primary;
  const secondary = settings?.theme?.secondary;
  const tertiary = settings?.theme?.tertiary;
  const surface = settings?.theme?.surface;
  const reduceMotion = Boolean(settings?.reduceMotion);
  const showGrid = settings?.showGrid !== false;
  const density = settings?.density === 'compact' ? 'compact' : 'comfortable';

  useLayoutEffect(() => {
    applyTheme({ primary, secondary, tertiary, surface });
    return resetTheme;
  }, [primary, secondary, tertiary, surface]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.reduceMotion = String(reduceMotion);
    root.dataset.grid = String(showGrid);
    root.dataset.density = density;
    return () => {
      delete root.dataset.reduceMotion;
      delete root.dataset.grid;
      delete root.dataset.density;
    };
  }, [reduceMotion, showGrid, density]);
}

export default useAppearance;
