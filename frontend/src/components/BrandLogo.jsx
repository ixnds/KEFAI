/**
 * Logo de KEFAI. El SVG se usa como máscara, así que el color sale de CSS
 * (`--logo-color`, terracota de marca por defecto) y no del tema del usuario.
 *
 * variant: `mark` (isotipo), `horizontal` (isotipo + nombre) o `wordmark` (nombre).
 * reactive: el isotipo reacciona a la app (salta al completar, corre al sincronizar
 * mientras `busy`, y saluda al pasar el cursor).
 */

import { useEffect, useRef } from 'react';

import { onBrandPulse, playBrandMove } from '../lib/celebrate';

const VARIANTS = {
  mark: { file: 'kefai-mark.svg', ratio: 623 / 481 },
  horizontal: { file: 'kefai-horizontal.svg', ratio: 1317 / 383 },
  wordmark: { file: 'kefai-wordmark.svg', ratio: 843 / 383 },
};

function BrandLogo({ variant = 'mark', height = 24, label, className = '', reactive = false, busy = false }) {
  const ref = useRef(null);
  const { file, ratio } = VARIANTS[variant] ?? VARIANTS.mark;

  useEffect(() => (reactive ? onBrandPulse((kind) => playBrandMove(ref.current, kind)) : undefined), [reactive]);

  useEffect(() => {
    if (reactive && busy) playBrandMove(ref.current, 'run');
  }, [reactive, busy]);

  return (
    <span
      ref={ref}
      className={`brand-logo brand-logo--${variant} ${reactive ? 'is-reactive' : ''} ${className}`.trim()}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      onPointerEnter={reactive ? () => playBrandMove(ref.current, 'hop') : undefined}
      style={{
        width: Math.round(height * ratio),
        height,
        '--logo-src': `url("${import.meta.env.BASE_URL}brand/${file}")`,
      }}
    />
  );
}

export default BrandLogo;
