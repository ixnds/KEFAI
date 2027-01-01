import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import Canvas from './components/Canvas';
import BrandLogo from './components/BrandLogo';
import Icon from './components/Icon';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import { Button, IconButton, LiveInput, Menu, ProgressBar, Switch, ToastViewport } from './components/ui';
import { useToasts } from './state/useToasts';
import { AccountSection, CloudHistory } from './components/settings/AccountSettings';
import PomodoroPill, { PomodoroClock } from './components/pomodoro/PomodoroPill';
import FocusCard from './components/pomodoro/FocusCard';
import IconPicker from './components/IconPicker';
import CategoryIcon from './components/CategoryIcon';
import { applyRollovers, periodNoun } from './lib/behavior';
import { buildAccentMap } from './lib/palette';
import { celebrateTask, motionAllowed } from './lib/celebrate';
import { formatMinutes, recordFocusSession } from './lib/pomodoro';
import { usePomodoro } from './state/usePomodoro';
import AuthGate from './components/AuthGate';

// Lazy-loaded secondary panels & modals: faster initial load while keeping all animations intact.
const QuickAddShortcut = lazy(() => import('./components/settings/QuickAddShortcut'));
const PomodoroPanel = lazy(() => import('./components/pomodoro/PomodoroPanel'));
const BehaviorEditor = lazy(() => import('./components/BehaviorEditor'));
const ShoppingMode = lazy(() => import('./components/ShoppingMode'));
const CommandPalette = lazy(() => import('./components/jarvis/CommandPalette'));
const InBriefingView = lazy(() => import('./components/inbriefing/InBriefingView'));
import { isFiltersActive, matchedSectionIds } from './lib/filtering';
import { PRIORITIES, SECTION_COLORS, STATUSES, THEME_PRESETS } from './lib/constants';
import { COPY, SECTION_COLOR_NAMES } from './lib/copy';
import { createSampleDocument } from './lib/document';
import { exportDocument, readDocumentFile } from './lib/storage';
import { isMonthId, monthLabel, nextMonthId } from './lib/months';
import {
  childSections,
  getSection,
  getTask,
  buildTreeIndex,
  sectionPath,
  sectionTasks,
  workspaceStats,
} from './lib/tree';
import { useAppearance } from './state/useAppearance';
import { useWorkspace } from './state/useWorkspace';

const OWNER_EMAILS = new Set(['makowbrao@gmail.com', 'tomasriveroscc@gmail.com']);
const isOwnerUser = (account) => Boolean(
  account && (
    OWNER_EMAILS.has(String(account.email || '').trim().toLowerCase())
    || ['tomas', 'sai1ss'].includes(String(account.username || '').trim().toLowerCase())
  ),
);

class ViewErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('[kefai] Error renderizando vista:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            gridColumn: '1 / -1',
            display: 'grid',
            placeContent: 'center',
            gap: 12,
            padding: 28,
            textAlign: 'center',
            color: 'var(--text-primary)',
          }}
        >
          <strong style={{ fontSize: 16 }}>No se pudo cargar esta vista</strong>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', maxWidth: 360 }}>
            Puede deberse a una actualización reciente de KEFAI. Recarga para ver la versión más nueva.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button variant="primary" size="sm" onClick={() => window.location.reload()}>
              Recargar KEFAI
            </Button>
            {this.props.onFallback ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  this.setState({ hasError: false });
                  this.props.onFallback();
                }}
              >
                Abrir Tablero
              </Button>
            ) : null}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function NoteInput({ label, value, onCommit }) {
  return (
    <label className="inspector-field">
      <span>{label}</span>
      <LiveInput
        as="textarea"
        className="inspector-textarea"
        value={value}
        onCommit={onCommit}
        allowEmpty
        rows={4}
        placeholder="Añade contexto, ideas o notas…"
      />
    </label>
  );
}

function WorkspaceSettings({ doc, dispatch, onClose, account, onLogout, onRestored, notify }) {
  const patchSettings = (patch) => dispatch({ type: 'settings/patch', payload: patch });
  const patchTheme = (patch) =>
    patchSettings({ theme: { ...doc.settings.theme, ...patch } });
  // Elegir una paleta la revela en círculo desde la muestra pulsada (View Transitions).
  const pickPreset = (preset, event) => {
    const { primary, secondary, tertiary, surface } = preset;
    const apply = () => patchTheme({ primary, secondary, tertiary, surface });
    if (!document.startViewTransition || !motionAllowed()) {
      apply();
      return;
    }
    const root = document.documentElement;
    const rect = event.currentTarget.getBoundingClientRect();
    root.style.setProperty('--reveal-x', `${rect.left + rect.width / 2}px`);
    root.style.setProperty('--reveal-y', `${rect.top + rect.height / 2}px`);
    root.classList.add('is-theme-reveal');
    document.startViewTransition(() => flushSync(apply)).finished
      .finally(() => root.classList.remove('is-theme-reveal'));
  };

  return (
    <div className="settings-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="workspace-settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="settings-dialog-heading">
          <div>
            <span className="panel-kicker">Personalización</span>
            <h2 id="workspace-settings-title">Tu espacio, tu estilo</h2>
            <p>Estos ajustes se guardan con tu cuenta y te acompañan en tus dispositivos.</p>
          </div>
          <IconButton icon="close" label="Cerrar personalización" onClick={onClose} />
        </header>

        <div className="settings-section">
          <h3>Paletas de color</h3>
          <div className="theme-preset-grid">
            {THEME_PRESETS.map((preset) => {
              const selected =
                doc.settings.theme.primary === preset.primary && doc.settings.theme.surface === preset.surface;
              return (
                <button
                  key={preset.name}
                  type="button"
                  className={`theme-preset ${selected ? 'is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={(event) => pickPreset(preset, event)}
                >
                  <span
                    className="theme-preset-colors"
                    style={{
                      background: preset.surface,
                      '--preset-a': preset.primary,
                      '--preset-b': preset.secondary,
                      '--preset-c': preset.tertiary,
                    }}
                  >
                    <i />
                  </span>
                  <span className="theme-preset-name">
                    {preset.name.startsWith('KEFAI') ? <BrandLogo variant="mark" height={13} /> : null}
                    {preset.name}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="settings-color-row">
            <label>
              <span>Principal</span>
              <input
                type="color"
                value={doc.settings.theme.primary}
                onChange={(event) => patchTheme({ primary: event.target.value })}
                aria-label="Color principal del workspace"
              />
            </label>
            <label>
              <span>Secundario (análogo)</span>
              <input
                type="color"
                value={doc.settings.theme.secondary}
                onChange={(event) => patchTheme({ secondary: event.target.value })}
                aria-label="Color complementario del workspace"
              />
            </label>
            <label>
              <span>Acento (complementario)</span>
              <input
                type="color"
                value={doc.settings.theme.tertiary}
                onChange={(event) => patchTheme({ tertiary: event.target.value })}
                aria-label="Tercer color del degradado"
              />
            </label>
          </div>
          <p className="settings-color-hint">Cada tema sigue el círculo cromático: el principal guía botones y selección; el análogo, a su lado en el círculo, apoya sin competir; el complementario, en el lado opuesto, solo destaca lo importante. Elige «KEFAI Noche» o «Noche» para un fondo oscuro.</p>
        </div>

        <div className="settings-section">
          <h3>Cómo se ve el lienzo</h3>
          <Switch
            className="settings-switch"
            label="Cuadrícula sutil"
            description="Ayuda a orientarte en el lienzo."
            checked={doc.settings.showGrid}
            onChange={(value) => patchSettings({ showGrid: value })}
          />
          <Switch
            className="settings-switch"
            label="Mostrar tareas completadas"
            description="Conserva visibles las tareas finalizadas en las tarjetas."
            checked={doc.settings.showCompletedOnCanvas}
            onChange={(value) => patchSettings({ showCompletedOnCanvas: value })}
          />
          <Switch
            className="settings-switch"
            label="Reducir movimiento"
            description="Desactiva las animaciones y el fondo en movimiento."
            checked={doc.settings.reduceMotion}
            onChange={(value) => patchSettings({ reduceMotion: value })}
          />
        </div>

        {account ? (
          <>
            <Suspense fallback={null}>
              <QuickAddShortcut notify={notify} />
            </Suspense>
            <CloudHistory onRestored={onRestored} notify={notify} />
            <AccountSection account={account} onLogout={onLogout} notify={notify} />
          </>
        ) : (
          <div className="settings-section">
            <h3>Copias de seguridad</h3>
            <p className="settings-section-intro">
              Estás trabajando solo en este dispositivo. Conecta una cuenta para guardar tu progreso en la nube, con
              historial de versiones y acceso desde el celular o la computadora. Mientras tanto, usa «Exportar» para
              descargar un respaldo.
            </p>
          </div>
        )}
        <footer className="settings-dialog-footer">
          <span>Las categorías nuevas reciben colores distintos automáticamente.</span>
          <Button variant="primary" onClick={onClose}>Listo</Button>
        </footer>
      </section>
    </div>
  );
}

function Inspector({
  doc,
  section,
  task,
  dispatch,
  onSelectSection,
  onSelectTask,
  onCreateChild,
  onCreateTask,
  onDeleteSection,
  onDeleteTask,
  onOpenShopping,
}) {
  const [draftTask, setDraftTask] = useState('');
  const [showTrash, setShowTrash] = useState(false);
  const treeIndex = useMemo(() => buildTreeIndex(doc.sections, doc.tasks), [doc.sections, doc.tasks]);
  const stats = section ? treeIndex.stats.get(section.id) : null;
  const children = section ? treeIndex.childrenByParent.get(section.id) ?? [] : [];
  const accents = useMemo(() => buildAccentMap(doc.sections), [doc.sections]);
  const rootOfSection = section?.parentId ? sectionPath(doc.sections, section.id)[0] : null;
  const ownTasks = section ? sectionTasks(doc.tasks, section.id) : [];
  const taskTags = task?.tags.join(', ') ?? '';

  const submitTask = (event) => {
    event.preventDefault();
    const title = draftTask.trim();
    if (!title || !section) return;
    onCreateTask(section.id, title);
    setDraftTask('');
  };

  const updateTask = (patch) => {
    if (task) dispatch({ type: 'task/update', payload: { id: task.id, patch } });
  };

  return (
    <aside className="inspector">
      {task ? (
        <>
          <div className="inspector-heading">
            <div>
              <span className="panel-kicker">Tarea</span>
              <h2>Detalles</h2>
            </div>
            <IconButton
              icon="trash"
              tone="danger"
              label="Enviar tarea a la papelera"
              onClick={() => onDeleteTask(task.id)}
            />
          </div>
          <label className="inspector-field">
            <span>Nombre</span>
            <LiveInput
              className="inspector-title-input"
              value={task.title}
              onCommit={(title) => updateTask({ title })}
              aria-label="Nombre de la tarea"
            />
          </label>
          <div className="inspector-field-pair">
            <label className="inspector-field">
              <span>Estado</span>
              <select
                value={task.status}
                onChange={(event) => updateTask({ status: event.target.value })}
              >
                {STATUSES.map((status) => (
                  <option key={status.id} value={status.id}>{status.label}</option>
                ))}
              </select>
            </label>
            <label className="inspector-field">
              <span>Prioridad</span>
              <select
                value={task.priority}
                onChange={(event) => updateTask({ priority: event.target.value })}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority.id} value={priority.id}>{priority.label}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="inspector-field">
            <span>Fecha límite</span>
            <input
              type="date"
              value={task.due ?? ''}
              onChange={(event) => updateTask({ due: event.target.value || null })}
            />
          </label>
          <NoteInput
            label="Notas"
            value={task.notes}
            onCommit={(notes) => updateTask({ notes })}
          />
          <label className="inspector-field">
            <span>Etiquetas · separadas por coma</span>
            <LiveInput
              className="inspector-title-input"
              value={taskTags}
              onCommit={(value) =>
                updateTask({
                  tags: value.split(',').map((tag) => tag.trim()).filter(Boolean),
                })
              }
              aria-label="Etiquetas de la tarea"
              placeholder="diseño, urgente…"
            />
          </label>
          <button
            type="button"
            className={`urgent-toggle ${task.urgent ? 'is-active' : ''}`}
            aria-pressed={task.urgent}
            onClick={() => updateTask({ urgent: !task.urgent })}
          >
            <Icon name="bolt" size={15} />
            {task.urgent ? 'Marcar como no urgente' : 'Marcar como urgente'}
          </button>
          {section ? (
            <button
              type="button"
              className="inspector-context"
              onClick={() => onSelectSection(section.id)}
            >
              <Icon name="folder" size={14} />
              <span>{section.title}</span>
              <Icon name="chevronRight" size={13} />
            </button>
          ) : null}
        </>
      ) : section ? (
        <>
          <div className="inspector-heading">
            <div>
              <span className="panel-kicker">
                {section.parentId ? 'Subcategoría' : 'Categoría'}
              </span>
              <h2>Detalles</h2>
            </div>
            <IconButton
              icon="trash"
              tone="danger"
              label={section.parentId ? 'Enviar subcategoría a la papelera' : 'Enviar categoría a la papelera'}
              onClick={() => onDeleteSection(section.id)}
            />
          </div>
          <label className="inspector-field">
            <span>Nombre</span>
            <LiveInput
              className="inspector-title-input"
              value={section.title}
              onCommit={(title) =>
                dispatch({ type: 'section/update', payload: { id: section.id, patch: { title } } })
              }
              aria-label="Nombre de la categoría"
            />
          </label>
          <div className="inspector-field">
            <span>Icono</span>
            <IconPicker
              value={section.icon || ''}
              color={accents.get(section.id)}
              onChange={(icon) => dispatch({ type: 'section/update', payload: { id: section.id, patch: { icon } } })}
            />
          </div>
          <div className="inspector-field">
            <span>{section.parentId ? 'Color de subcategoría' : 'Color de categoría'}</span>
            {rootOfSection ? (
              // Por defecto un tono de la familia; también se le puede dar un color propio.
              <button
                type="button"
                className={`inspector-family-tone ${section.ownColor ? '' : 'is-selected'}`}
                aria-pressed={!section.ownColor}
                onClick={() =>
                  dispatch({ type: 'section/update', payload: { id: section.id, patch: { ownColor: false } } })
                }
              >
                <span
                  className="inspector-tone-swatch"
                  style={{ background: section.ownColor ? accents.get(section.parentId) : accents.get(section.id) }}
                />
                <span>Tono de la familia <strong>{rootOfSection.title}</strong></span>
                {section.ownColor ? null : <Icon name="check" size={13} />}
              </button>
            ) : null}
            <div className="inspector-color-picker" role="group" aria-label="Color de la categoría">
              {SECTION_COLORS.map((color, index) => {
                const value = color || doc.settings.theme.primary;
                const selected = section.parentId
                  ? Boolean(section.ownColor) && section.color === value
                  : (section.color || '') === color;
                return (
                  <button
                    key={color || 'theme'}
                    type="button"
                    className={selected ? 'is-selected' : ''}
                    style={{ '--swatch': value }}
                    aria-label={SECTION_COLOR_NAMES[index] ?? `Color ${index}`}
                    aria-pressed={selected}
                    onClick={() =>
                      dispatch({
                        type: 'section/update',
                        payload: {
                          id: section.id,
                          patch: section.parentId ? { color: value, ownColor: true } : { color },
                        },
                      })
                    }
                  />
                );
              })}
            </div>
            <label className="custom-section-color">
              <span>Color personalizado</span>
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(section.color) ? section.color : doc.settings.theme.primary}
                onChange={(event) =>
                  dispatch({
                    type: 'section/update',
                    payload: {
                      id: section.id,
                      patch: section.parentId
                        ? { color: event.target.value, ownColor: true }
                        : { color: event.target.value },
                    },
                  })
                }
                aria-label={`Color personalizado para ${section.title}`}
              />
            </label>
          </div>
          <Suspense fallback={null}>
            <BehaviorEditor
              section={section}
              tasks={ownTasks}
              aisles={children.map((child) => child.title)}
              onAddAisle={(title) => dispatch({ type: 'section/create', payload: { parentId: section.id, title, select: false } })}
              onOpenShopping={() => onOpenShopping?.(section.id)}
              onChange={(behavior) => dispatch({ type: 'section/behavior', payload: { id: section.id, behavior } })}
              onResetNow={() => dispatch({ type: 'behavior/resetNow', payload: { id: section.id } })}
            />
          </Suspense>
          <NoteInput
            label="Descripción"
            value={section.notes}
            onCommit={(notes) =>
              dispatch({ type: 'section/update', payload: { id: section.id, patch: { notes } } })
            }
          />
          <div className="inspector-section-stats">
            <div>
              <span>Completadas</span>
              <strong>{stats.done}<small> / {stats.total}</small></strong>
            </div>
            <ProgressBar value={stats.progress} tone={accents.get(section.id)} />
            <div className="inspector-stat-foot">
              <span>{stats.children} {stats.children === 1 ? 'subcategoría' : 'subcategorías'}</span>
              <span>{stats.progress}%</span>
            </div>
          </div>

          <div className="inspector-subheading">
            <span>Subcategorías</span>
            <button type="button" onClick={() => onCreateChild(section.id)}>
              <Icon name="plus" size={13} /> Añadir
            </button>
          </div>
          {children.length ? (
            <div className="inspector-link-list">
              {children.map((child) => (
                <button key={child.id} type="button" onClick={() => onSelectSection(child.id)}>
                  {child.icon ? (
                    <CategoryIcon icon={child.icon} size={18} color={accents.get(child.id)} className="tree-icon" />
                  ) : (
                    <span className="tree-dot" style={{ background: accents.get(child.id) }} />
                  )}
                  <span>{child.title}</span>
                  <Icon name="chevronRight" size={13} />
                </button>
              ))}
            </div>
          ) : (
            <p className="inspector-empty">Organiza esta categoría creando una subcategoría.</p>
          )}

          <div className="inspector-subheading">
            <span>Tareas</span>
            <span className="inspector-count">{ownTasks.length}</span>
          </div>
          <form className="inspector-task-form" onSubmit={submitTask}>
            <input
              value={draftTask}
              onChange={(event) => setDraftTask(event.target.value)}
              placeholder="Añadir una tarea…"
              aria-label={`Nueva tarea en ${section.title}`}
            />
            <button type="submit" aria-label="Añadir tarea" disabled={!draftTask.trim()}>
              <Icon name="plus" size={15} />
            </button>
          </form>
          {ownTasks.length ? (
            <div className="inspector-task-list">
              {ownTasks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.status === 'done' ? 'is-done' : ''}
                  onClick={() => onSelectTask(item.id, section.id)}
                >
                  <span className={`inspector-task-check ${item.status === 'done' ? 'is-done' : ''}`}>
                    {item.status === 'done' ? <Icon name="check" size={11} /> : null}
                  </span>
                  <span>{item.title}</span>
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <div className="inspector-blank">
          <span className="welcome-brand welcome-brand--sm"><BrandLogo variant="mark" height={34} /></span>
          <h2>{doc.sections.length ? 'Resumen de tu espacio' : 'Tu espacio, a tu manera'}</h2>
          <p>
            {doc.sections.length
              ? 'Selecciona una categoría para revisar y editar sus detalles.'
              : 'Crea una categoría desde el lienzo para empezar a organizarte.'}
          </p>
          {doc.sections.length ? (
            <div className="inspector-browse-list" aria-label="Categorías existentes">
              {(() => {
                const renderSections = (parentId = null, depth = 0) =>
                  (treeIndex.childrenByParent.get(parentId) ?? []).flatMap((item) => {
                    const itemStats = treeIndex.stats.get(item.id);
                    return [
                      <button
                        key={item.id}
                        type="button"
                        style={{
                          paddingLeft: 11 + Math.min(depth, 4) * 12,
                          '--section-accent': accents.get(item.id),
                        }}
                        onClick={() => onSelectSection(item.id)}
                      >
                        <span className="tree-dot" />
                        <span className="inspector-browse-name">
                          <strong>{item.title}</strong>
                          <small>{item.parentId ? 'Subcategoría' : 'Categoría'}</small>
                        </span>
                        <span className="inspector-browse-count">{itemStats.total}</span>
                      </button>,
                      ...renderSections(item.id, depth + 1),
                    ];
                  });
                return renderSections();
              })()}
            </div>
          ) : null}
        </div>
      )}

      <div className="inspector-trash">
        <button
          type="button"
          className="inspector-trash-toggle"
          aria-expanded={showTrash}
          onClick={() => setShowTrash((open) => !open)}
        >
          <span><Icon name="trash" size={14} /> Papelera</span>
          <span className="inspector-count">{doc.trash.length}</span>
        </button>
        {showTrash ? (
          doc.trash.length ? (
            <div className="inspector-trash-list">
              {doc.trash.map((entry) => (
                <div key={entry.id}>
                  <span><strong>{entry.label}</strong><small>{entry.kind === 'section' ? 'Categoría' : 'Tarea'}</small></span>
                  <button
                    type="button"
                    title={`Restaurar ${entry.label}`}
                    aria-label={`Restaurar ${entry.label}`}
                    onClick={() => dispatch({ type: 'trash/restore', payload: { entryId: entry.id } })}
                  >
                    <Icon name="restore" size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : <p className="inspector-empty">La papelera está vacía.</p>
        ) : null}
      </div>
    </aside>
  );
}

function SearchPalette({ sections, tasks, onClose, onSelectSection, onSelectTask }) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);
  const normalized = query.trim().toLocaleLowerCase();
  const matchingSections = sections.filter((section) =>
    section.title.toLocaleLowerCase().includes(normalized),
  ).slice(0, 6);
  const matchingTasks = tasks.filter((task) =>
    task.title.toLocaleLowerCase().includes(normalized),
  ).slice(0, 8);

  useEffect(() => inputRef.current?.focus(), []);

  return (
    <div className="palette-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="search-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Buscar en el workspace"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="palette-input-row">
          <Icon name="search" size={17} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && onClose()}
            placeholder="Busca categorías y tareas…"
          />
          <button type="button" onClick={onClose} aria-label="Cerrar búsqueda"><Icon name="close" /></button>
        </div>
        <div className="palette-results">
          {matchingSections.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => { onSelectSection(section.id); onClose(); }}
            >
              <Icon name="folder" size={15} />
              <span>{section.title}</span>
              <small>{section.parentId ? 'Subcategoría' : 'Categoría'}</small>
            </button>
          ))}
          {matchingTasks.map((task) => (
            <button
              key={task.id}
              type="button"
              onClick={() => { onSelectTask(task.id, task.sectionId); onClose(); }}
            >
              <Icon name="check" size={15} />
              <span>{task.title}</span>
              <small>{getSection(sections, task.sectionId)?.title ?? 'Tarea'}</small>
            </button>
          ))}
          {!matchingSections.length && !matchingTasks.length ? (
            <p>No encontramos coincidencias. Prueba con otro término.</p>
          ) : null}
        </div>
        <footer><span>Busca en todas tus categorías y tareas</span><kbd>ESC</kbd></footer>
      </section>
    </div>
  );
}

function WorkspaceApp({ account, remote, offlineAccount = null, onLogout, onConnect }) {
  const {
    doc,
    dispatch,
    undo,
    redo,
    canUndo,
    canRedo,
    save,
    resolveConflict,
    applyServerDocument,
  } = useWorkspace({
    account,
    remote,
    offlineAccount,
  });
  const stageRef = useRef(null);
  const fileInputRef = useRef(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandTab, setCommandTab] = useState('command');
  const [inBriefingOpen, setInBriefingOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pomodoroOpen, setPomodoroOpen] = useState(false);
  const [shoppingId, setShoppingId] = useState(null);
  const [arrangeRequest, setArrangeRequest] = useState(null);
  const toasts = useToasts();

  // Borrar siempre deja una salida: aviso con «Deshacer» que restaura desde la
  // papelera (funciona aunque después se hayan hecho otros cambios).
  const deleteDocRef = useRef(doc);
  deleteDocRef.current = doc;
  const restoreDeleted = useCallback((itemId) => {
    const entry = deleteDocRef.current.trash.find((item) => (
      item.payload.sections.some((section) => section.id === itemId)
      || item.payload.tasks.some((task) => task.id === itemId)
    ));
    if (entry) dispatch({ type: 'trash/restore', payload: { entryId: entry.id } });
  }, [dispatch]);
  const deleteSection = useCallback((id) => {
    const current = deleteDocRef.current;
    const target = getSection(current.sections, id);
    if (!target) return;
    dispatch({ type: 'section/delete', payload: { id } });
    toasts.notify({
      message: `«${target.title}» se movió a la papelera.`,
      action: { label: 'Deshacer', onClick: () => restoreDeleted(id) },
      duration: 7000,
    });
  }, [dispatch, restoreDeleted, toasts]);
  const deleteTask = useCallback((id) => {
    const target = getTask(deleteDocRef.current.tasks, id);
    if (!target) return;
    dispatch({ type: 'task/delete', payload: { id } });
    toasts.notify({
      message: `«${target.title}» se movió a la papelera.`,
      action: { label: 'Deshacer', onClick: () => restoreDeleted(id) },
    });
  }, [dispatch, restoreDeleted, toasts]);
  // Completar celebra con la marca; si con esta tarea la categoría queda al 100 %, a lo grande.
  const toggleTask = useCallback((id) => {
    const tasks = deleteDocRef.current.tasks;
    const target = getTask(tasks, id);
    dispatch({ type: 'task/toggle', payload: { id } });
    if (!target || target.status === 'done') return;
    const siblings = tasks.filter((task) => task.sectionId === target.sectionId && !task.parentId);
    const completesSection = !target.parentId && siblings.length > 1
      && siblings.every((task) => task.id === id || task.status === 'done');
    celebrateTask(id, target.sectionId, completesSection);
  }, [dispatch]);
  const [notice, setNotice] = useState('');
  const [compactViewport, setCompactViewport] = useState(() =>
    window.matchMedia('(max-width: 900px)').matches,
  );
  // En el celular: lista vertical cómoda ('board') o lienzo libre ('canvas'). Preferencia del dispositivo.
  const [mobileLayout, setMobileLayout] = useState(() => {
    try {
      return window.localStorage.getItem('kefai:mobile-layout') === 'canvas' ? 'canvas' : 'board';
    } catch {
      return 'board';
    }
  });
  const toggleMobileLayout = () => {
    const next = mobileLayout === 'board' ? 'canvas' : 'board';
    setMobileLayout(next);
    try {
      window.localStorage.setItem('kefai:mobile-layout', next);
    } catch {
      // Sin almacenamiento solo se pierde la preferencia.
    }
  };
  // En escritorio: Tabla con secciones y pinchos ('pinboard', predeterminado) o lienzo libre ('canvas').
  const [desktopLayout, setDesktopLayout] = useState(() => {
    try {
      return window.localStorage.getItem('kefai:desktop-layout') === 'canvas' ? 'canvas' : 'pinboard';
    } catch {
      return 'pinboard';
    }
  });
  const setDesktopBoardMode = (mode) => {
    setDesktopLayout(mode);
    try {
      window.localStorage.setItem('kefai:desktop-layout', mode);
    } catch {
      // ignore
    }
  };
  const canvasLayout = compactViewport ? mobileLayout : desktopLayout;

  const section = getSection(doc.sections, doc.view.selectedSectionId);
  const task = getTask(doc.tasks, doc.view.selectedTaskId);
  const path = sectionPath(doc.sections, section?.id);
  const filtersActive = isFiltersActive(doc.filters);
  const matchingIds = useMemo(
    () => matchedSectionIds(doc.sections, doc.tasks, doc.filters),
    [doc.sections, doc.tasks, doc.filters],
  );
  const stats = useMemo(
    () => workspaceStats(doc.sections, doc.tasks),
    [doc.sections, doc.tasks],
  );
  const canvasTasks = useMemo(
    () => doc.settings.showCompletedOnCanvas
      ? doc.tasks
      : doc.tasks.filter((item) => item.status !== 'done'),
    [doc.settings.showCompletedOnCanvas, doc.tasks],
  );
  const visibleSidebar = compactViewport
    ? doc.sections.length > 0 && doc.view.sidebarOpen
    : doc.view.sidebarOpen;
  const visibleInspector = compactViewport
    ? doc.sections.length > 0 && doc.view.inspectorOpen && !visibleSidebar
    : doc.view.inspectorOpen;

  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)');
    const update = () => setCompactViewport(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // En el celular la app siempre abre en el Lienzo (lista de tarjetas), no en un panel.
  useEffect(() => {
    if (window.matchMedia('(max-width: 900px)').matches) {
      dispatch({ type: 'view/patch', payload: { sidebarOpen: false, inspectorOpen: false } });
    }
  }, [dispatch]);

  const createSection = useCallback((parentId = null, position = null) => {
    const siblings = childSections(doc.sections, parentId);
    const name = parentId
      ? `Subcategoría ${siblings.length + 1}`
      : `Categoría ${childSections(doc.sections, null).length + 1}`;
    dispatch({ type: 'section/create', payload: { parentId, position, title: name } });
  }, [dispatch, doc.sections]);

  const createTask = useCallback((sectionId, title) => {
    dispatch({ type: 'task/create', payload: { sectionId, title } });
  }, [dispatch]);

  const selectSection = useCallback((sectionId) => {
    dispatch({ type: 'view/select', payload: { sectionId, taskId: null } });
  }, [dispatch]);

  const selectTask = useCallback((taskId, sectionId) => {
    dispatch({ type: 'view/select', payload: { sectionId, taskId, open: true } });
    if (compactViewport) {
      dispatch({ type: 'view/patch', payload: { sidebarOpen: false, inspectorOpen: true } });
    }
  }, [compactViewport, dispatch]);

  // Abre el inspector de la categoría y lleva la vista a su comportamiento.
  const editBehavior = useCallback((sectionId) => {
    dispatch({ type: 'view/select', payload: { sectionId, taskId: null, open: true } });
    if (compactViewport) {
      dispatch({ type: 'view/patch', payload: { sidebarOpen: false, inspectorOpen: true } });
    }
    window.setTimeout(() => {
      const editor = document.getElementById(`behavior-${sectionId}`);
      editor?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      editor?.classList.add('is-spotlit');
      window.setTimeout(() => editor?.classList.remove('is-spotlit'), 1400);
    }, 80);
  }, [compactViewport, dispatch]);

  // Categorías con comportamiento periódico: al llegar su hora de reinicio se
  // cierran los periodos vencidos y se desmarcan las tareas. Se revisa al abrir,
  // cada minuto y al volver a la app.
  const rolloverDocRef = useRef(doc);
  rolloverDocRef.current = doc;
  useEffect(() => {
    const check = () => {
      const current = rolloverDocRef.current;
      const result = applyRollovers(current.sections, current.tasks, new Date());
      if (!result) return;
      dispatch({ type: 'behavior/rollover', payload: { now: Date.now() } });
      const [first] = result.summaries;
      if (result.summaries.length === 1) {
        const noun = periodNoun(first.mode);
        const fresh = noun === 'semana' ? 'Nueva semana' : noun === 'día' ? 'Nuevo día' : 'Nuevo mes';
        const pending = first.total === 1 ? 'tu tarea vuelve a estar pendiente' : `tus ${first.total} tareas vuelven a estar pendientes`;
        setNotice(`${fresh} en «${first.title}»: ${pending}. Cerraste con ${first.done}/${first.total}.`);
      } else if (result.summaries.length > 1) {
        setNotice(`Se reiniciaron ${result.summaries.length} categorías recurrentes. ¡A por el nuevo periodo!`);
      }
    };
    check();
    const timer = window.setInterval(check, 60000);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [dispatch]);

  const createNextMonth = () => {
    if (!doc.monthlyTemplate) {
      setNotice('Guarda primero un mes como plantilla para poder crear los siguientes.');
      return;
    }
    const id = nextMonthId(doc.activeMonthId);
    if (doc.months.some((month) => month.id === id)) {
      dispatch({ type: 'month/select', payload: { id } });
      setNotice(`El mes de ${monthLabel(id)} ya existe; abrí ese periodo.`);
      return;
    }
    dispatch({ type: 'month/create', payload: { id } });
    setNotice(`Se creó ${monthLabel(id)} desde la plantilla.`);
  };

  const saveMonthlyTemplate = () => {
    dispatch({ type: 'month/templateSave' });
    setNotice(`La plantilla se guardó desde ${monthLabel(doc.activeMonthId)}.`);
  };

  const fitCanvas = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (!doc.sections.length) {
      dispatch({ type: 'view/camera', payload: { pan: { x: stage.clientWidth / 2, y: stage.clientHeight / 2 }, zoom: 1 } });
      return;
    }

    const rootCards = childSections(doc.sections, null);
    const renderedCards = new Map(
      [...stage.querySelectorAll('.section-card.is-root')].map((card) => [
        card.dataset.sectionId,
        card.offsetHeight,
      ]),
    );
    const box = rootCards.reduce((bounds, item) => ({
      minX: Math.min(bounds.minX, item.x),
      minY: Math.min(bounds.minY, item.y),
      maxX: Math.max(bounds.maxX, item.x + item.width),
      maxY: Math.max(bounds.maxY, item.y + (renderedCards.get(item.id) ?? 280)),
    }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
    // En pantallas estrechas se encaja al ancho y se alinea arriba: las
    // tarjetas quedan legibles y el resto se recorre deslizando.
    const narrow = stage.clientWidth < 640;
    const padding = Math.min(60, Math.max(16, stage.clientWidth * 0.05));
    const widthFit = (stage.clientWidth - padding * 2) / Math.max(1, box.maxX - box.minX);
    const heightFit = (stage.clientHeight - padding * 2) / Math.max(1, box.maxY - box.minY);
    // En escritorio, si encajar a lo alto deja las tarjetas demasiado pequeñas para
    // leerlas, se encaja a lo ancho y se alinea arriba (el resto se recorre con la rueda).
    const readableZoom = 0.82;
    const fitBoth = Math.min(widthFit, heightFit, 1.25);
    const zoom = narrow
      ? Math.min(widthFit, 1)
      : fitBoth < readableZoom && widthFit > fitBoth ? Math.min(widthFit, 1) : fitBoth;
    const safeZoom = Math.max(narrow ? 0.6 : 0.35, zoom);
    const contentHeight = (box.maxY - box.minY) * safeZoom;
    const alignTop = contentHeight > stage.clientHeight - padding * 2;
    dispatch({
      type: 'view/camera',
      payload: {
        zoom: safeZoom,
        pan: {
          x: (stage.clientWidth - (box.maxX - box.minX) * safeZoom) / 2 - box.minX * safeZoom,
          y: alignTop
            ? padding - box.minY * safeZoom
            : (stage.clientHeight - contentHeight) / 2 - box.minY * safeZoom,
        },
      },
    });
  }, [dispatch, doc.sections]);

  const focusSelection = useCallback(() => {
    const selected = getSection(doc.sections, doc.view.selectedSectionId);
    if (!selected || !stageRef.current) return fitCanvas();
    const stage = stageRef.current;
    const card = [...stage.querySelectorAll('.section-card')].find(
      (element) => element.dataset.sectionId === selected.id,
    );
    if (!card) return fitCanvas();
    const stageRect = stage.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    dispatch({
      type: 'view/camera',
      payload: {
        pan: {
          x: doc.view.pan.x + stage.clientWidth / 2 - (cardRect.left + cardRect.width / 2 - stageRect.left),
          y: doc.view.pan.y + stage.clientHeight / 2 - (cardRect.top + cardRect.height / 2 - stageRect.top),
        },
      },
    });
  }, [dispatch, doc.sections, doc.view.selectedSectionId, doc.view.zoom, fitCanvas]);

  useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target;
      const typing = target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (typing) return;
      const mod = event.ctrlKey || event.metaKey;

      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen(false);
        setPaletteOpen(true);
      } else if (mod && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setPaletteOpen(false);
        setCommandOpen((open) => !open);
      } else if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      } else if (mod && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        createSection(event.shiftKey ? section?.id ?? null : null);
      } else if (event.code === 'Space') {
        event.preventDefault();
        setSpacePressed(true);
      } else if (event.key === '+' || event.key === '=') {
        dispatch({ type: 'view/zoom', payload: { zoom: doc.view.zoom * 1.15 } });
      } else if (event.key === '-') {
        dispatch({ type: 'view/zoom', payload: { zoom: doc.view.zoom / 1.15 } });
      } else if (event.key === '0') {
        dispatch({ type: 'view/camera', payload: { pan: { x: 0, y: 0 }, zoom: 1 } });
      } else if (event.key === '1') {
        fitCanvas();
      } else if (event.key === 'Escape') {
        setPaletteOpen(false);
        setCommandOpen(false);
        selectSection(null);
      }
    };
    const onKeyUp = (event) => {
      if (event.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [createSection, dispatch, doc.view.zoom, fitCanvas, redo, section?.id, selectSection, undo]);

  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const imported = await readDocumentFile(file);
      dispatch({ type: 'doc/replace', payload: { doc: imported } });
      setNotice('Respaldo importado correctamente.');
    } catch (error) {
      console.error('[kefai] No se pudo importar el workspace:', error);
      setNotice('No se pudo importar. Comprueba que el archivo sea un JSON válido.');
    }
  };

  const handleExport = () => {
    try {
      exportDocument(doc);
      setNotice('Respaldo descargado correctamente.');
    } catch (error) {
      console.error('[kefai] No se pudo exportar el workspace:', error);
      setNotice('No se pudo descargar el respaldo.');
    }
  };

  const handleSyncKeison = useCallback((payload = {}) => {
    dispatch({ type: 'keison/syncCards', payload });
    const mode = payload.mode || 'all';
    const msg = mode === 'single-project' && payload.project
      ? `KEISON envió «${payload.project.name}» al carril derecho (sin mezclar con tus cuadros).`
      : mode === 'triage'
        ? 'KEISON actualizó «Triage de Hoy» en su carril derecho.'
        : 'KEISON sincronizó tus cuadros automáticos en el carril derecho (sin mezclar con los tuyos).';
    setNotice(msg);
    setInBriefingOpen(false);
    if (!compactViewport) {
      window.setTimeout(() => fitCanvas(), 140);
    }
  }, [compactViewport, dispatch, fitCanvas]);

  const handleArrangeCanvas = useCallback((mode = 'columns') => {
    setInBriefingOpen(false);
    setArrangeRequest({ mode, at: Date.now() });
    setNotice('Lienzo ordenado: tus cuadros a la izquierda y KEISON a la derecha.');
  }, []);

  const handleLoadStarterTemplate = useCallback(() => {
    const sample = createSampleDocument();
    sample.workspace.name = doc.workspace.name || 'Mi espacio de trabajo';
    if (compactViewport) sample.view = { ...sample.view, sidebarOpen: false, inspectorOpen: false };
    dispatch({ type: 'doc/replace', payload: { doc: sample } });
    setInBriefingOpen(false);
    setNotice('¡Tablero inicial listo! Edita o agrega tus propias categorías y tareas.');
  }, [compactViewport, dispatch, doc.workspace.name]);

  const handleLogout = async () => {
    try {
      await onLogout();
    } catch (error) {
      setNotice(error.message);
    }
  };

  useAppearance(doc.settings);

  // Modo enfoque: cada sesión de enfoque completada se suma al historial del
  // documento (se sincroniza con la cuenta y alimenta la racha).
  const pomodoroSettingsRef = useRef(doc.settings.pomodoro);
  pomodoroSettingsRef.current = doc.settings.pomodoro;
  const tasksRef = useRef(doc.tasks);
  tasksRef.current = doc.tasks;
  const handleFocusComplete = useCallback(({ minutes, taskId }) => {
    const current = pomodoroSettingsRef.current ?? {};
    dispatch({
      type: 'settings/patch',
      payload: { pomodoro: { ...current, history: recordFocusSession(current.history, minutes) } },
    });
    const focusedTask = taskId ? tasksRef.current.find((item) => item.id === taskId) : null;
    setNotice(focusedTask
      ? `¡Sesión completada! ${formatMinutes(minutes)} de enfoque en «${focusedTask.title}».`
      : `¡Sesión completada! ${formatMinutes(minutes)} de enfoque.`);
  }, [dispatch]);
  const pomodoro = usePomodoro({ settings: doc.settings.pomodoro, onFocusComplete: handleFocusComplete });

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Al regresar de Google OAuth 2.0, mostrar confirmación y abrir la pestaña Conectores.
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const connected = url.searchParams.get('kefai_connected');
      const email = url.searchParams.get('email');
      const connectErr = url.searchParams.get('kefai_connect_error');
      const deepSection = url.searchParams.get('section');
      const deepView = url.searchParams.get('view');
      if (deepSection) {
        url.searchParams.delete('section');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        setInBriefingOpen(false);
        selectSection(deepSection);
      } else if (deepView === 'tablero' || deepView === 'board') {
        url.searchParams.delete('view');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        setInBriefingOpen(false);
      }
      if (connected || connectErr) {
        url.searchParams.delete('kefai_connected');
        url.searchParams.delete('email');
        url.searchParams.delete('kefai_connect_error');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        setCommandTab('connectors');
        setCommandOpen(true);
        if (connected) {
          setNotice(`Cuenta de Google ${email || ''} conectada a tu KEFAI.`);
        } else if (connectErr) {
          setNotice(connectErr);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  return (
    <div className="workspace-app">
      <div className="workspace-atmosphere" aria-hidden="true" />
      <TopBar
        workspaceName={doc.workspace.name}
        onRenameWorkspace={(name) => dispatch({ type: 'workspace/rename', payload: { name } })}
        path={path}
        onSelectSection={selectSection}
        save={save}
        zoom={doc.view.zoom}
        onZoomIn={() => dispatch({ type: 'view/zoom', payload: { zoom: doc.view.zoom * 1.15 } })}
        onZoomOut={() => dispatch({ type: 'view/zoom', payload: { zoom: doc.view.zoom / 1.15 } })}
        onZoomReset={() => dispatch({ type: 'view/camera', payload: { pan: { x: 0, y: 0 }, zoom: 1 } })}
        onFit={fitCanvas}
        onFocusSelection={focusSelection}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenCommand={() => { setCommandTab('command'); setCommandOpen(true); }}
        commandOpen={commandOpen}
        inBriefingOpen={inBriefingOpen}
        isOwner={isOwnerUser(account)}
        onSelectBrief={() => setInBriefingOpen(true)}
        onSelectBoard={() => setInBriefingOpen(false)}
        onToggleInBriefing={() => setInBriefingOpen((open) => !open)}
        onOpenSettings={() => setSettingsOpen(true)}
        canvasLayout={canvasLayout}
        sidebarOpen={visibleSidebar}
        inspectorOpen={visibleInspector}
        onToggleSidebar={() => {
          if (compactViewport) {
            const open = !visibleSidebar;
            dispatch({ type: 'view/patch', payload: { sidebarOpen: open, inspectorOpen: !open } });
          } else {
            dispatch({ type: 'view/patch', payload: { sidebarOpen: !doc.view.sidebarOpen } });
          }
        }}
        onToggleInspector={() => {
          if (compactViewport) {
            const open = !visibleInspector;
            dispatch({ type: 'view/patch', payload: { inspectorOpen: open, sidebarOpen: !open } });
          } else {
            dispatch({ type: 'view/patch', payload: { inspectorOpen: !doc.view.inspectorOpen } });
          }
        }}
        pomodoro={pomodoro}
        onOpenPomodoro={() => setPomodoroOpen(true)}
      />

      {inBriefingOpen ? null : compactViewport ? (
        <div className="workspace-toolbar is-compact">
          <Button icon="plus" variant="primary" size="sm" onClick={() => createSection()}>
            Categoría
          </Button>
          <button
            type="button"
            className={`topbar-jarvis topbar-jarvis--compact ${commandOpen ? 'is-open' : ''}`}
            onClick={() => setCommandOpen(true)}
            aria-label="Abrir KEISON (Centro de Control)"
            title="KEISON"
          >
            <Icon name="sparkle" size={14} />
            <span>KEISON</span>
          </button>
          <label className="month-select">
            <span className="visually-hidden">Mes</span>
            <select
              value={doc.activeMonthId}
              onChange={(event) => {
                if (isMonthId(event.target.value)) {
                  dispatch({ type: 'month/select', payload: { id: event.target.value } });
                }
              }}
              aria-label="Mes activo"
            >
              {[...doc.months]
                .sort((a, b) => b.id.localeCompare(a.id))
                .map((month) => (
                  <option key={month.id} value={month.id}>{monthLabel(month.id)}</option>
                ))}
            </select>
          </label>
          <Menu
            label="Más acciones"
            width={248}
            trigger={(props) => (
              <IconButton {...props} icon="moreHorizontal" label="Más acciones" />
            )}
            items={[
              {
                id: 'sub',
                label: 'Nueva subcategoría',
                icon: 'layers',
                disabled: !section,
                onSelect: () => createSection(section?.id ?? null),
              },
              {
                id: 'layout',
                label: mobileLayout === 'board' ? 'Ver como lienzo libre' : 'Ver como lista',
                icon: mobileLayout === 'board' ? 'grid' : 'tree',
                onSelect: toggleMobileLayout,
              },
              ...(mobileLayout === 'canvas'
                ? [{ id: 'fit', label: 'Encajar el lienzo', icon: 'fit', onSelect: fitCanvas }]
                : []),
              { type: 'separator', id: 'sep-month' },
              {
                id: 'month',
                label: 'Crear mes siguiente',
                icon: 'plus',
                disabled: !doc.monthlyTemplate,
                onSelect: createNextMonth,
              },
              {
                id: 'template',
                label: doc.monthlyTemplate?.sourceMonthId === doc.activeMonthId ? 'Actualizar plantilla' : 'Guardar plantilla',
                icon: 'layers',
                onSelect: saveMonthlyTemplate,
              },
              { type: 'separator', id: 'sep-data' },
              { id: 'export', label: 'Exportar respaldo', icon: 'download', onSelect: handleExport },
              { id: 'import', label: 'Importar respaldo…', icon: 'upload', onSelect: () => fileInputRef.current?.click() },
              { id: 'settings', label: 'Personalizar', icon: 'settings', onSelect: () => setSettingsOpen(true) },
              { type: 'separator', id: 'sep-account' },
              account
                ? { id: 'logout', label: COPY.logout, icon: 'logout', danger: true, onSelect: handleLogout }
                : { id: 'connect', label: offlineAccount ? 'Reconectar cuenta' : 'Conectar cuenta', icon: 'cloudCheck', onSelect: onConnect },
            ]}
          />
          <input
            ref={fileInputRef}
            className="visually-hidden"
            type="file"
            accept="application/json,.json"
            onChange={handleImport}
            aria-label="Importar respaldo JSON"
          />
        </div>
      ) : (
      <div className="workspace-toolbar">
        <div className="toolbar-create">
          <Button icon="plus" variant="primary" size="sm" onClick={() => createSection()}>
            Nueva categoría
          </Button>
          <Button
            icon="layers"
            variant="secondary"
            size="sm"
            disabled={!section}
            onClick={() => createSection(section?.id ?? null)}
          >
            Nueva subcategoría
          </Button>
          <span className="toolbar-divider" />
          <div className="toolbar-layout-switch" role="group" aria-label="Vista del tablero">
            <button
              type="button"
              className={desktopLayout === 'pinboard' ? 'is-active' : ''}
              aria-pressed={desktopLayout === 'pinboard'}
              onClick={() => setDesktopBoardMode('pinboard')}
              title="Tabla con secciones y pinchos"
            >
              <Icon name="grid" size={13} /> Tablero
            </button>
            <button
              type="button"
              className={desktopLayout === 'canvas' ? 'is-active' : ''}
              aria-pressed={desktopLayout === 'canvas'}
              onClick={() => setDesktopBoardMode('canvas')}
              title="Lienzo infinito libre"
            >
              <Icon name="layers" size={13} /> Lienzo libre
            </button>
          </div>
          {desktopLayout === 'canvas' ? (
            <button type="button" className="toolbar-fit" onClick={fitCanvas}>
              <Icon name="fit" size={14} /> Encajar
            </button>
          ) : null}
          <Menu
            label="Respaldo de datos"
            width={230}
            trigger={(props) => (
              <button {...props} type="button" className="toolbar-link toolbar-backup-trigger">
                <Icon name="download" size={14} /> Respaldo
              </button>
            )}
            items={[
              {
                id: 'export-json',
                label: 'Exportar respaldo JSON',
                description: 'Descarga una copia completa de tu espacio.',
                icon: 'download',
                onSelect: handleExport,
              },
              {
                id: 'import-json',
                label: 'Importar respaldo JSON…',
                description: 'Restaura categorías y tareas desde un archivo.',
                icon: 'upload',
                onSelect: () => fileInputRef.current?.click(),
              },
            ]}
          />
          <input
            ref={fileInputRef}
            className="visually-hidden"
            type="file"
            accept="application/json,.json"
            onChange={handleImport}
            aria-label="Importar respaldo JSON"
          />
        </div>
        <div className="monthly-controls">
          <label className="month-select">
            <span>Mes</span>
            <select
              value={doc.activeMonthId}
              onChange={(event) => {
                if (isMonthId(event.target.value)) {
                  dispatch({ type: 'month/select', payload: { id: event.target.value } });
                }
              }}
              aria-label="Mes activo"
            >
              {[...doc.months]
                .sort((a, b) => b.id.localeCompare(a.id))
                .map((month) => (
                  <option key={month.id} value={month.id}>{monthLabel(month.id)}</option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className="month-action month-create"
            onClick={createNextMonth}
            disabled={!doc.monthlyTemplate}
            title={doc.monthlyTemplate ? `Crear ${monthLabel(nextMonthId(doc.activeMonthId))}` : 'Guarda un mes como plantilla primero'}
          >
            <Icon name="plus" size={14} /> Crear mes
          </button>
          <button
            type="button"
            className="month-action month-template"
            onClick={saveMonthlyTemplate}
            title={doc.monthlyTemplate ? 'Reemplazar la plantilla con este mes' : 'Guardar este mes como plantilla'}
          >
            <Icon name="layers" size={14} />
            {doc.monthlyTemplate?.sourceMonthId === doc.activeMonthId
              ? 'Actualizar plantilla'
              : 'Guardar plantilla'}
          </button>
        </div>
        <div className="workspace-overview">
          <span>{stats.sections} categorías</span>
          <i />
          <span>{stats.pending} pendientes</span>
          <i />
          <span>{stats.progress}% completado</span>
        </div>
        <div className="toolbar-account-actions">
          <button
            type="button"
            className="toolbar-link toolbar-personalize"
            onClick={() => setSettingsOpen(true)}
          >
            <Icon name="settings" size={14} /> Personalizar
          </button>
          {account ? (
            <>
              <span className="account-identity" title={account.email || account.username}>
                <span className="account-online-dot" />
                {account.email || account.username}
              </span>
              <button type="button" className="toolbar-link" onClick={handleLogout}>{COPY.logout}</button>
            </>
          ) : offlineAccount ? (
            <>
              <span className="account-identity account-offline" title={offlineAccount.email || offlineAccount.username}>
                <span className="account-offline-dot" />
                Copia local: {offlineAccount.email || offlineAccount.username}
              </span>
              <button type="button" className="toolbar-link account-connect" onClick={onConnect}>
                <Icon name="cloudCheck" size={14} /> Reconectar
              </button>
            </>
          ) : (
            <button type="button" className="toolbar-link account-connect" onClick={onConnect}>
              <Icon name="cloudCheck" size={14} /> Conectar cuenta
            </button>
          )}
        </div>
      </div>
      )}

      {notice ? <div className="workspace-notice" role="status">{notice}</div> : null}
      <ToastViewport toasts={toasts.toasts} onDismiss={toasts.dismiss} onPause={toasts.pause} onResume={toasts.resume} />
      {save.cloudStatus === 'conflict' && save.conflict ? (
        <div className="sync-conflict" role="alert">
          <span>Otro dispositivo guardó cambios. Exporta una copia antes de reemplazar la versión de aquí.</span>
          <button type="button" onClick={handleExport}>Descargar copia local</button>
          <button type="button" onClick={() => resolveConflict('cloud')}>Reemplazar con la versión sincronizada</button>
          <button type="button" onClick={() => resolveConflict('device')}>Conservar esta versión</button>
        </div>
      ) : null}

      <div className={`workspace-main ${visibleSidebar && !inBriefingOpen ? 'with-sidebar' : ''} ${visibleInspector && !inBriefingOpen ? 'with-inspector' : ''}`}>
        {inBriefingOpen ? (
          <ViewErrorBoundary onFallback={() => setInBriefingOpen(false)}>
            <Suspense fallback={<div style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>Cargando Brief diario…</div>}>
              <InBriefingView
                account={account}
                workspaceStats={stats}
                onClose={() => setInBriefingOpen(false)}
                onSyncKeison={handleSyncKeison}
                onOpenConnectors={() => {
                  setCommandTab('connectors');
                  setCommandOpen(true);
                }}
                onLoadStarterTemplate={handleLoadStarterTemplate}
                notify={setNotice}
              />
            </Suspense>
          </ViewErrorBoundary>
        ) : (
          <>
        {visibleSidebar ? (
          <Sidebar
            focusSlot={(
              <FocusCard
                pomodoro={pomodoro}
                history={doc.settings.pomodoro?.history}
                onOpen={() => setPomodoroOpen(true)}
              />
            )}
            sections={doc.sections}
            tasks={doc.tasks}
            filters={doc.filters}
            view={doc.view}
            matchedSectionIds={matchingIds}
            filtersActive={filtersActive}
            onSelectSection={selectSection}
            onToggleExpanded={(id) => dispatch({ type: 'view/toggleExpanded', payload: { id } })}
            onCreateRoot={() => createSection()}
            onCreateChild={(parentId) => createSection(parentId)}
            onDeleteSection={deleteSection}
            onPatchFilters={(patch) => dispatch({ type: 'filters/patch', payload: patch })}
            onResetFilters={() => dispatch({ type: 'filters/patch', payload: { query: '', statuses: [], priorities: [], urgentOnly: false, hideDone: false } })}
            onArrange={(mode) => setArrangeRequest({ mode, at: Date.now() })}
            magnet={doc.settings.magnet !== false}
            onToggleMagnet={() => dispatch({ type: 'settings/patch', payload: { magnet: doc.settings.magnet === false } })}
          />
        ) : null}
        <Canvas
          stageRef={stageRef}
          sections={doc.sections}
          tasks={canvasTasks}
          view={doc.view}
          filters={doc.filters}
          filtersActive={filtersActive}
          matchedIds={matchingIds}
          spacePressed={spacePressed}
          onCamera={(camera) => dispatch({ type: 'view/camera', payload: camera })}
          onSelectSection={selectSection}
          onSelectTask={selectTask}
          onToggleTask={toggleTask}
          onDeleteTask={deleteTask}
          onCreateTask={createTask}
          onCreateSection={createSection}
          onMoveSection={(id, x, y) => dispatch({ type: 'section/move', payload: { id, x, y } })}
          onDragStart={() => dispatch({ type: 'section/dragStart' })}
          onDragEnd={(id) => dispatch({ type: 'section/dragCommit', payload: { id } })}
          onResizeSection={(id, width) => dispatch({ type: 'section/resize', payload: { id, width } })}
          onToggleCollapse={(id) => {
            const current = getSection(doc.sections, id);
            dispatch({ type: 'section/update', payload: { id, patch: { collapsed: !current?.collapsed } } });
          }}
          onRenameSection={(id, title) => dispatch({ type: 'section/update', payload: { id, patch: { title } } })}
          onDeleteSection={deleteSection}
          onDuplicateSection={(id) => dispatch({ type: 'section/duplicate', payload: { id } })}
          onResetSection={(id) => dispatch({ type: 'behavior/resetNow', payload: { id } })}
          onEditBehavior={editBehavior}
          arrangeRequest={arrangeRequest}
          magnet={doc.settings.magnet !== false}
          onArrange={(positions) => dispatch({ type: 'sections/arrange', payload: { positions } })}
          onSkipTask={(id) => dispatch({ type: 'task/skip', payload: { id } })}
          onOpenShopping={setShoppingId}
          onLoadSample={handleLoadStarterTemplate}
          onFit={fitCanvas}
          onSyncKeison={handleSyncKeison}
          account={account}
          isOwner={isOwnerUser(account)}
          layout={canvasLayout}
        />
        {visibleInspector ? (
          <Inspector
            doc={doc}
            section={section}
            task={task}
            dispatch={dispatch}
            onSelectSection={selectSection}
            onSelectTask={selectTask}
            onCreateChild={createSection}
            onCreateTask={createTask}
            onDeleteSection={deleteSection}
            onDeleteTask={deleteTask}
            onOpenShopping={setShoppingId}
          />
        ) : null}
          </>
        )}
      </div>

      {paletteOpen ? (
        <SearchPalette
          sections={doc.sections}
          tasks={doc.tasks}
          onClose={() => setPaletteOpen(false)}
          onSelectSection={selectSection}
          onSelectTask={selectTask}
        />
      ) : null}
      {shoppingId && getSection(doc.sections, shoppingId) ? (
        <Suspense fallback={null}>
          <ShoppingMode
            open
            list={getSection(doc.sections, shoppingId)}
            sections={doc.sections}
            tasks={doc.tasks}
            onClose={() => setShoppingId(null)}
            onToggle={(id) => dispatch({ type: 'task/toggle', payload: { id } })}
            onSkip={(id) => dispatch({ type: 'task/skip', payload: { id } })}
            onCreateTask={createTask}
            onFinish={() => {
              const list = getSection(doc.sections, shoppingId);
              dispatch({ type: 'behavior/resetNow', payload: { id: shoppingId } });
              setShoppingId(null);
              setNotice(`Compra terminada en «${list?.title ?? 'tu lista'}». Todo quedó listo para la próxima vez.`);
            }}
          />
        </Suspense>
      ) : null}
      <PomodoroPill pomodoro={pomodoro} onOpen={() => setPomodoroOpen(true)} hidden={pomodoroOpen} />
      {commandOpen ? (
        <Suspense fallback={null}>
          <CommandPalette
            open={commandOpen}
            initialTab={commandTab}
            onClose={() => setCommandOpen(false)}
            account={account}
            doc={doc}
            onSyncKeison={handleSyncKeison}
            onArrangeCanvas={handleArrangeCanvas}
            onWorkspaceRefreshed={applyServerDocument}
            notify={setNotice}
          />
        </Suspense>
      ) : null}
      {pomodoroOpen ? (
        <Suspense fallback={null}>
          <PomodoroPanel
            open={pomodoroOpen}
            onClose={() => setPomodoroOpen(false)}
            pomodoro={pomodoro}
            sections={doc.sections}
            tasks={doc.tasks}
            history={doc.settings.pomodoro?.history}
            settings={doc.settings.pomodoro ?? {}}
            onPatchSettings={(next) => dispatch({ type: 'settings/patch', payload: { pomodoro: next } })}
          />
        </Suspense>
      ) : null}
      {settingsOpen ? (
        <WorkspaceSettings
          doc={doc}
          dispatch={dispatch}
          account={account}
          onLogout={onLogout}
          onRestored={applyServerDocument}
          notify={setNotice}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
      {compactViewport ? (
        <nav className="mobile-workspace-nav" aria-label="Vistas del espacio de trabajo">
          <button
            type="button"
            aria-pressed={inBriefingOpen}
            onClick={() => setInBriefingOpen(true)}
          >
            <Icon name="calendar" size={17} /><span>Brief</span>
          </button>
          <button
            type="button"
            aria-pressed={!inBriefingOpen && !visibleInspector && !visibleSidebar}
            onClick={() => {
              setInBriefingOpen(false);
              dispatch({ type: 'view/patch', payload: { sidebarOpen: false, inspectorOpen: false } });
            }}
          >
            <Icon name="grid" size={17} /><span>Tablero</span>
          </button>
          <button
            type="button"
            aria-pressed={!inBriefingOpen && visibleSidebar}
            disabled={!doc.sections.length}
            onClick={() => {
              setInBriefingOpen(false);
              dispatch({ type: 'view/patch', payload: { sidebarOpen: true, inspectorOpen: false } });
            }}
          >
            <Icon name="tree" size={17} /><span>Estructura</span>
          </button>
          <button
            type="button"
            aria-pressed={!inBriefingOpen && visibleInspector}
            disabled={!doc.sections.length}
            title={doc.sections.length ? 'Ver y editar los detalles de las categorías' : 'Crea una categoría primero'}
            onClick={() => {
              setInBriefingOpen(false);
              dispatch({ type: 'view/patch', payload: { sidebarOpen: false, inspectorOpen: true } });
            }}
          >
            <Icon name="panelRight" size={17} /><span>Detalles</span>
          </button>
          <button
            type="button"
            className={`mobile-focus-tab ${pomodoro.active ? "is-active" : ""}`}
            data-phase={pomodoro.phase}
            aria-pressed={pomodoroOpen}
            aria-label="Modo enfoque"
            onClick={() => setPomodoroOpen(true)}
          >
            <Icon name="timer" size={17} />
            {pomodoro.active ? <PomodoroClock pomodoro={pomodoro} /> : <span>Enfoque</span>}
          </button>
        </nav>
      ) : null}
    </div>
  );
}

function App() {
  return (
    <AuthGate>
      {(session) => <WorkspaceApp {...session} />}
    </AuthGate>
  );
}

export default App;
