/**
 * Logo de KEFAI. El SVG se usa como máscara, así que el color sale de CSS
 * (`--logo-color`, terracota de marca por defecto) y no del tema del usuario.
 *
 * variant: `mark` (isotipo), `horizontal` (isotipo + nombre) o `wordmark` (nombre).
 */

const VARIANTS = {
  mark: { file: 'kefai-mark.svg', ratio: 623 / 481 },
  horizontal: { file: 'kefai-horizontal.svg', ratio: 1317 / 383 },
  wordmark: { file: 'kefai-wordmark.svg', ratio: 843 / 383 },
};

function BrandLogo({ variant = 'mark', height = 24, label, className = '' }) {
  const { file, ratio } = VARIANTS[variant] ?? VARIANTS.mark;
  return (
    <span
      className={`brand-logo brand-logo--${variant} ${className}`.trim()}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      style={{
        width: Math.round(height * ratio),
        height,
        '--logo-src': `url("${import.meta.env.BASE_URL}brand/${file}")`,
      }}
    />
  );
}

export default BrandLogo;
