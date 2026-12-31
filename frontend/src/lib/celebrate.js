/**
 * Microcelebraciones con la identidad KEFAI: chispas en los colores de la
 * marca y saltos del isotipo de la barra superior. Todo usa Web Animations
 * sobre transform/opacity (lo compone la GPU, sin relayout), los nodos se
 * eliminan al terminar y nada se anima con «Reducir movimiento».
 */

const BRAND_EVENT = 'kefai:brand';
const MARK_URL = `${import.meta.env.BASE_URL}brand/kefai-mark.svg`;

export const motionAllowed = () =>
  document.documentElement.dataset.reduceMotion !== 'true' &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Pide al isotipo de la barra superior que reaccione: `hop`, `cheer` o `run`. */
export function pulseBrand(kind = 'hop') {
  window.dispatchEvent(new CustomEvent(BRAND_EVENT, { detail: { kind } }));
}

export function onBrandPulse(handler) {
  const listener = (event) => handler(event.detail?.kind ?? 'hop');
  window.addEventListener(BRAND_EVENT, listener);
  return () => window.removeEventListener(BRAND_EVENT, listener);
}

const BRAND_MOVES = {
  hop: {
    frames: [
      { transform: 'translateY(0) rotate(0)' },
      { transform: 'translateY(-5px) rotate(-6deg)', offset: 0.4 },
      { transform: 'translateY(1px) rotate(2deg)', offset: 0.75 },
      { transform: 'translateY(0) rotate(0)' },
    ],
    options: { duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)' },
  },
  cheer: {
    frames: [
      { transform: 'translateY(0) scale(1, 1) rotate(0)' },
      { transform: 'translateY(2px) scale(1.12, .84) rotate(0)', offset: 0.16 },
      { transform: 'translateY(-11px) scale(.94, 1.08) rotate(-200deg)', offset: 0.5 },
      { transform: 'translateY(-2px) scale(1, 1) rotate(-360deg)', offset: 0.8 },
      { transform: 'translateY(0) scale(1, 1) rotate(-360deg)' },
    ],
    options: { duration: 900, easing: 'cubic-bezier(.3,.7,.3,1)' },
  },
  run: {
    frames: [
      { transform: 'translateY(0) rotate(0)' },
      { transform: 'translateY(-3px) rotate(-4deg)' },
      { transform: 'translateY(0) rotate(0)' },
    ],
    options: { duration: 420, iterations: 3, easing: 'ease-in-out' },
  },
};

/** Anima un elemento del logo; ignora el pedido si ya hay uno en curso (salvo `cheer`). */
export function playBrandMove(element, kind) {
  if (!element || !motionAllowed() || !element.animate) return;
  const move = BRAND_MOVES[kind] ?? BRAND_MOVES.hop;
  const running = element.getAnimations().filter((animation) => animation.playState === 'running');
  if (running.length && kind !== 'cheer') return;
  running.forEach((animation) => animation.cancel());
  element.animate(move.frames, move.options);
}

let layer = null;
const getLayer = () => {
  if (layer?.isConnected) return layer;
  layer = document.createElement('div');
  layer.className = 'kefai-fx-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  return layer;
};

const brandColors = () => {
  const style = getComputedStyle(document.documentElement);
  const read = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
  return [read('--brand-terracotta', '#e63950'), read('--accent-2', '#8c95a6'), read('--accent-3', '#d49b4b'), read('--accent', '#e63950')];
};

/**
 * Chispas desde (x, y) en coordenadas de la ventana. `size: 'sm'` para una
 * tarea, `'lg'` para una categoría completa (incluye isotipos en miniatura).
 */
export function sparkAt(x, y, { size = 'sm' } = {}) {
  if (!motionAllowed()) return;
  const host = getLayer();
  const colors = brandColors();
  const large = size === 'lg';
  const count = large ? 18 : 9;
  const reach = large ? 96 : 34;

  for (let index = 0; index < count; index += 1) {
    const piece = document.createElement('span');
    const isMark = large && index % 6 === 0;
    const angle = (Math.PI * 2 * index) / count + Math.random() * 0.5;
    const distance = reach * (0.55 + Math.random() * 0.6);
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - (large ? 26 : 8);
    const spin = (Math.random() - 0.5) * (isMark ? 120 : 540);

    piece.className = isMark ? 'kefai-fx-mark' : `kefai-fx-spark ${index % 3 === 0 ? 'is-pill' : ''}`;
    if (isMark) piece.style.setProperty('--fx-mark', `url("${MARK_URL}")`);
    piece.style.left = `${x}px`;
    piece.style.top = `${y}px`;
    piece.style.background = colors[index % colors.length];
    host.appendChild(piece);

    const animation = piece.animate(
      [
        { transform: 'translate(-50%, -50%) scale(.3) rotate(0deg)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.8}px), calc(-50% + ${dy * 0.8}px)) scale(1) rotate(${spin * 0.7}deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + (large ? 30 : 10)}px)) scale(.6) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: (large ? 900 : 560) + Math.random() * 220, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
    );
    animation.onfinish = () => piece.remove();
    animation.oncancel = () => piece.remove();
  }
}

const centerOf = (element) => {
  const rect = element.getBoundingClientRect();
  return rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
};

/**
 * Celebra una tarea completada (y su categoría, si con ella queda al 100 %).
 * Se espera un fotograma para que React haya pintado el nuevo estado.
 */
export function celebrateTask(taskId, sectionId, completesSection) {
  if (!motionAllowed()) return;
  window.requestAnimationFrame(() => {
    const check = [...document.querySelectorAll(`.card-task[data-task-id="${taskId}"] .task-check`)]
      .find((element) => element.getBoundingClientRect().width);
    const point = check && centerOf(check);
    if (point) sparkAt(point.x, point.y);

    if (!completesSection) {
      pulseBrand('hop');
      return;
    }
    pulseBrand('cheer');
    const card = document.querySelector(`.section-card[data-section-id="${sectionId}"]`);
    const rect = card?.getBoundingClientRect();
    if (!rect?.width) return;
    sparkAt(rect.left + rect.width / 2, rect.top + Math.min(40, rect.height / 2), { size: 'lg' });
    card.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.018)', offset: 0.35 }, { transform: 'scale(1)' }],
      { duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)', composite: 'add' },
    );
  });
}
