/**
 * Utilidades de color sin dependencias (WCAG 2.x).
 *
 * `readableOn` decide el color de texto sobre un fondo de acento: se usa para
 * `--accent-fg` y lo reutiliza el comprobador de contraste de WP8.
 */

// Extensión explícita: scripts/check-contrast.mjs (WP8) importa este módulo desde Node.
import { hexToRgb as hexToRgbString } from './utils.js';

export const DARK_FG = '#0c0f0b';
export const LIGHT_FG = '#ffffff';

/** Normaliza `#abc` / `#aabbcc` / `abc` a `#aabbcc`. Devuelve `null` si no es válido. */
export const normalizeHex = (hex) => {
  const clean = String(hex ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return `#${clean.split('').map((char) => char + char).join('')}`.toLowerCase();
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) return `#${clean}`.toLowerCase();
  return null;
};

/** `{ r, g, b }` (0-255) o `null`. */
export const parseHex = (hex) => {
  const value = normalizeHex(hex);
  if (!value) return null;
  const num = Number.parseInt(value.slice(1), 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
};

/** Igual que `utils.hexToRgb`: cadena `"r, g, b"` (con respaldo al verde del tema). */
export const hexToRgb = hexToRgbString;

const channel = (value) => {
  const srgb = value / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
};

/** Luminancia relativa WCAG (0 negro – 1 blanco). Colores inválidos cuentan como negro. */
export const relativeLuminance = (hex) => {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
};

/** Relación de contraste WCAG entre dos colores hex (1 – 21). */
export const contrastRatio = (a, b) => {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [light, dark] = la > lb ? [la, lb] : [lb, la];
  return (light + 0.05) / (dark + 0.05);
};

/**
 * Color de texto legible sobre `hex`: el oscuro del sistema o blanco, el que
 * ofrezca más contraste. Para colores claros (L > 0.4) siempre es el oscuro.
 */
export const readableOn = (hex) => {
  if (relativeLuminance(hex) > 0.4) return DARK_FG;
  return contrastRatio(hex, DARK_FG) >= contrastRatio(hex, LIGHT_FG) ? DARK_FG : LIGHT_FG;
};

const toHex = ({ r, g, b }) => `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;

/** Mezcla sRGB de `a` hacia `b` (0 = a, 1 = b). */
export const mixHex = (a, b, amount) => {
  const from = parseHex(a);
  const to = parseHex(b);
  if (!from || !to) return normalizeHex(a) ?? normalizeHex(b);
  const mix = (key) => from[key] + (to[key] - from[key]) * amount;
  return toHex({ r: mix('r'), g: mix('g'), b: mix('b') });
};

/**
 * El color principal usado como texto: se lleva hacia `toward` (tinta en claro,
 * blanco en oscuro) solo lo justo para leerse ≥ 4.5:1 sobre `background`. Así un
 * principal claro (el terracota de la marca) conserva su tono en botones y
 * superficies, y los textos y enlaces siguen siendo legibles.
 */
export const readableAccent = (hex, background, toward) => {
  for (let step = 0; step <= 50; step += 1) {
    const candidate = mixHex(hex, toward, step / 50);
    if (contrastRatio(candidate, background) >= 4.5) return candidate;
  }
  return normalizeHex(toward);
};
