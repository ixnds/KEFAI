import { createElement, memo } from 'react';

/**
 * Icono de línea a partir de su trazo guardado ({ name, node }). Con `badge`
 * se dibuja sobre una placa del color de la categoría y el trazo se vuelve
 * blanco o negro según el contraste (ver styles/icons.css).
 */
export const IconSvg = memo(function IconSvg({ node, size = 16, strokeWidth = 2 }) {
  if (!node) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {node.map(([tag, attrs], index) => createElement(tag, { key: index, ...attrs }))}
    </svg>
  );
});

function CategoryIcon({ icon, size = 22, color, className = '' }) {
  if (!icon?.node) return null;
  return (
    <span
      className={`category-icon ${className}`.trim()}
      style={{ width: size, height: size, ...(color ? { '--icon-bg': color } : {}) }}
      title={icon.name}
      aria-hidden="true"
    >
      <IconSvg node={icon.node} size={Math.round(size * 0.62)} strokeWidth={2.2} />
    </span>
  );
}

export default memo(CategoryIcon);
