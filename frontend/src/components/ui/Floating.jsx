/**
 * Menús y popovers anclados a un disparador.
 *
 * Ambos se pintan en un portal con `position: fixed` (no los recortan las
 * tarjetas ni los paneles con scroll), se recolocan al hacer scroll o cambiar
 * el tamaño de la ventana, se voltean si no caben y se cierran al hacer clic
 * fuera o con Escape (devolviendo el foco al disparador).
 *
 * `trigger(props, { open })` es una función; esparce `props` sobre el botón:
 *   <Menu trigger={(props) => <IconButton {...props} icon="moreHorizontal" label="Más" />} … />
 */

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import Icon from '../Icon';
import { Kbd } from './Display';
import { clampNumber, cx, getFocusable } from './utils';

const VIEWPORT_MARGIN = 8;

/** Calcula `{ top, left, side }` para `floatingRef` junto a `anchorRef`. */
export function useFloatingPosition(open, anchorRef, floatingRef, { align = 'end', side = 'bottom', offset = 6 } = {}) {
  const [position, setPosition] = useState(null);

  const update = useCallback(() => {
    const anchor = anchorRef.current;
    const floating = floatingRef.current;
    if (!anchor || !floating) return;
    const rect = anchor.getBoundingClientRect();
    const width = floating.offsetWidth;
    const height = floating.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let finalSide = side;
    let top = side === 'top' ? rect.top - height - offset : rect.bottom + offset;
    if (side === 'bottom' && top + height > vh - VIEWPORT_MARGIN && rect.top - height - offset >= VIEWPORT_MARGIN) {
      top = rect.top - height - offset;
      finalSide = 'top';
    } else if (side === 'top' && top < VIEWPORT_MARGIN && rect.bottom + offset + height <= vh - VIEWPORT_MARGIN) {
      top = rect.bottom + offset;
      finalSide = 'bottom';
    }

    let left = rect.right - width;
    if (align === 'start') left = rect.left;
    else if (align === 'center') left = rect.left + rect.width / 2 - width / 2;

    const next = {
      side: finalSide,
      top: Math.round(clampNumber(top, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN))),
      left: Math.round(clampNumber(left, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN))),
    };
    setPosition((previous) => (
      previous && previous.top === next.top && previous.left === next.left && previous.side === next.side
        ? previous
        : next
    ));
  }, [anchorRef, floatingRef, align, side, offset]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return undefined;
    }
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    let observer;
    if (typeof ResizeObserver !== 'undefined' && floatingRef.current) {
      observer = new ResizeObserver(update);
      observer.observe(floatingRef.current);
    }
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      observer?.disconnect();
    };
  }, [open, update, floatingRef]);

  return position;
}

/** Cierra al pulsar fuera del disparador y del panel. */
function useOutsidePointer(open, refs, onOutside) {
  const callbackRef = useRef(onOutside);
  callbackRef.current = onOutside;

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      const inside = refs.some((ref) => ref.current && ref.current.contains(event.target));
      if (!inside) callbackRef.current(event);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
    // refs es un array estable de refs
  }, [open]);
}

const floatingStyle = (position, width) => ({
  top: position?.top ?? -9999,
  left: position?.left ?? -9999,
  width,
  opacity: position ? 1 : 0,
});

/* -------------------------------------------------------------------- menu */

/**
 * Menú de acciones (role="menu").
 * items: [{ id, label, icon, shortcut (string | string[]), description, badge,
 *           danger, disabled, onSelect(event), keepOpen,
 *           type: 'item' | 'separator' | 'label' | 'custom', render({ close }) }]
 */
export function Menu({
  trigger,
  items = [],
  align = 'end',
  side = 'bottom',
  width,
  label,
  className,
  onOpenChange,
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const itemRefs = useRef([]);
  const focusModeRef = useRef('first');
  const typeaheadRef = useRef({ text: '', time: 0 });
  const menuId = useId();
  const position = useFloatingPosition(open, triggerRef, menuRef, { align, side });

  const setOpenState = useCallback((value) => {
    setOpen(value);
    onOpenChange?.(value);
  }, [onOpenChange]);

  const close = useCallback((restoreFocus = true) => {
    setOpenState(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, [setOpenState]);

  useOutsidePointer(open, [triggerRef, menuRef], () => close(false));

  const enabledIndexes = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => (item.type ?? 'item') === 'item' && !item.disabled)
    .map(({ index }) => index);

  const focusItem = (index) => itemRefs.current[index]?.focus({ preventScroll: true });

  useEffect(() => {
    if (!open) return;
    const indexes = enabledIndexes;
    if (!indexes.length) {
      menuRef.current?.focus({ preventScroll: true });
      return;
    }
    focusItem(focusModeRef.current === 'last' ? indexes[indexes.length - 1] : indexes[0]);
    // Solo al abrir.
  }, [open]);

  const currentIndex = () => itemRefs.current.findIndex((element) => element && element === document.activeElement);

  const onMenuKeyDown = (event) => {
    const indexes = enabledIndexes;
    const current = currentIndex();
    const position = indexes.indexOf(current);

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!indexes.length) return;
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const next = position === -1
        ? (delta > 0 ? 0 : indexes.length - 1)
        : (position + delta + indexes.length) % indexes.length;
      focusItem(indexes[next]);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      if (indexes.length) focusItem(event.key === 'Home' ? indexes[0] : indexes[indexes.length - 1]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      close(true);
    } else if (event.key.length === 1 && /\S/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const state = typeaheadRef.current;
      state.text = now - state.time > 600 ? event.key.toLowerCase() : state.text + event.key.toLowerCase();
      state.time = now;
      const ordered = [...indexes.slice(position + 1), ...indexes.slice(0, position + 1)];
      const match = ordered.find((index) => String(items[index].label ?? '').toLowerCase().startsWith(state.text));
      if (match !== undefined) focusItem(match);
    }
    // Ningún atajo global debe reaccionar mientras se navega el menú.
    event.stopPropagation();
  };

  const hasIcons = items.some((item) => item.icon);

  const triggerProps = {
    ref: triggerRef,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    onClick: () => {
      focusModeRef.current = 'first';
      if (open) close(false);
      else setOpenState(true);
    },
    onKeyDown: (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        focusModeRef.current = event.key === 'ArrowUp' ? 'last' : 'first';
        setOpenState(true);
      }
    },
  };

  return (
    <>
      {trigger(triggerProps, { open })}
      {open && typeof document !== 'undefined'
        ? createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            tabIndex={-1}
            className={cx('menu', className)}
            data-side={position?.side ?? side}
            style={floatingStyle(position, width)}
            onKeyDown={onMenuKeyDown}
            // Los eventos de un portal suben por el árbol de React: sin esto, pulsar una
            // opción llegaría a la cabecera de la tarjeta (que inicia un arrastre y captura
            // el puntero) y el clic nunca llegaría a la opción.
            onPointerDown={(event) => event.stopPropagation()}
          >
            {items.map((item, index) => {
              const type = item.type ?? 'item';
              const key = item.id ?? `${type}-${index}`;
              if (type === 'separator') return <div key={key} role="separator" className="menu-separator" />;
              if (type === 'label') return <div key={key} role="presentation" className="menu-label">{item.label}</div>;
              if (type === 'custom') {
                return <div key={key} role="presentation" className="menu-custom">{item.render?.({ close })}</div>;
              }
              const shortcuts = item.shortcut ? [].concat(item.shortcut) : [];
              return (
                <button
                  key={key}
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={item.disabled}
                  aria-disabled={item.disabled || undefined}
                  className={cx('menu-item', item.danger && 'is-danger')}
                  onClick={(event) => {
                    item.onSelect?.(event);
                    if (!item.keepOpen) close(true);
                  }}
                  onPointerMove={(event) => {
                    if (!item.disabled && document.activeElement !== event.currentTarget) {
                      event.currentTarget.focus({ preventScroll: true });
                    }
                  }}
                >
                  {item.icon ? (
                    <Icon name={item.icon} size={16} className="menu-item-icon" />
                  ) : hasIcons ? <span className="menu-item-icon" aria-hidden="true" /> : null}
                  <span className="menu-item-text">
                    <span className="menu-item-label">{item.label}</span>
                    {item.description ? <span className="menu-item-description">{item.description}</span> : null}
                  </span>
                  {item.badge !== undefined && item.badge !== null ? (
                    <span className="badge badge--neutral">{item.badge}</span>
                  ) : null}
                  {shortcuts.length ? (
                    <span className="menu-item-shortcut" aria-hidden="true">
                      {shortcuts.map((shortcut) => <Kbd key={shortcut}>{shortcut}</Kbd>)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>,
          document.body,
        )
        : null}
    </>
  );
}

/* ----------------------------------------------------------------- popover */

/**
 * Panel flotante genérico (role="dialog", no modal) con la misma mecánica que
 * Menu. `children` puede ser un nodo o una función `({ close }) => nodo`.
 * Admite modo controlado con `open` + `onOpenChange`.
 */
export function Popover({
  trigger,
  children,
  align = 'start',
  side = 'bottom',
  width,
  label,
  className,
  open: controlledOpen,
  onOpenChange,
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const controlled = typeof controlledOpen === 'boolean';
  const open = controlled ? controlledOpen : uncontrolledOpen;
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();
  const position = useFloatingPosition(open, triggerRef, panelRef, { align, side });

  const setOpenState = useCallback((value) => {
    if (!controlled) setUncontrolledOpen(value);
    onOpenChange?.(value);
  }, [controlled, onOpenChange]);

  const close = useCallback((restoreFocus = true) => {
    setOpenState(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, [setOpenState]);

  useOutsidePointer(open, [triggerRef, panelRef], () => close(false));

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const target = panel.querySelector('[data-autofocus]') || getFocusable(panel)[0] || panel;
    target.focus({ preventScroll: true });
  }, [open]);

  const triggerProps = {
    ref: triggerRef,
    'aria-haspopup': 'dialog',
    'aria-expanded': open,
    'aria-controls': open ? panelId : undefined,
    onClick: () => (open ? close(false) : setOpenState(true)),
  };

  return (
    <>
      {trigger(triggerProps, { open })}
      {open && typeof document !== 'undefined'
        ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            className={cx('popover', className)}
            data-side={position?.side ?? side}
            style={floatingStyle(position, width)}
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close(true);
              }
            }}
            onBlur={(event) => {
              const next = event.relatedTarget;
              if (!next) return;
              if (panelRef.current?.contains(next) || triggerRef.current?.contains(next)) return;
              close(false);
            }}
          >
            {typeof children === 'function' ? children({ close }) : children}
          </div>,
          document.body,
        )
        : null}
    </>
  );
}
