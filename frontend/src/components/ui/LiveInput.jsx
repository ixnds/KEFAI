/**
 * Input que se edita en caliente sin perder lo que escribe el usuario cuando
 * el valor del documento cambia desde fuera (deshacer, otra vista, etc.).
 *
 * - Enter (o Ctrl/⌘+Enter en textarea) confirma; Escape cancela y restaura.
 * - El borrador se lee de una ref, así el commit nunca usa un valor viejo.
 * - `allowEmpty` permite guardar '' (notas, descripciones).
 * - En textarea se comparan los valores recortados pero se guardan los saltos
 *   de línea internos (solo se quita el espacio final).
 * - Las teclas no se propagan para no disparar atajos globales.
 */

import { forwardRef, useEffect, useRef, useState } from 'react';

export const LiveInput = forwardRef(function LiveInput(
  {
    value,
    onCommit,
    as = 'input',
    selectOnFocus = false,
    allowEmpty = false,
    onFocus,
    onBlur,
    onKeyDown,
    onChange,
    ...rest
  },
  ref,
) {
  const [draft, setDraftState] = useState(value ?? '');
  const [editing, setEditing] = useState(false);
  const draftRef = useRef(value ?? '');
  const cancelledRef = useRef(false);
  const isTextarea = as === 'textarea';

  const setDraft = (next) => {
    draftRef.current = next;
    setDraftState(next);
  };

  useEffect(() => {
    if (!editing) {
      draftRef.current = value ?? '';
      setDraftState(value ?? '');
    }
  }, [value, editing]);

  const commit = () => {
    setEditing(false);
    const current = value ?? '';

    if (cancelledRef.current) {
      cancelledRef.current = false;
      setDraft(current);
      return;
    }

    const raw = draftRef.current ?? '';
    const trimmed = raw.trim();

    if (!trimmed) {
      if (allowEmpty && String(current).trim() !== '') onCommit?.('');
      else setDraft(current);
      return;
    }

    if (isTextarea) {
      if (trimmed !== String(current).trim()) onCommit?.(raw.replace(/\s+$/, ''));
      return;
    }

    if (trimmed !== current) onCommit?.(trimmed);
    else setDraft(current);
  };

  const Tag = as;

  return (
    <Tag
      ref={ref}
      {...rest}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
        onChange?.(event);
      }}
      onFocus={(event) => {
        cancelledRef.current = false;
        setEditing(true);
        if (selectOnFocus) event.target.select();
        onFocus?.(event);
      }}
      onBlur={(event) => {
        commit();
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.nativeEvent?.isComposing) {
          event.stopPropagation();
          return;
        }
        if (event.key === 'Enter' && (!isTextarea || event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelledRef.current = true;
          setDraft(value ?? '');
          event.currentTarget.blur();
        }
        event.stopPropagation();
      }}
    />
  );
});

export default LiveInput;
