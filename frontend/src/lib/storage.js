/**
 * Persistencia local del documento.
 *
 * El cliente es *local-first*: `localStorage` es la fuente de verdad y cada
 * cambio se escribe de inmediato, así que la app funciona sin backend y nunca
 * se queda esperando a la red. El documento es además exportable en JSON con
 * la misma forma que espera la API de Django.
 */

import {
  LEGACY_DEFAULT_THEME,
  LEGACY_SECTION_COLORS,
  LEGACY_THEME_MAP,
  PREVIOUS_DEFAULT_THEME,
  SCHEMA_VERSION,
  STORAGE_KEY,
  THEME_PRESETS,
  THEME_REVISION,
  ZOOM_MAX,
  ZOOM_MIN,
} from './constants';
import {
  createDefaultFilters,
  createDefaultSettings,
  createDefaultView,
  createEmptyDocument,
  createSection,
  createTask,
} from './document';
import { computeTidyLayout } from './tree';
import { currentMonthId, isMonthId } from './months';
import { clamp, createId, nowIso } from './utils';
import { normalizeBehavior, normalizeBehaviorState } from './behavior';
import { normalizeIcon } from './icons';

const LEGACY_STORAGE_KEY = 'infinite-canvas-workspace-v1';
const LAST_ACCOUNT_KEY = `${STORAGE_KEY}:last-account`;

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

const asArray = (value) => (Array.isArray(value) ? value : []);

const asString = (value, fallback = '') => (typeof value === 'string' ? value : fallback);

const asNumber = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback);

const asBool = (value, fallback = false) => (typeof value === 'boolean' ? value : fallback);

const asColor = (value, fallback = '') =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

// Colores de categoría de la paleta anterior → su equivalente en la paleta armónica.
const SECTION_COLOR_UPGRADE = new Map(Object.entries(LEGACY_SECTION_COLORS));
const sectionColor = (value) => {
  const color = asColor(value);
  return SECTION_COLOR_UPGRADE.get(color.toLowerCase()) ?? color;
};

const normalizeSection = (raw, index) => {
  if (!isObject(raw) || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
    title: asString(raw.title, 'Categoría sin nombre'),
    notes: asString(raw.notes),
    color: sectionColor(raw.color),
    x: asNumber(raw.x),
    y: asNumber(raw.y),
    width: clamp(asNumber(raw.width, 300), 240, 520),
    collapsed: asBool(raw.collapsed),
    // Icono (emoji) junto al nombre.
    ...(normalizeIcon(raw.icon) ? { icon: normalizeIcon(raw.icon) } : {}),
    // Subcategoría con color propio (si no, usa un tono de su familia).
    ...(raw.ownColor === true ? { ownColor: true } : {}),
    // Cuadro gestionado automáticamente por KEISON (carril separado).
    ...(raw.origin === 'keison' ? { origin: 'keison' } : {}),
    ...(typeof raw.keisonKey === 'string' && raw.keisonKey ? { keisonKey: raw.keisonKey } : {}),
    // Comportamiento (lista, hábito, compromiso semanal…) y su historial de periodos.
    ...(isObject(raw.behavior) ? {
      behavior: normalizeBehavior(raw.behavior),
      behaviorState: normalizeBehaviorState(raw.behaviorState),
    } : {}),
    order: asNumber(raw.order, index),
    createdAt: asString(raw.createdAt, nowIso()),
    updatedAt: asString(raw.updatedAt, nowIso()),
  };
};

const normalizeTask = (raw, index) => {
  if (!isObject(raw) || typeof raw.id !== 'string' || typeof raw.sectionId !== 'string') return null;
  const status = ['not_started', 'in_progress', 'done', 'blocked'].includes(raw.status)
    ? raw.status
    : 'not_started';

  return {
    id: raw.id,
    sectionId: raw.sectionId,
    parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
    title: asString(raw.title, 'Tarea sin nombre'),
    notes: asString(raw.notes),
    status,
    priority: ['low', 'medium', 'high'].includes(raw.priority) ? raw.priority : 'medium',
    urgent: asBool(raw.urgent),
    due: typeof raw.due === 'string' && raw.due ? raw.due : null,
    tags: asArray(raw.tags).filter((tag) => typeof tag === 'string'),
    // Lista de compras: «hoy no» (se salta en esta compra sin borrarlo).
    ...(raw.skip === true ? { skip: true } : {}),
    // Clave estable para tareas sincronizadas por KEISON.
    ...(typeof raw.keisonItemKey === 'string' && raw.keisonItemKey ? { keisonItemKey: raw.keisonItemKey } : {}),
    order: asNumber(raw.order, index),
    createdAt: asString(raw.createdAt, nowIso()),
    updatedAt: asString(raw.updatedAt, nowIso()),
    completedAt: status === 'done' ? asString(raw.completedAt, nowIso()) : null,
  };
};

const normalizeMonth = (raw, id) => {
  const sections = asArray(raw.sections).map(normalizeSection).filter(Boolean);
  const sectionIds = new Set(sections.map((section) => section.id));
  for (const section of sections) {
    if (section.parentId && !sectionIds.has(section.parentId)) section.parentId = null;
  }
  const sectionsById = new Map(sections.map((section) => [section.id, section]));
  for (const section of sections) {
    const seen = new Set([section.id]);
    let cursor = section.parentId ? sectionsById.get(section.parentId) : null;
    while (cursor) {
      if (seen.has(cursor.id)) {
        section.parentId = null;
        break;
      }
      seen.add(cursor.id);
      cursor = cursor.parentId ? sectionsById.get(cursor.parentId) : null;
    }
  }

  const tasks = asArray(raw.tasks)
    .map(normalizeTask)
    .filter((task) => task && sectionIds.has(task.sectionId));
  const taskIds = new Set(tasks.map((task) => task.id));
  for (const task of tasks) {
    if (task.parentId && !taskIds.has(task.parentId)) task.parentId = null;
  }

  const view = { ...createDefaultView(), ...(isObject(raw.view) ? raw.view : {}) };
  view.pan = isObject(view.pan)
    ? { x: asNumber(view.pan.x), y: asNumber(view.pan.y) }
    : { x: 0, y: 0 };
  view.zoom = clamp(asNumber(view.zoom, 1), ZOOM_MIN, ZOOM_MAX);
  view.expanded = isObject(view.expanded) ? view.expanded : {};
  if (!sectionIds.has(view.selectedSectionId)) view.selectedSectionId = null;
  if (!taskIds.has(view.selectedTaskId)) view.selectedTaskId = null;

  return {
    id,
    sections,
    tasks,
    trash: asArray(raw.trash).filter(
      (entry) => isObject(entry) && typeof entry.id === 'string' && isObject(entry.payload),
    ),
    view,
  };
};

/**
 * Convierte cualquier entrada (archivo importado, `localStorage` de una
 * versión anterior, datos corruptos) en un documento válido. Descarta las
 * referencias rotas en lugar de dejar que rompan la interfaz.
 */
export const normalizeDocument = (raw) => {
  const base = createEmptyDocument();
  if (!isObject(raw)) return base;

  const sections = asArray(raw.sections).map(normalizeSection).filter(Boolean);
  const sectionIds = new Set(sections.map((section) => section.id));

  // Un padre inexistente convierte la sección en raíz; así nada desaparece.
  for (const section of sections) {
    if (section.parentId && !sectionIds.has(section.parentId)) section.parentId = null;
  }

  // Rompe ciclos de parentesco heredados de datos manipulados a mano.
  const byId = new Map(sections.map((section) => [section.id, section]));
  for (const section of sections) {
    const seen = new Set([section.id]);
    let cursor = section.parentId ? byId.get(section.parentId) : null;
    while (cursor) {
      if (seen.has(cursor.id)) {
        section.parentId = null;
        break;
      }
      seen.add(cursor.id);
      cursor = cursor.parentId ? byId.get(cursor.parentId) : null;
    }
  }

  const tasks = asArray(raw.tasks)
    .map(normalizeTask)
    .filter((task) => task && sectionIds.has(task.sectionId));
  const taskIds = new Set(tasks.map((task) => task.id));
  for (const task of tasks) {
    if (task.parentId && !taskIds.has(task.parentId)) task.parentId = null;
  }

  const settings = { ...base.settings, ...(isObject(raw.settings) ? raw.settings : {}) };
  settings.theme = { ...base.settings.theme, ...(isObject(settings.theme) ? settings.theme : {}) };
  settings.theme.primary = asColor(settings.theme.primary, base.settings.theme.primary);
  settings.theme.secondary = asColor(settings.theme.secondary, base.settings.theme.secondary);
  settings.theme.surface = asColor(settings.theme.surface, base.settings.theme.surface);
  settings.theme.tertiary = asColor(settings.theme.tertiary, base.settings.theme.tertiary);
  // El antiguo tema verde oscuro predeterminado pasa al nuevo tema pastel.
  const legacy = LEGACY_DEFAULT_THEME;
  if (
    settings.theme.primary.toLowerCase() === legacy.primary &&
    settings.theme.secondary.toLowerCase() === legacy.secondary &&
    settings.theme.surface.toLowerCase() === legacy.surface
  ) {
    settings.theme = { ...base.settings.theme };
  }
  // Los temas pastel anteriores pasan a su equivalente armónico.
  const upgraded = LEGACY_THEME_MAP[`${settings.theme.primary.toLowerCase()}|${settings.theme.surface.toLowerCase()}`];
  const preset = upgraded && THEME_PRESETS.find((item) => item.name === upgraded);
  if (preset) {
    settings.theme = {
      primary: preset.primary,
      secondary: preset.secondary,
      tertiary: preset.tertiary,
      surface: preset.surface,
    };
  }
  // Identidad KEFAI Calm-Tech: quien seguía con el antiguo tema predeterminado (Índigo o naranja) pasa una vez a Salvia;
  // cualquier otro tema elegido se respeta.
  // Identidad KEFAI Crimson Ink: migración única desde antiguos temas predeterminados (naranja, salvia o Noche heredado).
  if (!(Number(raw.settings?.themeRevision) >= THEME_REVISION)) {
    const previous = THEME_PRESETS.find((item) => item.name === PREVIOUS_DEFAULT_THEME);
    const prim = settings.theme.primary.toLowerCase();
    const surf = settings.theme.surface.toLowerCase();
    const legacyDefaultPrimaries = new Set(['#f5865f', '#3b6b56', '#7fb095', '#8b93f8', '#b5a8f5']);
    const legacyDefaultSurfaces = new Set(['#16110f', '#131614', '#12141c', '#f5f3ee', '#fbf7f4']);
    if (
      legacyDefaultPrimaries.has(prim) ||
      legacyDefaultSurfaces.has(surf) ||
      (previous && prim === previous.primary && surf === previous.surface)
    ) {
      settings.theme = { ...base.settings.theme };
    }
  }
  settings.themeRevision = THEME_REVISION;
  settings.pomodoro = {
    ...base.settings.pomodoro,
    ...(isObject(settings.pomodoro) ? settings.pomodoro : {}),
  };

  const view = { ...base.view, ...(isObject(raw.view) ? raw.view : {}) };
  view.pan = isObject(view.pan)
    ? { x: asNumber(view.pan.x), y: asNumber(view.pan.y) }
    : { x: 0, y: 0 };
  view.zoom = clamp(asNumber(view.zoom, 1), ZOOM_MIN, ZOOM_MAX);
  view.expanded = isObject(view.expanded) ? view.expanded : {};
  if (!sectionIds.has(view.selectedSectionId)) view.selectedSectionId = null;
  if (!taskIds.has(view.selectedTaskId)) view.selectedTaskId = null;

  const monthIds = new Set();
  const months = asArray(raw.months)
    .filter((month) => isObject(month) && isMonthId(month.id) && !monthIds.has(month.id))
    .map((month) => {
      monthIds.add(month.id);
      return normalizeMonth(month, month.id);
    });
  const activeMonthId =
    isMonthId(raw.activeMonthId) ? raw.activeMonthId : currentMonthId();
  if (!monthIds.has(activeMonthId)) {
    months.push(normalizeMonth({ sections, tasks, trash: raw.trash, view }, activeMonthId));
  }

  let monthlyTemplate = null;
  if (isObject(raw.monthlyTemplate)) {
    const sourceMonthId = isMonthId(raw.monthlyTemplate.sourceMonthId)
      ? raw.monthlyTemplate.sourceMonthId
      : activeMonthId;
    const template = normalizeMonth(raw.monthlyTemplate, sourceMonthId);
    monthlyTemplate = {
      sourceMonthId,
      savedAt: asString(raw.monthlyTemplate.savedAt, nowIso()),
      sections: template.sections,
      tasks: template.tasks,
    };
  }

  return {
    version: SCHEMA_VERSION,
    workspace: {
      id: asString(raw.workspace?.id, createId('ws')),
      name: asString(raw.workspace?.name, 'Mi espacio de trabajo'),
      createdAt: asString(raw.workspace?.createdAt, nowIso()),
      updatedAt: nowIso(),
    },
    sections,
    tasks,
    trash: asArray(raw.trash).filter(
      (entry) => isObject(entry) && typeof entry.id === 'string' && isObject(entry.payload),
    ),
    settings: { ...createDefaultSettings(), ...settings },
    view: { ...createDefaultView(), ...view },
    filters: { ...createDefaultFilters(), ...(isObject(raw.filters) ? raw.filters : {}) },
    months,
    activeMonthId,
    monthlyTemplate,
  };
};

const migrateLegacyDocument = (raw) => {
  const doc = createEmptyDocument();
  const sectionIdMap = new Map();
  const claimedSectionIds = new Set();
  const claimedTaskIds = new Set();
  const legacySections = asArray(raw.sections);

  const addSection = (legacy, parentId = null, order = 0) => {
    if (!isObject(legacy)) return;
    const id = typeof legacy.id === 'string' && !claimedSectionIds.has(legacy.id)
      ? legacy.id
      : createId('sec');
    claimedSectionIds.add(id);
    if (typeof legacy.id === 'string') sectionIdMap.set(legacy.id, id);
    doc.sections.push({
      ...createSection({
        parentId,
        title: asString(legacy.title, 'Sección sin nombre'),
        x: asNumber(legacy.x),
        y: asNumber(legacy.y),
        order,
      }),
      id,
      notes: asString(legacy.notes),
      color: asString(legacy.color),
      width: asNumber(legacy.width, 300),
    });

    for (const [taskOrder, legacyTask] of asArray(legacy.tasks).entries()) {
      if (!isObject(legacyTask)) continue;
      const taskId =
        typeof legacyTask.id === 'string' && !claimedTaskIds.has(legacyTask.id)
          ? legacyTask.id
          : createId('task');
      claimedTaskIds.add(taskId);
      const oldPriority = asString(legacyTask.priority, 'Media');
      const priority = { Baja: 'low', Media: 'medium', Alta: 'high', Crítica: 'high' }[oldPriority] ?? 'medium';
      let due = null;
      if (typeof legacyTask.reminderAt === 'string' && legacyTask.reminderAt) {
        const date = new Date(legacyTask.reminderAt);
        if (!Number.isNaN(date.getTime())) due = date.toISOString().slice(0, 10);
      }
      doc.tasks.push({
        ...createTask({
          sectionId: id,
          title: asString(legacyTask.text, 'Tarea sin nombre'),
          order: taskOrder,
        }),
        id: taskId,
        notes: asString(legacyTask.notes),
        status: legacyTask.done === true ? 'done' : 'not_started',
        priority,
        urgent: asBool(legacyTask.urgent),
        due,
        tags: asArray(legacyTask.tags).filter((tag) => typeof tag === 'string'),
        completedAt: legacyTask.done === true ? asString(legacyTask.completedAt, nowIso()) : null,
      });
    }

    for (const [childOrder, child] of asArray(legacy.children).entries()) {
      addSection(child, id, childOrder);
    }
  };

  legacySections.forEach((section, index) => addSection(section, null, index));
  const normalized = normalizeDocument({
    ...doc,
    workspace: { ...doc.workspace, name: 'Mi espacio de trabajo' },
    view: {
      ...doc.view,
      pan: {
        x: asNumber(raw.pan?.x),
        y: asNumber(raw.pan?.y),
      },
      zoom: asNumber(raw.zoom, 1),
      selectedSectionId: sectionIdMap.get(raw.selectedSectionId) ?? null,
      sidebarOpen: true,
      inspectorOpen: true,
    },
    settings: {
      ...doc.settings,
      theme: {
        primary: asString(raw.theme?.primary, doc.settings.theme.primary),
        secondary: asString(raw.theme?.secondary, doc.settings.theme.secondary),
        surface: asString(raw.theme?.surface, doc.settings.theme.surface),
      },
    },
  });
  normalized.sections = computeTidyLayout(normalized.sections, normalized.tasks);

  normalized.trash = asArray(raw.trash)
    .filter((item) => isObject(item) && typeof item.id === 'string' && typeof item.text === 'string')
    .map((item) => {
      const restoredTask = {
        ...createTask({
          sectionId: sectionIdMap.get(item.sectionId) ?? '',
          title: item.text,
        }),
        id: typeof item.id === 'string' ? item.id : createId('task'),
        status: item.done === true ? 'done' : 'not_started',
        priority: { Baja: 'low', Media: 'medium', Alta: 'high', Crítica: 'high' }[item.priority] ?? 'medium',
        due: typeof item.reminderAt === 'string' ? item.reminderAt.slice(0, 10) : null,
      };
      return {
        id: createId('trash'),
        kind: 'task',
        label: item.text,
        deletedAt: nowIso(),
        payload: { sections: [], tasks: [restoredTask] },
      };
    });

  return normalized;
};

/** Lee el documento guardado. Devuelve `null` si no hay nada que restaurar. */
export const workspaceStorageKey = (userId = null) =>
  userId === null ? STORAGE_KEY : `${STORAGE_KEY}:user:${userId}`;

export const loadRememberedAccount = () => {
  try {
    const value = JSON.parse(window.localStorage.getItem(LAST_ACCOUNT_KEY) ?? 'null');
    return value && Number.isInteger(value.id) && typeof value.username === 'string'
      ? value
      : null;
  } catch (error) {
    console.warn('[kefai] No se pudo leer la cuenta local recordada:', error);
    return null;
  }
};

export const rememberAccount = (user) => {
  try {
    window.localStorage.setItem(
      LAST_ACCOUNT_KEY,
      JSON.stringify({ id: user.id, username: user.username, email: user.email }),
    );
  } catch (error) {
    console.warn('[kefai] No se pudo recordar la cuenta en este dispositivo:', error);
  }
};

export const forgetRememberedAccount = () => {
  try {
    window.localStorage.removeItem(LAST_ACCOUNT_KEY);
  } catch (error) {
    console.warn('[kefai] No se pudo quitar la cuenta local recordada:', error);
  }
};

const syncStorageKey = (key) => `${key}:sync`;

export const loadSyncMetadata = (key) => {
  try {
    const raw = window.localStorage.getItem(syncStorageKey(key));
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    console.warn('[kefai] No se pudo leer el estado de sincronización:', error);
    return null;
  }
};

export const saveSyncMetadata = (key, metadata) => {
  try {
    window.localStorage.setItem(syncStorageKey(key), JSON.stringify(metadata));
  } catch (error) {
    console.error('[kefai] No se pudo guardar el estado de sincronización:', error);
  }
};

export const loadDocument = (storageKey = STORAGE_KEY) => {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      if (storageKey !== STORAGE_KEY) return null;
      const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return null;
      const migrated = migrateLegacyDocument(JSON.parse(legacyRaw));
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(migrated));
      } catch (error) {
        console.warn('[kefai] No se pudo guardar la migración del workspace:', error);
      }
      return migrated;
    }
    return normalizeDocument(JSON.parse(raw));
  } catch (error) {
    console.warn('[kefai] No se pudo leer el workspace guardado:', error);
    return null;
  }
};

/** Escribe el documento. Devuelve `{ ok, error }` para poder avisar en la UI. */
export const saveDocument = (doc, storageKey = STORAGE_KEY) => {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(doc));
    return { ok: true, savedAt: Date.now() };
  } catch (error) {
    console.error('[kefai] No se pudo guardar el workspace:', error);
    return { ok: false, error };
  }
};

export const clearDocument = (storageKey = STORAGE_KEY) => {
  try {
    window.localStorage.removeItem(storageKey);
  } catch (error) {
    console.warn('[kefai] No se pudo limpiar el almacenamiento:', error);
  }
};

export const exportDocument = (doc) => {
  const payload = JSON.stringify({ ...doc, exportedAt: nowIso() }, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);

  anchor.href = url;
  anchor.download = `kefai-${stamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

export const readDocumentFile = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        resolve(normalizeDocument(JSON.parse(String(reader.result))));
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
