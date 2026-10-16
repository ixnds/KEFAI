import { forwardRef } from 'react';

import Icon from '../Icon';
import { Spinner } from './Spinner';
import { Tooltip } from './Tooltip';
import { cx } from './utils';

const BUTTON_ICON_SIZE = { sm: 14, md: 16, lg: 16 };

/**
 * Botón con texto.
 * variant: 'secondary' | 'primary' | 'ghost' (por defecto, por compatibilidad)
 *          | 'danger' | 'danger-solid' | 'link'
 * size: 'sm' (28) | 'md' (32) | 'lg' (40)
 */
export const Button = forwardRef(function Button(
  {
    variant = 'ghost',
    size = 'md',
    icon,
    iconRight,
    loading = false,
    fullWidth = false,
    className,
    children,
    type = 'button',
    disabled,
    ...rest
  },
  ref,
) {
  const iconSize = BUTTON_ICON_SIZE[size] ?? 16;
  const hasLabel = children !== null && children !== undefined && children !== false && children !== '';

  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'btn',
        `btn--${variant}`,
        `btn--${size}`,
        fullWidth && 'btn--full',
        !hasLabel && 'btn--icon-only',
        loading && 'is-loading',
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={iconSize} /> : icon ? <Icon name={icon} size={iconSize} /> : null}
      {hasLabel ? <span className="btn-label">{children}</span> : null}
      {iconRight ? <Icon name={iconRight} size={iconSize} /> : null}
    </button>
  );
});

/**
 * Botón cuadrado de solo icono.
 * - `label` es obligatorio: se usa como `aria-label` y como tooltip.
 * - `size`: 'sm' (28) | 'md' (32) | 'lg' (40). Por compatibilidad, un número
 *   se interpreta como tamaño del icono (≤14 → botón 'sm').
 * - `pressed` (o su alias `active`) solo añade `aria-pressed` si es booleano.
 * - `tooltip`: true (usa `label`), un texto propio o false.
 */
export const IconButton = forwardRef(function IconButton(
  {
    icon,
    label,
    size = 'md',
    iconSize,
    tone = 'default',
    pressed,
    active,
    tooltip = true,
    tooltipSide = 'top',
    className,
    type = 'button',
    children,
    ...rest
  },
  ref,
) {
  let buttonSize = size;
  let glyph = iconSize;
  if (typeof size === 'number') {
    glyph = glyph ?? size;
    buttonSize = size <= 14 ? 'sm' : 'md';
  }
  glyph = glyph ?? (buttonSize === 'lg' ? 18 : 16);

  let pressedValue;
  if (typeof pressed === 'boolean') pressedValue = pressed;
  else if (typeof active === 'boolean') pressedValue = active;

  const button = (
    <button
      ref={ref}
      type={type}
      className={cx(
        'icon-button',
        `icon-button--${buttonSize}`,
        tone === 'danger' && 'icon-button--danger',
        className,
      )}
      aria-label={label}
      aria-pressed={pressedValue}
      {...rest}
    >
      <Icon name={icon} size={glyph} />
      {children}
    </button>
  );

  const tip = tooltip === true ? label : tooltip || null;
  if (!tip) return button;
  return (
    <Tooltip content={tip} side={tooltipSide} describe={tip !== label}>
      {button}
    </Tooltip>
  );
});
