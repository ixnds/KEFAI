/**
 * Selector de icono para una categoría: búsqueda en español, grupos, recientes
 * y un campo para pegar o escribir cualquier emoji (variedad ilimitada).
 */

import { useMemo, useState } from 'react';

import Icon from './Icon';
import { Popover } from './ui';
import { ICON_GROUPS, firstEmoji, searchIcons } from '../lib/icons';

const RECENT_KEY = 'kefai:recent-icons';

const readRecent = () => {
  try {
    const list = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string').slice(0, 16) : [];
  } catch {
    return [];
  }
};

const rememberRecent = (emoji) => {
  try {
    const next = [emoji, ...readRecent().filter((item) => item !== emoji)].slice(0, 16);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Sin almacenamiento, simplemente no hay recientes.
  }
};

function IconPanel({ value, onPick, onClear }) {
  const [query, setQuery] = useState('');
  const recent = useMemo(readRecent, []);
  const [group, setGroup] = useState(recent.length ? 'recent' : ICON_GROUPS[0].label);
  const [custom, setCustom] = useState('');

  const results = useMemo(() => searchIcons(query), [query]);
  const shown = query.trim()
    ? results
    : group === 'recent'
      ? recent.map((emoji) => ({ emoji, keywords: '' }))
      : ICON_GROUPS.find((item) => item.label === group)?.icons ?? [];
  // Si lo escrito en la búsqueda ya es un emoji, se ofrece tal cual.
  const typedEmoji = firstEmoji(query);

  const pick = (emoji) => {
    rememberRecent(emoji);
    onPick(emoji);
  };

  return (
    <div className="icon-panel">
      <div className="icon-panel-search">
        <Icon name="search" size={14} />
        <input
          data-autofocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar: libro, gimnasio, viaje…"
          aria-label="Buscar icono"
        />
      </div>

      {query.trim() ? null : (
        <div className="icon-panel-tabs" role="tablist" aria-label="Grupos de iconos">
          {recent.length ? (
            <button
              type="button"
              role="tab"
              aria-selected={group === 'recent'}
              className={group === 'recent' ? 'is-active' : undefined}
              onClick={() => setGroup('recent')}
              title="Recientes"
            >
              <Icon name="clock" size={14} />
            </button>
          ) : null}
          {ICON_GROUPS.map((item) => (
            <button
              key={item.label}
              type="button"
              role="tab"
              aria-selected={group === item.label}
              className={group === item.label ? 'is-active' : undefined}
              onClick={() => setGroup(item.label)}
              title={item.label}
            >
              {item.icons[0].emoji}
            </button>
          ))}
        </div>
      )}

      <p className="icon-panel-caption">
        {query.trim()
          ? (shown.length ? `${shown.length} resultados` : 'Sin resultados en el catálogo')
          : group === 'recent' ? 'Recientes' : group}
      </p>

      <div className="icon-panel-grid" role="listbox" aria-label="Iconos">
        {typedEmoji && !shown.some((icon) => icon.emoji === typedEmoji) ? (
          <button type="button" role="option" aria-selected={false} onClick={() => pick(typedEmoji)} title="Usar este emoji">
            {typedEmoji}
          </button>
        ) : null}
        {shown.map((icon) => (
          <button
            key={icon.emoji}
            type="button"
            role="option"
            aria-selected={value === icon.emoji}
            className={value === icon.emoji ? 'is-active' : undefined}
            onClick={() => pick(icon.emoji)}
            title={icon.keywords}
          >
            {icon.emoji}
          </button>
        ))}
      </div>

      <form
        className="icon-panel-custom"
        onSubmit={(event) => {
          event.preventDefault();
          const emoji = firstEmoji(custom);
          if (emoji) pick(emoji);
        }}
      >
        <label htmlFor="icon-custom-input">¿No está? Pega o escribe cualquier emoji</label>
        <div>
          <input
            id="icon-custom-input"
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            placeholder="😀"
            aria-label="Emoji personalizado"
          />
          <button type="submit" disabled={!firstEmoji(custom)}>Usar</button>
        </div>
      </form>

      {value ? (
        <button type="button" className="icon-panel-clear" onClick={onClear}>
          <Icon name="close" size={13} /> Quitar icono
        </button>
      ) : null}
    </div>
  );
}

function IconPicker({ value, onChange }) {
  return (
    <Popover
      label="Elegir icono"
      width={318}
      className="icon-popover"
      trigger={(props) => (
        <button {...props} type="button" className="icon-picker-trigger">
          <span className={`icon-picker-current ${value ? '' : 'is-empty'}`} aria-hidden="true">
            {value || <Icon name="plus" size={14} />}
          </span>
          <span>{value ? 'Cambiar icono' : 'Añadir un icono'}</span>
          <Icon name="chevronDown" size={13} />
        </button>
      )}
    >
      {({ close }) => (
        <IconPanel
          value={value}
          onPick={(emoji) => { onChange(emoji); close(); }}
          onClear={() => { onChange(''); close(); }}
        />
      )}
    </Popover>
  );
}

export default IconPicker;
