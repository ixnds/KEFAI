/**
 * Zona de avisos. Recibe el estado de `useToasts()`:
 *   const { toasts, dismiss, pause, resume } = useToasts();
 *   <ToastViewport toasts={toasts} onDismiss={dismiss} onPause={pause} onResume={resume} />
 *
 * Abajo a la derecha en escritorio; abajo al centro, sobre la navegación
 * móvil, en pantallas pequeñas. Se renderiza en <body> con
 * `data-inert-exempt` para seguir siendo usable con un diálogo abierto.
 */

import { createPortal } from 'react-dom';

import Icon from '../Icon';
import { Button, IconButton } from './Button';
import { cx } from './utils';

const TONE_ICONS = {
  info: 'info',
  success: 'checkCircle',
  warning: 'alert',
  error: 'xCircle',
};

function ToastItem({ toast, onDismiss, onPause, onResume }) {
  const tone = TONE_ICONS[toast.tone] ? toast.tone : 'info';
  const urgent = tone === 'warning' || tone === 'error';

  return (
    <div
      className={cx('toast', `toast--${tone}`)}
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
      onMouseEnter={() => onPause?.(toast.id)}
      onMouseLeave={() => onResume?.(toast.id)}
      onFocus={() => onPause?.(toast.id)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onResume?.(toast.id);
      }}
    >
      <Icon name={TONE_ICONS[tone]} size={16} className="toast-icon" />
      <p className="toast-message">{toast.message}</p>
      {toast.action ? (
        <Button
          variant="link"
          size="sm"
          className="toast-action"
          onClick={() => {
            toast.action.onClick?.();
            onDismiss?.(toast.id);
          }}
        >
          {toast.action.label}
        </Button>
      ) : null}
      <IconButton
        icon="close"
        label="Descartar aviso"
        size="sm"
        iconSize={14}
        tooltip={false}
        className="toast-close"
        onClick={() => onDismiss?.(toast.id)}
      />
    </div>
  );
}

export function ToastViewport({ toasts = [], onDismiss, onPause, onResume }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <section className="toast-viewport" aria-label="Avisos" data-inert-exempt="">
      {toasts.slice(-4).map((toast) => (
        <ToastItem
          key={toast.id}
          toast={toast}
          onDismiss={onDismiss}
          onPause={onPause}
          onResume={onResume}
        />
      ))}
    </section>,
    document.body,
  );
}

export default ToastViewport;
