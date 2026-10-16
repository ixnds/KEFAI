/**
 * Diálogo modal accesible.
 *
 * - Se renderiza en un portal en <body>; el resto de hijos de <body> (incluido
 *   #root) se marca `inert` mientras está abierto (salvo `[data-inert-exempt]`,
 *   p. ej. los avisos).
 * - Guarda el foco previo, enfoca `initialFocusRef`, `[data-autofocus]` o el
 *   primer control del cuerpo, atrapa Tab/Shift+Tab y devuelve el foco al cerrar.
 * - Escape cierra (sin propagar); pulsar en el fondo cierra si `closeOnBackdrop`.
 * - `isModalOpen()` indica si hay algún diálogo abierto (para atajos globales).
 * - Por debajo de 520px se muestra como hoja inferior.
 */

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Button, IconButton } from './Button';
import { cx, getFocusable } from './utils';

let openCount = 0;

/** `true` mientras haya al menos un Dialog abierto. */
export const isModalOpen = () => openCount > 0;

export function Dialog({
  open,
  onClose,
  title,
  description,
  size = 'sm',
  children,
  footer,
  initialFocusRef,
  closeOnBackdrop = true,
  variant = 'default',
  hideClose = false,
  ariaLabel,
  className,
  bodyClassName,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [container] = useState(() => (typeof document === 'undefined' ? null : document.createElement('div')));

  useLayoutEffect(() => {
    if (!open || !container) return undefined;

    container.className = 'dialog-portal';
    document.body.appendChild(container);
    const previous = document.activeElement;
    openCount += 1;

    const inerted = [];
    [...document.body.children].forEach((element) => {
      if (
        element === container ||
        element.tagName === 'SCRIPT' ||
        element.hasAttribute('inert') ||
        element.hasAttribute('data-inert-exempt')
      ) return;
      element.setAttribute('inert', '');
      inerted.push(element);
    });

    const panel = panelRef.current;
    const body = panel?.querySelector('.dialog-body');
    const footerElement = panel?.querySelector('.dialog-footer');
    const target =
      initialFocusRef?.current ||
      panel?.querySelector('[data-autofocus]') ||
      getFocusable(body)[0] ||
      getFocusable(footerElement)[0] ||
      panel;
    target?.focus({ preventScroll: true });

    return () => {
      openCount = Math.max(0, openCount - 1);
      inerted.forEach((element) => element.removeAttribute('inert'));
      container.remove();
      if (previous && previous.isConnected && typeof previous.focus === 'function') {
        previous.focus({ preventScroll: true });
      }
    };
    // initialFocusRef solo importa al abrir.
  }, [open, container]);

  if (!open || !container) return null;

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current?.();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    const focusable = getFocusable(panel);
    if (!focusable.length) {
      event.preventDefault();
      panel?.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel || !panel.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };

  const showHeader = Boolean(title || description || !hideClose);

  return createPortal(
    <div
      className="dialog-backdrop"
      data-variant={variant}
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onCloseRef.current?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cx('dialog', `dialog--${size}`, variant !== 'default' && `dialog--${variant}`, className)}
        onKeyDown={onKeyDown}
      >
        {showHeader ? (
          <header className="dialog-header">
            <div className="dialog-heading">
              {title ? <h2 id={titleId} className="dialog-title">{title}</h2> : null}
              {description ? <p id={descriptionId} className="dialog-description">{description}</p> : null}
            </div>
            {hideClose ? null : (
              <IconButton
                icon="close"
                label="Cerrar"
                size="sm"
                tooltip={false}
                className="dialog-close"
                onClick={() => onCloseRef.current?.()}
              />
            )}
          </header>
        ) : null}
        <div className={cx('dialog-body', bodyClassName)}>{children}</div>
        {footer ? <footer className="dialog-footer">{footer}</footer> : null}
      </div>
    </div>,
    container,
  );
}

/**
 * Confirmación con dos (o tres) acciones.
 * tone: 'default' | 'danger' (en 'danger' el foco inicial va a Cancelar).
 * secondaryAction: { label, onClick, tone? }
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'default',
  secondaryAction,
  onConfirm,
  onCancel,
  busy = false,
}) {
  const confirmRef = useRef(null);
  const cancelRef = useRef(null);

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      variant="confirm"
      initialFocusRef={tone === 'danger' ? cancelRef : confirmRef}
      footer={(
        <>
          {secondaryAction ? (
            <Button
              variant={secondaryAction.tone === 'danger' ? 'danger' : 'secondary'}
              className="dialog-footer-start"
              onClick={secondaryAction.onClick}
              disabled={busy}
            >
              {secondaryAction.label}
            </Button>
          ) : null}
          <Button ref={cancelRef} variant="ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            ref={confirmRef}
            variant={tone === 'danger' ? 'danger-solid' : 'primary'}
            onClick={onConfirm}
            loading={busy}
          >
            {confirmLabel}
          </Button>
        </>
      )}
    >
      {typeof body === 'string' ? <p className="dialog-text">{body}</p> : body}
    </Dialog>
  );
}
