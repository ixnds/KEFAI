/** Controles de formulario: Input, Textarea, Select, SearchInput, Field, Switch, Checkbox, SegmentedControl. */

import {
  cloneElement,
  forwardRef,
  isValidElement,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';

import Icon from '../Icon';
import { cx, mergeRefs } from './utils';

/* ------------------------------------------------------------------ inputs */

/** `size`: 'sm' | 'md' (por defecto) | 'lg'. Acepta todas las props de <input>. */
export const Input = forwardRef(function Input({ size = 'md', className, type = 'text', ...rest }, ref) {
  return (
    <input
      ref={ref}
      type={type}
      className={cx('control', size !== 'md' && `control--${size}`, className)}
      {...rest}
    />
  );
});

/**
 * Área de texto. Con `autosize` crece con el contenido entre `minRows` y
 * `maxRows` (si se indica).
 */
export const Textarea = forwardRef(function Textarea(
  { autosize = false, minRows = 3, maxRows, rows, className, onInput, ...rest },
  ref,
) {
  const innerRef = useRef(null);

  const resize = useCallback(() => {
    const element = innerRef.current;
    if (!autosize || !element) return;
    const styles = window.getComputedStyle(element);
    const px = (prop) => Number.parseFloat(styles[prop]) || 0;
    const lineHeight = px('lineHeight') || 20;
    const border = px('borderTopWidth') + px('borderBottomWidth');
    const chrome = px('paddingTop') + px('paddingBottom') + border;
    const min = minRows * lineHeight + chrome;
    const max = maxRows ? maxRows * lineHeight + chrome : Infinity;
    element.style.height = 'auto';
    // border-box: la altura incluye el borde, scrollHeight no.
    const next = Math.min(Math.max(element.scrollHeight + border, min), max);
    element.style.height = `${next}px`;
    element.style.overflowY = element.scrollHeight + border > next ? 'auto' : 'hidden';
  }, [autosize, minRows, maxRows]);

  useLayoutEffect(() => {
    resize();
  }, [resize, rest.value]);

  return (
    <textarea
      ref={mergeRefs(ref, innerRef)}
      rows={rows ?? minRows}
      className={cx('control', 'control--textarea', autosize && 'is-autosize', className)}
      onInput={(event) => {
        onInput?.(event);
        resize();
      }}
      {...rest}
    />
  );
});

/** <select> nativo con el estilo de `.control` y un chevron propio. */
export const Select = forwardRef(function Select(
  { size = 'md', className, wrapperClassName, children, ...rest },
  ref,
) {
  return (
    <span className={cx('select', wrapperClassName)}>
      <select
        ref={ref}
        className={cx('control', 'control--select', size !== 'md' && `control--${size}`, className)}
        {...rest}
      >
        {children}
      </select>
      <Icon name="chevronDown" size={14} className="select-chevron" />
    </span>
  );
});

/**
 * Campo de búsqueda con icono y botón para limpiar.
 * `onChange` recibe el texto (no el evento). `onClear` es opcional: si no se
 * pasa, limpiar llama a `onChange('')`.
 */
export function SearchInput({
  value,
  onChange,
  placeholder = 'Buscar…',
  onClear,
  inputRef,
  id,
  size = 'md',
  className,
  clearLabel = 'Borrar búsqueda',
  onKeyDown,
  ...rest
}) {
  const localRef = useRef(null);
  const hasValue = Boolean(value);

  const clear = () => {
    if (onClear) onClear();
    else onChange?.('');
    localRef.current?.focus();
  };

  return (
    <div className={cx('search-input', className)}>
      <Icon name="search" size={14} className="search-input-icon" />
      <input
        ref={mergeRefs(inputRef, localRef)}
        id={id}
        type="search"
        value={value ?? ''}
        placeholder={placeholder}
        className={cx('control', 'search-input-field', size !== 'md' && `control--${size}`)}
        autoComplete="off"
        spellCheck={false}
        {...rest}
        onChange={(event) => onChange?.(event.target.value)}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.key === 'Escape' && hasValue) {
            event.preventDefault();
            event.stopPropagation();
            clear();
          }
        }}
      />
      {hasValue ? (
        <button type="button" className="search-input-clear" aria-label={clearLabel} onClick={clear}>
          <Icon name="close" size={12} />
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------- field */

/**
 * Etiqueta + control + ayuda/error. El hijo (un único elemento) recibe `id`,
 * `aria-describedby` y `aria-invalid` automáticamente.
 */
export function Field({ label, hint, error, children, id, htmlFor, required = false, className }) {
  const autoId = useId();
  const childId = isValidElement(children) ? children.props.id : undefined;
  const controlId = childId ?? id ?? htmlFor ?? autoId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  const control = isValidElement(children)
    ? cloneElement(children, {
      id: controlId,
      'aria-describedby': cx(children.props['aria-describedby'], hintId, errorId) || undefined,
      'aria-invalid': error ? true : children.props['aria-invalid'],
    })
    : children;

  return (
    <div className={cx('field', error && 'is-invalid', className)}>
      {label ? (
        <label className="field-label" htmlFor={controlId}>
          {label}
          {required ? <span className="field-required" aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      {control}
      {hint ? <p id={hintId} className="field-hint">{hint}</p> : null}
      {error ? <p id={errorId} className="field-error">{error}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ toggles */

/** Interruptor (role="switch"). Toda la fila es el objetivo táctil. */
export function Switch({ checked, onChange, label, description, disabled = false, className, ...rest }) {
  const descriptionId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-describedby={description ? descriptionId : undefined}
      disabled={disabled}
      className={cx('switch', checked && 'is-on', className)}
      onClick={() => onChange?.(!checked)}
      {...rest}
    >
      {label || description ? (
        <span className="switch-text">
          {label ? <span className="switch-label">{label}</span> : null}
          {description ? <span id={descriptionId} className="switch-description">{description}</span> : null}
        </span>
      ) : null}
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </button>
  );
}

/**
 * Casilla (role="checkbox"). `round` para tareas. `onChange(nextChecked, event)`.
 * Sin `label`, pasa un `aria-label`.
 */
export function Checkbox({ checked, onChange, label, round = false, disabled = false, className, ...rest }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={Boolean(checked)}
      disabled={disabled}
      className={cx('checkbox', round && 'checkbox--round', checked && 'is-checked', className)}
      onClick={(event) => onChange?.(!checked, event)}
      {...rest}
    >
      <span className="checkbox-box" aria-hidden="true">
        <Icon name="check" size={12} strokeWidth={2.6} />
      </span>
      {label ? <span className="checkbox-label">{label}</span> : null}
    </button>
  );
}

/**
 * Grupo de opciones exclusivas (role="radiogroup") con navegación por flechas.
 * options: [{ id, label, icon, color, disabled, ariaLabel }]
 */
export function SegmentedControl({
  options,
  value,
  onChange,
  label,
  size = 'md',
  fullWidth = false,
  className,
}) {
  const refs = useRef([]);
  const selectedIndex = options.findIndex((option) => option.id === value);
  const focusIndex = selectedIndex >= 0 ? selectedIndex : options.findIndex((option) => !option.disabled);

  const select = (index) => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange?.(option.id);
    refs.current[index]?.focus();
  };

  const step = (from, direction) => {
    let index = from;
    for (let count = 0; count < options.length; count += 1) {
      index = (index + direction + options.length) % options.length;
      if (!options[index].disabled) return index;
    }
    return from;
  };

  const onKeyDown = (event, index) => {
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = step(index, 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = step(index, -1);
    else if (event.key === 'Home') next = step(-1, 1);
    else if (event.key === 'End') next = step(options.length, -1);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    select(next);
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx('segmented', size !== 'md' && `segmented--${size}`, fullWidth && 'segmented--full', className)}
    >
      {options.map((option, index) => {
        const selected = option.id === value;
        return (
          <button
            key={option.id}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.label ? undefined : option.ariaLabel}
            tabIndex={index === focusIndex ? 0 : -1}
            disabled={option.disabled}
            className={cx('segmented-option', selected && 'is-selected', option.color && 'has-color')}
            style={option.color ? { '--segment-color': option.color } : undefined}
            onClick={() => onChange?.(option.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.color ? <span className="segmented-dot" aria-hidden="true" /> : null}
            {option.icon ? <Icon name={option.icon} size={14} /> : null}
            {option.label ? <span className="segmented-label">{option.label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
