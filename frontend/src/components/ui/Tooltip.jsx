/**
 * Tooltip accesible para un único hijo (un elemento DOM o un componente con
 * forwardRef). Aparece tras 400 ms al pasar el ratón y al instante con foco de
 * teclado. Se renderiza en un portal con posición fija para que no lo recorten
 * los contenedores con `overflow` (tarjetas, paneles con scroll) ni lo escale
 * el zoom del lienzo; `data-side` indica el lado final tras voltearse.
 */

import {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { clampNumber, cx, isFocusVisible, mergeRefs } from './utils';

const GAP = 6;
const MARGIN = 8;

export function Tooltip({
  content,
  side = 'top',
  delay = 400,
  describe = true,
  disabled = false,
  children,
}) {
  const id = useId();
  const anchorRef = useRef(null);
  const tipRef = useRef(null);
  const timerRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState(null);

  const child = isValidElement(children) ? Children.only(children) : null;
  const childRef = child?.ref;
  const ref = useMemo(() => mergeRefs(childRef, anchorRef), [childRef]);

  const clearTimer = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = 0;
  };

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
    setPlacement(null);
  }, []);

  const show = useCallback((immediate) => {
    clearTimer();
    if (immediate) setOpen(true);
    else timerRef.current = window.setTimeout(() => setOpen(true), delay);
  }, [delay]);

  useEffect(() => clearTimer, []);

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = anchorRef.current;
    const tip = tipRef.current;
    if (!anchor || !tip || !anchor.isConnected) {
      hide();
      return;
    }
    const a = anchor.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let finalSide = side;
    if (side === 'top' && a.top - t.height - GAP < MARGIN) finalSide = 'bottom';
    else if (side === 'bottom' && a.bottom + t.height + GAP > vh - MARGIN) finalSide = 'top';
    else if (side === 'left' && a.left - t.width - GAP < MARGIN) finalSide = 'right';
    else if (side === 'right' && a.right + t.width + GAP > vw - MARGIN) finalSide = 'left';

    let top;
    let left;
    if (finalSide === 'top' || finalSide === 'bottom') {
      top = finalSide === 'top' ? a.top - t.height - GAP : a.bottom + GAP;
      left = a.left + a.width / 2 - t.width / 2;
    } else {
      top = a.top + a.height / 2 - t.height / 2;
      left = finalSide === 'left' ? a.left - t.width - GAP : a.right + GAP;
    }
    setPlacement({
      side: finalSide,
      top: clampNumber(top, MARGIN, Math.max(MARGIN, vh - t.height - MARGIN)),
      left: clampNumber(left, MARGIN, Math.max(MARGIN, vw - t.width - MARGIN)),
    });
  }, [open, side, content, hide]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') hide();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open, hide]);

  if (!child) return children ?? null;
  if (!content || disabled) return cloneElement(child, { ref });

  const props = child.props;
  const describedBy = describe && open ? cx(props['aria-describedby'], id) : props['aria-describedby'];

  return (
    <>
      {cloneElement(child, {
        ref,
        'aria-describedby': describedBy || undefined,
        onPointerEnter: (event) => {
          props.onPointerEnter?.(event);
          if (event.pointerType === 'mouse') show(false);
        },
        onPointerLeave: (event) => {
          props.onPointerLeave?.(event);
          hide();
        },
        onPointerDown: (event) => {
          props.onPointerDown?.(event);
          hide();
        },
        onFocus: (event) => {
          props.onFocus?.(event);
          if (isFocusVisible(event.currentTarget)) show(true);
        },
        onBlur: (event) => {
          props.onBlur?.(event);
          hide();
        },
      })}
      {open && typeof document !== 'undefined'
        ? createPortal(
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            className="tooltip"
            data-side={placement?.side ?? side}
            style={{
              top: placement?.top ?? -9999,
              left: placement?.left ?? -9999,
              visibility: placement ? 'visible' : 'hidden',
            }}
          >
            {content}
          </div>,
          document.body,
        )
        : null}
    </>
  );
}

export default Tooltip;
