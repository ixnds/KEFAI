/**
 * Barra superior: identidad del workspace, ruta de navegación, estado del
 * guardado y controles de vista. No crea contenido: eso vive en el panel
 * izquierdo (estructura) y en el lienzo (captura rápida).
 */

import BrandLogo from './BrandLogo';
import Icon from './Icon';
import { PomodoroClock } from './pomodoro/PomodoroPill';
import { IconButton, Kbd, LiveInput } from './ui';
import { modKeyLabel } from '../lib/copy';
import { formatRelativeTime } from '../lib/utils';

function SaveBadge({ save }) {
  const cloudLabels = {
    local: { label: 'Solo en este dispositivo', tone: 'idle', icon: 'cloudCheck' },
    'offline-local': { label: 'Copia local · Sin conexión', tone: 'error', icon: 'alert' },
    saved: { label: 'Sincronizado', tone: 'saved', icon: 'cloudCheck' },
    saving: { label: 'Sincronizando…', tone: 'saving', icon: 'cloudCheck' },
    offline: { label: 'Sin conexión · Guardado local', tone: 'error', icon: 'alert' },
    conflict: { label: 'Resolver cambios entre dispositivos', tone: 'error', icon: 'alert' },
  };
  const map = {
    idle: { label: 'Sin cambios', tone: 'idle', icon: 'cloudCheck' },
    saving: { label: 'Guardando…', tone: 'saving', icon: 'cloudCheck' },
    saved: { label: `Guardado ${formatRelativeTime(save.savedAt)}`, tone: 'saved', icon: 'cloudCheck' },
    error: { label: 'No se pudo guardar', tone: 'error', icon: 'alert' },
  };
  const current = save.status === 'error'
    ? map.error
    : cloudLabels[save.cloudStatus] ?? map[save.status] ?? map.idle;

  return (
    <div
      className={`save-badge tone-${current.tone}`}
      role="status"
      aria-live="polite"
      title={save.error || current.label}
    >
      <Icon name={current.icon} size={14} />
      <span>{current.label}</span>
    </div>
  );
}

function Breadcrumb({ path, onSelect }) {
  if (!path.length) {
    return <span className="breadcrumb-empty">Ninguna categoría seleccionada</span>;
  }

  const visible = path.length > 3 ? path.slice(-3) : path;

  return (
    <nav className="breadcrumb" aria-label="Ruta de la categoría activa">
      {path.length > 3 ? <span className="breadcrumb-ellipsis">…</span> : null}
      {visible.map((section, index) => (
        <span key={section.id} className="breadcrumb-item">
          {index > 0 || path.length > 3 ? <Icon name="chevronRight" size={12} /> : null}
          <button
            type="button"
            className={index === visible.length - 1 ? 'is-current' : ''}
            onClick={() => onSelect(section.id)}
          >
            {section.title}
          </button>
        </span>
      ))}
    </nav>
  );
}

function TopBar({
  workspaceName,
  onRenameWorkspace,
  path,
  onSelectSection,
  save,
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onFit,
  onFocusSelection,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenPalette,
  onOpenCommand,
  commandOpen = false,
  inBriefingOpen = false,
  onToggleInBriefing,
  sidebarOpen,
  inspectorOpen,
  onToggleSidebar,
  onToggleInspector,
  pomodoro,
  onOpenPomodoro,
}) {
  const modKey = modKeyLabel();
  return (
    <header className="topbar">
      <div className="topbar-group identity">
        <BrandLogo
          variant="mark"
          height={24}
          className="topbar-logo"
          reactive
          busy={save.status === 'saving' || save.cloudStatus === 'saving'}
        />
        <div className="identity-text">
          <LiveInput
            className="workspace-name"
            value={workspaceName}
            onCommit={onRenameWorkspace}
            aria-label="Nombre del espacio de trabajo"
            spellCheck={false}
          />
          <Breadcrumb path={path} onSelect={onSelectSection} />
        </div>
      </div>

      <div className="topbar-group center">
        <button type="button" className="palette-trigger" onClick={onOpenPalette}>
          <Icon name="search" size={15} />
          <span>Buscar categorías o tareas…</span>
          <span className="palette-trigger-keys">
            <Kbd>{modKey}</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
        {onOpenCommand ? (
          <button
            type="button"
            className={`topbar-jarvis ${commandOpen ? 'is-open' : ''}`}
            onClick={onOpenCommand}
            aria-label="Abrir KEFAI Command (Jarvis)"
            aria-expanded={commandOpen}
            title={`KEFAI Command (${modKey}+J)`}
          >
            <Icon name="sparkle" size={14} />
            <span className="topbar-jarvis-label">Jarvis</span>
            <span className="topbar-jarvis-kbd">{modKey}+J</span>
          </button>
        ) : null}
        {onToggleInBriefing ? (
          <button
            type="button"
            className={`topbar-inbriefing ${inBriefingOpen ? 'is-open' : ''}`}
            onClick={onToggleInBriefing}
            aria-label="Abrir inBriefing y Turnos KAB"
            aria-pressed={inBriefingOpen}
            title="inBriefing + Turnos KAB"
          >
            <Icon name="calendar" size={14} />
            <span>inBriefing</span>
          </button>
        ) : null}
      </div>

      <div className="topbar-group actions">
        <SaveBadge save={save} />

        {pomodoro ? (
          <button
            type="button"
            className={`topbar-pomodoro ${pomodoro.active ? "is-active" : ""} ${pomodoro.status === "paused" ? "is-paused" : ""}`}
            data-phase={pomodoro.phase}
            onClick={onOpenPomodoro}
            aria-label="Abrir el modo enfoque (Pomodoro)"
            title="Modo enfoque"
          >
            <Icon name="timer" size={16} />
            {pomodoro.active ? (
              <PomodoroClock pomodoro={pomodoro} />
            ) : (
              <span className="topbar-pomodoro-label">Enfoque</span>
            )}
          </button>
        ) : null}

        <div className="button-cluster">
          <IconButton icon="undo" label="Deshacer (Ctrl+Z)" onClick={onUndo} disabled={!canUndo} />
          <IconButton icon="redo" label="Rehacer (Ctrl+Shift+Z)" onClick={onRedo} disabled={!canRedo} />
        </div>

        <div className="button-cluster">
          <IconButton icon="zoomOut" label="Alejar (−)" onClick={onZoomOut} />
          <button type="button" className="zoom-readout" onClick={onZoomReset} title="Restablecer el zoom (0)">
            {Math.round(zoom * 100)}%
          </button>
          <IconButton icon="zoomIn" label="Acercar (+)" onClick={onZoomIn} />
          <IconButton icon="fit" label="Encajar todo (1)" onClick={onFit} />
          <IconButton icon="target" label="Centrar en la selección" onClick={onFocusSelection} />
        </div>

        <div className="button-cluster">
          <IconButton
            icon="panelLeft"
            label={sidebarOpen ? 'Ocultar la estructura' : 'Mostrar la estructura'}
            active={sidebarOpen}
            onClick={onToggleSidebar}
          />
          <IconButton
            icon="panelRight"
            label={inspectorOpen ? 'Ocultar el detalle' : 'Mostrar el detalle'}
            active={inspectorOpen}
            onClick={onToggleInspector}
          />
        </div>
      </div>
    </header>
  );
}

export default TopBar;
