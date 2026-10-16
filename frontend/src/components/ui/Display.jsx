/** Primitivos de presentación: Chip, Badge, Kbd, Avatar, ProgressBar, ProgressRing, EmptyState. */

import Icon from '../Icon';
import { cx } from './utils';

/* -------------------------------------------------------------------- chip */

/**
 * Chip de filtro o etiqueta.
 * - Con `onClick` es un botón conmutable (`aria-pressed` = `selected`).
 * - Con `removable` añade un botón × que llama a `onRemove`.
 * - `color` pinta un punto y tiñe el estado seleccionado (`--chip-color`).
 */
export function Chip({
  selected = false,
  onClick,
  color,
  children,
  icon,
  removable = false,
  onRemove,
  removeLabel,
  className,
  ...rest
}) {
  const style = color ? { '--chip-color': color } : undefined;
  const classes = cx(
    'chip',
    onClick && !removable && 'chip--button',
    selected && 'is-selected',
    color && 'has-color',
    removable && 'chip--removable',
    className,
  );
  const content = (
    <>
      {color ? <span className="chip-dot" aria-hidden="true" /> : null}
      {icon ? <Icon name={icon} size={12} /> : null}
      <span className="chip-label">{children}</span>
    </>
  );

  if (removable) {
    const text = typeof children === 'string' ? children : 'filtro';
    return (
      <span className={classes} style={style} {...rest}>
        {onClick ? (
          <button type="button" className="chip-main" aria-pressed={selected} onClick={onClick}>
            {content}
          </button>
        ) : content}
        <button
          type="button"
          className="chip-remove"
          aria-label={removeLabel ?? `Quitar ${text}`}
          onClick={onRemove}
        >
          <Icon name="close" size={12} />
        </button>
      </span>
    );
  }

  if (onClick) {
    return (
      <button type="button" className={classes} style={style} aria-pressed={selected} onClick={onClick} {...rest}>
        {content}
      </button>
    );
  }

  return (
    <span className={classes} style={style} {...rest}>
      {content}
    </span>
  );
}

/* ------------------------------------------------------------------- badge */

/** tone: 'neutral' | 'accent' | 'danger' | 'warning' | 'success' | 'info' */
export function Badge({ tone = 'neutral', icon, children, className, ...rest }) {
  return (
    <span className={cx('badge', `badge--${tone}`, className)} {...rest}>
      {icon ? <Icon name={icon} size={12} /> : null}
      {children}
    </span>
  );
}

/* --------------------------------------------------------------------- kbd */

export function Kbd({ children, className }) {
  return <kbd className={cx('kbd', className)}>{children}</kbd>;
}

/* ------------------------------------------------------------------ avatar */

const initialsOf = (name) => {
  const base = String(name ?? '').split('@')[0].trim();
  if (!base) return '?';
  const words = base.split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : base.slice(0, 2);
  return letters.toLocaleUpperCase('es');
};

export function Avatar({ name, size = 28, className, ...rest }) {
  return (
    <span
      className={cx('avatar', className)}
      style={{ '--avatar-size': `${size}px` }}
      aria-hidden={rest['aria-label'] ? undefined : true}
      {...rest}
    >
      {initialsOf(name)}
    </span>
  );
}

/* ---------------------------------------------------------------- progress */

const clampPercent = (value) => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

/**
 * Barra de progreso. `tone` es cualquier color CSS (por defecto el acento) y
 * se pasa como `--progress-color`. size: 'sm' (4px) | 'md' (6px).
 */
export function ProgressBar({ value, tone, label = 'Progreso', size = 'sm', className }) {
  const safe = clampPercent(value);
  return (
    <div
      className={cx('progress-bar', `progress-bar--${size}`, className)}
      role="progressbar"
      aria-valuenow={safe}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      style={tone ? { '--progress-color': tone } : undefined}
    >
      <span className="progress-fill" style={{ width: `${safe}%` }} />
    </div>
  );
}

/** Anillo de progreso en SVG. `children` se muestra centrado (p. ej. el %). */
export function ProgressRing({ value, size = 28, stroke = 3, tone, label = 'Progreso', className, children }) {
  const safe = clampPercent(value);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <span
      className={cx('progress-ring', className)}
      role="progressbar"
      aria-valuenow={safe}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      style={{ width: size, height: size, ...(tone ? { '--progress-color': tone } : {}) }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
        <circle className="progress-ring-track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        <circle
          className="progress-ring-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - safe / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children ? <span className="progress-ring-label">{children}</span> : null}
    </span>
  );
}

/* ------------------------------------------------------------- empty state */

/**
 * Estado vacío centrado: icono en círculo, título, texto y acción.
 * `compact` reduce espacios; `size="lg"` para el lienzo vacío.
 */
export function EmptyState({ icon = 'sparkle', title, children, action, compact = false, size = 'md', className }) {
  return (
    <div className={cx('empty-state', compact && 'empty-state--compact', size === 'lg' && 'empty-state--lg', className)}>
      {icon ? (
        <span className="empty-state-icon" aria-hidden="true">
          <Icon name={icon} size={20} />
        </span>
      ) : null}
      {title ? <p className="empty-state-title">{title}</p> : null}
      {children ? <div className="empty-state-body">{children}</div> : null}
      {action ? <div className="empty-state-actions">{action}</div> : null}
    </div>
  );
}

/** Alias histórico. */
export const EmptyHint = EmptyState;
