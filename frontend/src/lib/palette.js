/**
 * Armonía de color de las categorías.
 *
 * Cada categoría principal tiene su propio color; sus subcategorías no usan un
 * color distinto sino tonos del mismo (más claros o más profundos, alternando
 * entre hermanas para distinguirlas) y así en cada nivel. El lienzo se lee por
 * familias de color en lugar de un mosaico de colores sueltos.
 */

import { SECTION_COLORS } from './constants';

/** Color de las categorías principales sin color propio. */
export const THEME_ACCENT = 'var(--accent)';

const TONES = [
  (color) => `color-mix(in oklab, ${color} 78%, white)`,
  (color) => `color-mix(in oklab, ${color} 80%, black)`,
  (color) => `color-mix(in oklab, ${color} 60%, white)`,
  (color) => `color-mix(in oklab, ${color} 66%, black)`,
];

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

/** Mapa id → color CSS de cada categoría según su familia. */
export function buildAccentMap(sections) {
  const children = new Map();
  for (const section of sections) {
    const key = section.parentId ?? null;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(section);
  }
  const accents = new Map();
  const visit = (parentId, parentAccent) => {
    const list = (children.get(parentId) ?? []).sort(byOrder);
    list.forEach((section, index) => {
      // Una subcategoría usa un tono de su familia, salvo que se le elija un color propio.
      const accent = parentAccent && !(section.ownColor && section.color)
        ? TONES[index % TONES.length](parentAccent)
        : section.color || THEME_ACCENT;
      accents.set(section.id, accent);
      visit(section.id, accent);
    });
  };
  visit(null, null);
  // Secciones huérfanas (datos antiguos): su propio color.
  for (const section of sections) {
    if (!accents.has(section.id)) accents.set(section.id, section.color || THEME_ACCENT);
  }
  return accents;
}

/** Color para una categoría principal nueva: el menos usado entre las existentes. */
export function nextRootColor(sections) {
  const palette = SECTION_COLORS.filter(Boolean);
  const usage = new Map(palette.map((color) => [color, 0]));
  for (const section of sections) {
    if (!section.parentId && usage.has(section.color)) usage.set(section.color, usage.get(section.color) + 1);
  }
  return [...usage.entries()].sort((a, b) => a[1] - b[1] || palette.indexOf(a[0]) - palette.indexOf(b[0]))[0][0];
}
