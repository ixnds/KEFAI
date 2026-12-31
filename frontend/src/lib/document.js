/**
 * Forma del documento de trabajo y fábricas asociadas.
 *
 * Las secciones y las tareas se guardan en listas planas enlazadas por
 * `parentId` / `sectionId`. Resulta mucho más barato de actualizar y de
 * persistir que un árbol anidado, y el árbol se deriva con los selectores de
 * `tree.js`.
 */

import {
  CARD_DEFAULT_WIDTH,
  POMODORO_DEFAULTS,
  SCHEMA_VERSION,
  THEME_PRESETS,
  THEME_REVISION,
} from './constants';
import { createId, nowIso } from './utils';
import { createMonthSnapshot, currentMonthId } from './months';

export const createSection = ({
  parentId = null,
  title = 'Categoría sin nombre',
  notes = '',
  icon = '',
  x = 0,
  y = 0,
  width = CARD_DEFAULT_WIDTH,
  order = 0,
  color = '',
  origin = undefined,
  keisonKey = undefined,
} = {}) => ({
  id: createId('sec'),
  parentId,
  title,
  notes,
  color,
  ...(icon ? { icon } : {}),
  x,
  y,
  width,
  collapsed: false,
  ...(origin === 'keison' ? { origin: 'keison' } : {}),
  ...(keisonKey ? { keisonKey } : {}),
  order,
  createdAt: nowIso(),
  updatedAt: nowIso(),
});

export const createTask = ({
  sectionId,
  parentId = null,
  title = 'Tarea sin nombre',
  order = 0,
} = {}) => ({
  id: createId('task'),
  sectionId,
  parentId,
  title,
  notes: '',
  status: 'not_started',
  priority: 'medium',
  urgent: false,
  due: null,
  tags: [],
  order,
  createdAt: nowIso(),
  updatedAt: nowIso(),
  completedAt: null,
});

export const createDefaultSettings = () => ({
  theme: {
    primary: THEME_PRESETS[0].primary,
    secondary: THEME_PRESETS[0].secondary,
    tertiary: THEME_PRESETS[0].tertiary,
    surface: THEME_PRESETS[0].surface,
  },
  themeRevision: THEME_REVISION,
  pomodoro: { ...POMODORO_DEFAULTS },
  showGrid: true,
  reduceMotion: false,
  confirmDelete: false,
  showCompletedOnCanvas: true,
});

export const createDefaultView = () => ({
  pan: { x: 0, y: 0 },
  zoom: 1,
  selectedSectionId: null,
  selectedTaskId: null,
  sidebarOpen: true,
  inspectorOpen: true,
  expanded: {},
});

export const createDefaultFilters = () => ({
  query: '',
  statuses: [],
  priorities: [],
  urgentOnly: false,
  hideDone: false,
});

/** Documento inicial: un espacio de trabajo completamente vacío. */
export const createEmptyDocument = () => {
  const doc = {
    version: SCHEMA_VERSION,
    workspace: {
      id: createId('ws'),
      name: 'Mi espacio de trabajo',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    },
    sections: [],
    tasks: [],
    trash: [],
    settings: createDefaultSettings(),
    view: createDefaultView(),
    filters: createDefaultFilters(),
  };
  const activeMonthId = currentMonthId();

  return {
    ...doc,
    activeMonthId,
    months: [createMonthSnapshot(doc, activeMonthId)],
    monthlyTemplate: null,
  };
};

/**
 * Contenido de ejemplo. No se carga nunca de forma automática: el usuario lo
 * pide desde el estado vacío o desde Ajustes.
 */
export const createSampleDocument = () => {
  const doc = createEmptyDocument();
  doc.workspace.name = 'Espacio de ejemplo';

  const trabajo = createSection({ title: 'Trabajo', x: 0, y: 0, order: 0, color: '' });
  const personal = createSection({ title: 'Personal', x: 0, y: 320, order: 1, color: '#4b8f63' });
  const clientes = createSection({
    title: 'Clientes',
    parentId: trabajo.id,
    x: 420,
    y: -40,
    order: 0,
    color: '#8b5cf6',
  });
  const producto = createSection({
    title: 'Producto',
    parentId: trabajo.id,
    x: 420,
    y: 200,
    order: 1,
    color: '#f43f5e',
  });

  doc.sections = [trabajo, personal, clientes, producto];

  const build = (section, titles) =>
    titles.map((entry, index) => ({
      ...createTask({ sectionId: section.id, title: entry.title, order: index }),
      ...entry,
      sectionId: section.id,
      order: index,
    }));

  doc.tasks = [
    ...build(trabajo, [
      { title: 'Preparar el sprint backlog', priority: 'high', status: 'in_progress' },
      { title: 'Revisar las notas de onboarding', priority: 'medium' },
    ]),
    ...build(clientes, [
      { title: 'Responder la propuesta', priority: 'high', urgent: true },
      { title: 'Enviar el mockup final', priority: 'medium', status: 'done' },
    ]),
    ...build(producto, [{ title: 'Actualizar el cronograma', priority: 'low' }]),
    ...build(personal, [{ title: 'Organizar el fin de semana', priority: 'low' }]),
  ].map((task) => ({
    ...task,
    completedAt: task.status === 'done' ? nowIso() : null,
  }));

  doc.view.selectedSectionId = trabajo.id;
  doc.view.expanded = { [trabajo.id]: true };
  doc.months = [createMonthSnapshot(doc)];

  return doc;
};
