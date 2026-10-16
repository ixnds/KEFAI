/** Pequeñas utilidades compartidas por los primitivos de interfaz. */

/** Une clases ignorando valores falsy. */
export const cx = (...parts) => parts.filter(Boolean).join(' ');

/** Combina varias refs (objeto o función) en una sola ref de callback. */
export const mergeRefs = (...refs) => (node) => {
  refs.forEach((ref) => {
    if (typeof ref === 'function') ref(node);
    else if (ref && typeof ref === 'object') ref.current = node;
  });
};

export const clampNumber = (value, min, max) => Math.min(Math.max(value, min), max);

/** Selector de elementos que pueden recibir foco con Tab. */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

/** Elementos enfocables y visibles dentro de `root`, en orden de documento. */
export const getFocusable = (root) => {
  if (!root) return [];
  return [...root.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
    (element) => !element.closest('[inert]') && element.getClientRects().length > 0,
  );
};

/** `true` si el elemento tiene el foco por teclado (`:focus-visible`). */
export const isFocusVisible = (element) => {
  try {
    return Boolean(element?.matches(':focus-visible'));
  } catch {
    return true;
  }
};
