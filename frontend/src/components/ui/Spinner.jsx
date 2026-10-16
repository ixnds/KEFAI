import { cx } from './utils';

/** Indicador de carga circular (CSS). Se detiene con movimiento reducido. */
export function Spinner({ size = 16, label, className }) {
  return (
    <span
      className={cx('spinner', className)}
      style={{ '--spinner-size': `${size}px` }}
      role={label ? 'status' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    />
  );
}

export default Spinner;
