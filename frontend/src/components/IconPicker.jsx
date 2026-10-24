/**
 * Selector de icono de categoría: iconos de línea monocromos (Lucide).
 * La biblioteca completa (más de 2.000) se carga al abrir el panel; se puede
 * buscar en español, recorrer los grupos o explorarlos todos.
 */

import { useEffect, useMemo, useState } from 'react';

import Icon from './Icon';
import CategoryIcon, { IconSvg } from './CategoryIcon';
import { Popover, Spinner } from './ui';
import { ICON_GROUPS, allIconNames, iconFromLibrary, loadIconLibrary, searchIcons } from '../lib/icons';

const RECENT_KEY = 'kefai:recent-category-icons';
const PAGE = 160;

const readRecent = () => {
  try {
    const list = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string').slice(0, 24) : [];
  } catch {
    return [];
  }
};

const rememberRecent = (name) => {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([name, ...readRecent().filter((item) => item !== name)].slice(0, 24)));
  } catch {
    // Sin almacenamiento no hay recientes.
  }
};

function IconPanel({ value, color, onPick, onClear }) {
  const [library, setLibrary] = useState(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const recent = useMemo(readRecent, []);
  const [group, setGroup] = useState(recent.length ? 'recent' : ICON_GROUPS[0].label);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    let active = true;
    loadIconLibrary().then((icons) => active && setLibrary(icons)).catch(() => active && setFailed(true));
    return () => { active = false; };
  }, []);

  useEffect(() => setLimit(PAGE), [group, query]);

  const names = useMemo(() => {
    if (query.trim()) return searchIcons(library, query, 240);
    if (group === 'recent') return recent;
    if (group === 'all') return allIconNames(library);
    return ICON_GROUPS.find((item) => item.label === group)?.icons.map((icon) => icon.name) ?? [];
  }, [group, library, query, recent]);
  const visible = names.slice(0, limit).filter((name) => library?.[name]);

  const pick = (name) => {
    const icon = iconFromLibrary(library, name);
    if (!icon) return;
    rememberRecent(name);
    onPick(icon);
  };

  const caption = query.trim()
    ? `${names.length} resultado${names.length === 1 ? '' : 's'}`
    : group === 'recent' ? 'Recientes'
      : group === 'all' ? `Todos los iconos · ${names.length}` : group;

  return (
    <div className="icon-panel">
      <div className="icon-panel-head">
        <CategoryIcon icon={value || null} size={40} color={color} className="icon-panel-preview" />
        {value ? null : <span className="icon-panel-preview is-empty" aria-hidden="true"><Icon name="plus" size={16} /></span>}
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
      </div>

      {query.trim() ? null : (
        <div className="icon-panel-tabs" role="tablist" aria-label="Grupos de iconos">
          {recent.length ? (
            <button type="button" role="tab" aria-selected={group === 'recent'} className={group === 'recent' ? 'is-active' : undefined} onClick={() => setGroup('recent')} title="Recientes">
              <Icon name="clock" size={15} />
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
              {library ? <IconSvg node={library[item.icons[0].name]} size={16} /> : <span className="icon-panel-dot" />}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={group === 'all'} className={`icon-panel-all ${group === 'all' ? 'is-active' : ''}`} onClick={() => setGroup('all')}>
            Todos
          </button>
        </div>
      )}

      <p className="icon-panel-caption">{caption}</p>

      {failed ? (
        <p className="icon-panel-empty">No se pudieron cargar los iconos. Revisa tu conexión e inténtalo de nuevo.</p>
      ) : !library ? (
        <div className="icon-panel-loading"><Spinner size={14} /> Cargando iconos…</div>
      ) : visible.length ? (
        <div className="icon-panel-grid" role="listbox" aria-label="Iconos">
          {visible.map((name) => (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={value?.name === name}
              className={value?.name === name ? 'is-active' : undefined}
              onClick={() => pick(name)}
              title={name.replace(/([a-z])([A-Z])/g, '$1 $2')}
            >
              <IconSvg node={library[name]} size={20} />
            </button>
          ))}
          {names.length > limit ? (
            <button type="button" className="icon-panel-more" onClick={() => setLimit((current) => current + PAGE)}>
              Mostrar más
            </button>
          ) : null}
        </div>
      ) : (
        <p className="icon-panel-empty">
          {group === 'recent' ? 'Aún no has usado iconos.' : 'Sin resultados. Prueba con otra palabra o en «Todos».'}
        </p>
      )}

      {value ? (
        <button type="button" className="icon-panel-clear" onClick={onClear}>
          <Icon name="close" size={13} /> Quitar icono
        </button>
      ) : null}
    </div>
  );
}

function IconPicker({ value, color, onChange }) {
  return (
    <Popover
      label="Elegir icono"
      width={332}
      className="icon-popover"
      trigger={(props) => (
        <button {...props} type="button" className="icon-picker-trigger">
          {value ? (
            <CategoryIcon icon={value} size={32} color={color} />
          ) : (
            <span className="icon-picker-current is-empty" aria-hidden="true"><Icon name="plus" size={14} /></span>
          )}
          <span>{value ? 'Cambiar icono' : 'Añadir un icono'}</span>
          <Icon name="chevronDown" size={13} />
        </button>
      )}
    >
      {({ close }) => (
        <IconPanel
          value={value}
          color={color}
          onPick={(icon) => { onChange(icon); close(); }}
          onClear={() => { onChange(''); close(); }}
        />
      )}
    </Popover>
  );
}

export default IconPicker;
