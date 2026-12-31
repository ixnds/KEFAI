/**
 * Reductor único del workspace.
 *
 * Todas las mutaciones pasan por aquí, lo que da tres garantías:
 *  - un solo punto desde el que persistir (ver `useWorkspace`),
 *  - un historial de deshacer/rehacer coherente,
 *  - nada se borra de verdad sin pasar antes por la papelera.
 */

import { WORLD_BOUNDS, ZOOM_MAX, ZOOM_MIN } from '../lib/constants';
import { nextRootColor } from '../lib/palette';
import {
  createEmptyDocument,
  createSection,
  createTask,
  createDefaultView,
} from '../lib/document';
import {
  childSections,
  computeTidyLayout,
  descendantSectionIds,
  findFreeSpot,
  getSection,
  getTask,
  isDescendantOf,
  nextOrder,
  sectionTasks,
  subtasksOf,
} from '../lib/tree';
import {
  createMonthFromTemplate,
  isMonthId,
  syncActiveMonth,
} from '../lib/months';
import { clamp, createId, nowIso } from '../lib/utils';
import {
  applyRollovers,
  behaviorStateFor,
  normalizeBehavior,
  resetSectionNow,
} from '../lib/behavior';
import { applyKeisonSync } from '../lib/keisonSync';

const HISTORY_LIMIT = 80;

/** Acciones que entran en el historial de deshacer. */
const UNDOABLE = new Set([
  'section/create',
  'section/update',
  'section/delete',
  'section/duplicate',
  'section/reorder',
  'section/reparent',
  'section/behavior',
  'behavior/resetNow',
  'sections/layout',
  'sections/arrange',
  'keison/syncCards',
  'task/create',
  'task/update',
  'task/toggle',
  'task/skip',
  'task/delete',
  'task/duplicate',
  'task/reorder',
  'task/relocate',
  'trash/restore',
  'trash/purge',
  'trash/empty',
  'workspace/rename',
  'month/create',
  'month/select',
  'month/templateSave',
]);

const dataSlice = (doc) => ({
  workspace: doc.workspace,
  sections: doc.sections,
  tasks: doc.tasks,
  trash: doc.trash,
  months: doc.months,
  activeMonthId: doc.activeMonthId,
  monthlyTemplate: doc.monthlyTemplate,
});

const touch = (entity) => ({ ...entity, updatedAt: nowIso() });

const replaceById = (items, id, updater) =>
  items.map((item) => (item.id === id ? touch(updater(item)) : item));

const trashEntry = (kind, label, payload) => ({
  id: createId('trash'),
  kind,
  label,
  deletedAt: nowIso(),
  payload,
});

/** Elige qué seleccionar cuando desaparece la sección activa. */
const fallbackSectionId = (sections, removedIds, previous) => {
  if (!removedIds.includes(previous)) return previous;
  const survivors = sections.filter((section) => !removedIds.includes(section.id));
  return survivors[0]?.id ?? null;
};

const reorderWithin = (items, id, direction) => {
  const sorted = [...items].sort((a, b) => a.order - b.order);
  const index = sorted.findIndex((item) => item.id === id);
  const target = index + direction;
  if (index === -1 || target < 0 || target >= sorted.length) return null;

  const swapped = [...sorted];
  [swapped[index], swapped[target]] = [swapped[target], swapped[index]];
  return new Map(swapped.map((item, position) => [item.id, position]));
};

/* ------------------------------------------------------------------ *
 * Reductor del documento
 * ------------------------------------------------------------------ */

export function documentReducer(doc, action) {
  switch (action.type) {
    /* --- Secciones --------------------------------------------------- */

    case 'section/create': {
      const { parentId = null, title, position = null, select = true } = action.payload ?? {};
      const siblings = childSections(doc.sections, parentId);
      const spot = findFreeSpot(doc.sections, doc.tasks, { parentId, preferred: position });

      const section = createSection({
        parentId,
        title: (title ?? '').trim() || (parentId ? 'Nueva subcategoría' : 'Nueva categoría'),
        x: clamp(spot.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX),
        y: clamp(spot.y, WORLD_BOUNDS.minY, WORLD_BOUNDS.maxY),
        order: nextOrder(siblings),
        // Las subcategorías heredan un tono del color de su categoría (lib/palette.js).
        color: parentId ? '' : nextRootColor(doc.sections),
      });

      return {
        ...doc,
        sections: [
          ...doc.sections.map((item) =>
            item.id === parentId && item.collapsed
              ? touch({ ...item, collapsed: false })
              : item,
          ),
          section,
        ],
        view: {
          ...doc.view,
          selectedSectionId: select ? section.id : doc.view.selectedSectionId,
          selectedTaskId: select ? null : doc.view.selectedTaskId,
          inspectorOpen: select ? true : doc.view.inspectorOpen,
          expanded: parentId ? { ...doc.view.expanded, [parentId]: true } : doc.view.expanded,
        },
      };
    }

    case 'section/update': {
      const { id, patch } = action.payload;
      if (!getSection(doc.sections, id)) return doc;

      const safePatch = { ...patch };
      if ('title' in safePatch) safePatch.title = safePatch.title ?? '';
      if ('width' in safePatch) safePatch.width = clamp(safePatch.width, 240, 520);

      return { ...doc, sections: replaceById(doc.sections, id, (s) => ({ ...s, ...safePatch })) };
    }

    // Movimiento en vivo durante el arrastre: fuera del historial para no
    // llenarlo con un paso por fotograma (`section/dragCommit` lo abre).
    case 'section/move': {
      const { id, x, y } = action.payload;
      return {
        ...doc,
        sections: doc.sections.map((section) =>
          section.id === id
            ? {
                ...section,
                x: clamp(x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX),
                y: clamp(y, WORLD_BOUNDS.minY, WORLD_BOUNDS.maxY),
              }
            : section,
        ),
      };
    }

    case 'section/resize': {
      const { id, width } = action.payload;
      return {
        ...doc,
        sections: doc.sections.map((section) =>
          section.id === id ? { ...section, width: clamp(width, 240, 520) } : section,
        ),
      };
    }

    case 'section/dragCommit':
      return { ...doc, sections: replaceById(doc.sections, action.payload.id, (s) => s) };

    case 'section/delete': {
      const { id } = action.payload;
      const section = getSection(doc.sections, id);
      if (!section) return doc;

      const removedIds = descendantSectionIds(doc.sections, id);
      const removedSet = new Set(removedIds);
      const removedSections = doc.sections.filter((item) => removedSet.has(item.id));
      const removedTasks = doc.tasks.filter((task) => removedSet.has(task.sectionId));
      const sections = doc.sections.filter((item) => !removedSet.has(item.id));

      return {
        ...doc,
        sections,
        tasks: doc.tasks.filter((task) => !removedSet.has(task.sectionId)),
        trash: [
          trashEntry('section', section.title, { sections: removedSections, tasks: removedTasks }),
          ...doc.trash,
        ],
        view: {
          ...doc.view,
          selectedSectionId: fallbackSectionId(doc.sections, removedIds, doc.view.selectedSectionId),
          selectedTaskId: removedTasks.some((task) => task.id === doc.view.selectedTaskId)
            ? null
            : doc.view.selectedTaskId,
        },
      };
    }

    case 'section/duplicate': {
      const { id } = action.payload;
      const origin = getSection(doc.sections, id);
      if (!origin) return doc;

      const ids = descendantSectionIds(doc.sections, id);
      const idMap = new Map(ids.map((sectionId) => [sectionId, createId('sec')]));

      const clonedSections = doc.sections
        .filter((section) => idMap.has(section.id))
        .map((section) => ({
          ...section,
          id: idMap.get(section.id),
          parentId: idMap.get(section.parentId) ?? section.parentId,
          title: section.id === id ? `${section.title} (copia)` : section.title,
          x: section.x + (section.id === id ? 40 : 0),
          y: section.y + 40,
          order: section.id === id ? nextOrder(childSections(doc.sections, origin.parentId)) : section.order,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        }));

      const taskIdMap = new Map();
      const clonedTasks = doc.tasks
        .filter((task) => idMap.has(task.sectionId))
        .map((task) => {
          const cloneId = createId('task');
          taskIdMap.set(task.id, cloneId);
          return { ...task, id: cloneId, sectionId: idMap.get(task.sectionId), createdAt: nowIso() };
        })
        .map((task) => ({ ...task, parentId: task.parentId ? taskIdMap.get(task.parentId) ?? null : null }));

      return {
        ...doc,
        sections: [...doc.sections, ...clonedSections],
        tasks: [...doc.tasks, ...clonedTasks],
        view: { ...doc.view, selectedSectionId: idMap.get(id), selectedTaskId: null },
      };
    }

    case 'section/reorder': {
      const { id, direction } = action.payload;
      const section = getSection(doc.sections, id);
      if (!section) return doc;

      const orders = reorderWithin(childSections(doc.sections, section.parentId), id, direction);
      if (!orders) return doc;

      return {
        ...doc,
        sections: doc.sections.map((item) =>
          orders.has(item.id) ? { ...item, order: orders.get(item.id) } : item,
        ),
      };
    }

    case 'section/reparent': {
      const { id, parentId } = action.payload;
      const next = parentId || null;
      if (id === next) return doc;
      if (!getSection(doc.sections, id)) return doc;
      // Evita que una sección quede colgando dentro de su propia descendencia.
      if (next && isDescendantOf(doc.sections, next, id)) return doc;

      return {
        ...doc,
        sections: replaceById(doc.sections, id, (section) => ({
          ...section,
          parentId: next,
          order: nextOrder(childSections(doc.sections, next)),
        })),
        view: next ? { ...doc.view, expanded: { ...doc.view.expanded, [next]: true } } : doc.view,
      };
    }

    /* --- Comportamiento ------------------------------------------------ */

    case 'section/behavior': {
      const { id, behavior } = action.payload;
      const section = getSection(doc.sections, id);
      if (!section) return doc;
      const previous = section.behavior ? normalizeBehavior(section.behavior) : null;
      const next = normalizeBehavior({ ...previous, ...behavior });
      return {
        ...doc,
        sections: replaceById(doc.sections, id, (item) => ({
          ...item,
          behavior: next,
          behaviorState: behaviorStateFor(previous, next, item.behaviorState),
        })),
      };
    }

    // Reinicio automático de los periodos vencidos (fuera del historial de deshacer).
    case 'behavior/rollover': {
      const result = applyRollovers(doc.sections, doc.tasks, new Date(action.payload?.now ?? Date.now()));
      return result ? { ...doc, sections: result.sections, tasks: result.tasks } : doc;
    }

    case 'behavior/resetNow': {
      const section = getSection(doc.sections, action.payload.id);
      if (!section) return doc;
      if (normalizeBehavior(section.behavior).mode === 'shopping') {
        // Terminar compra: todos los pasillos vuelven a «por comprar» y se guarda el viaje.
        const ids = new Set(descendantSectionIds(doc.sections, section.id));
        const items = doc.tasks.filter((task) => ids.has(task.sectionId) && !task.parentId);
        const state = section.behaviorState ?? { history: [] };
        const trip = {
          key: new Date().toISOString().slice(0, 16),
          done: items.filter((task) => task.status === 'done').length,
          total: items.filter((task) => !task.skip).length,
        };
        const stamp = nowIso();
        return {
          ...doc,
          sections: replaceById(doc.sections, section.id, (item) => ({
            ...item,
            behaviorState: { periodKey: null, history: [...(state.history ?? []), trip].slice(-52) },
          })),
          tasks: doc.tasks.map((task) => {
            if (!ids.has(task.sectionId) || (task.status !== 'done' && !task.skip)) return task;
            const { skip, ...rest } = task;
            return { ...rest, status: 'not_started', completedAt: null, updatedAt: stamp };
          }),
        };
      }
      const result = resetSectionNow(section, doc.tasks);
      return {
        ...doc,
        sections: doc.sections.map((item) => (item.id === section.id ? touch(result.section) : item)),
        tasks: result.tasks,
      };
    }

    // Distribución automática: posiciones (y ancho común) calculadas en lib/layout.js.
    case 'sections/arrange': {
      const placed = new Map((action.payload?.positions ?? []).map((item) => [item.id, item]));
      if (!placed.size) return doc;
      return {
        ...doc,
        sections: doc.sections.map((section) => {
          const target = placed.get(section.id);
          if (!target) return section;
          return touch({
            ...section,
            x: clamp(target.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX),
            y: clamp(target.y, WORLD_BOUNDS.minY, WORLD_BOUNDS.maxY),
            ...(target.width ? { width: clamp(target.width, 240, 520) } : {}),
          });
        }),
      };
    }

    case 'sections/layout':
      return { ...doc, sections: computeTidyLayout(doc.sections, doc.tasks) };

    case 'keison/syncCards': {
      const result = applyKeisonSync(doc, action.payload);
      return {
        ...doc,
        sections: result.sections,
        tasks: result.tasks,
      };
    }

    /* --- Tareas ------------------------------------------------------ */

    case 'task/create': {
      const { sectionId, parentId = null, title, select = false } = action.payload;
      const clean = (title ?? '').trim();
      if (!sectionId || !clean || !getSection(doc.sections, sectionId)) return doc;

      const siblings = parentId ? subtasksOf(doc.tasks, parentId) : sectionTasks(doc.tasks, sectionId);
      const task = createTask({ sectionId, parentId, title: clean, order: nextOrder(siblings) });

      return {
        ...doc,
        tasks: [...doc.tasks, task],
        view: select
          ? { ...doc.view, selectedTaskId: task.id, selectedSectionId: sectionId, inspectorOpen: true }
          : doc.view,
      };
    }

    case 'task/update': {
      const { id, patch } = action.payload;
      const task = getTask(doc.tasks, id);
      if (!task) return doc;

      const safePatch = { ...patch };
      if ('title' in safePatch && !String(safePatch.title).trim()) {
        delete safePatch.title;
      }
      if ('status' in safePatch) {
        safePatch.completedAt = safePatch.status === 'done' ? task.completedAt ?? nowIso() : null;
      }

      return { ...doc, tasks: replaceById(doc.tasks, id, (item) => ({ ...item, ...safePatch })) };
    }

    case 'task/toggle': {
      const { id } = action.payload;
      const task = getTask(doc.tasks, id);
      if (!task) return doc;

      const done = task.status !== 'done';
      const subtaskIds = new Set(subtasksOf(doc.tasks, id).map((item) => item.id));

      return {
        ...doc,
        tasks: doc.tasks.map((item) => {
          // Completar una tarea completa también sus subtareas.
          if (item.id !== id && !(done && subtaskIds.has(item.id))) return item;
          const { skip, ...rest } = item;
          return touch({
            ...rest,
            status: done ? 'done' : 'not_started',
            completedAt: done ? nowIso() : null,
          });
        }),
      };
    }

    // Lista de compras: «hoy no» / volver a necesitarlo.
    case 'task/skip': {
      const { id } = action.payload;
      const task = getTask(doc.tasks, id);
      if (!task) return doc;
      return {
        ...doc,
        tasks: replaceById(doc.tasks, id, ({ skip, ...item }) => (skip
          ? item
          : { ...item, skip: true, status: 'not_started', completedAt: null })),
      };
    }

    case 'task/delete': {
      const { id } = action.payload;
      const task = getTask(doc.tasks, id);
      if (!task) return doc;

      const removed = [task, ...subtasksOf(doc.tasks, id)];
      const removedSet = new Set(removed.map((item) => item.id));

      return {
        ...doc,
        tasks: doc.tasks.filter((item) => !removedSet.has(item.id)),
        trash: [trashEntry('task', task.title, { sections: [], tasks: removed }), ...doc.trash],
        view: {
          ...doc.view,
          selectedTaskId: removedSet.has(doc.view.selectedTaskId) ? null : doc.view.selectedTaskId,
        },
      };
    }

    case 'task/duplicate': {
      const { id } = action.payload;
      const task = getTask(doc.tasks, id);
      if (!task) return doc;

      const siblings = task.parentId
        ? subtasksOf(doc.tasks, task.parentId)
        : sectionTasks(doc.tasks, task.sectionId);
      const clone = {
        ...task,
        id: createId('task'),
        title: `${task.title} (copia)`,
        order: nextOrder(siblings),
        status: 'not_started',
        completedAt: null,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };

      return { ...doc, tasks: [...doc.tasks, clone], view: { ...doc.view, selectedTaskId: clone.id } };
    }

    case 'task/reorder': {
      const { id, direction } = action.payload;
      const task = getTask(doc.tasks, id);
      if (!task) return doc;

      const siblings = task.parentId
        ? subtasksOf(doc.tasks, task.parentId)
        : sectionTasks(doc.tasks, task.sectionId);
      const orders = reorderWithin(siblings, id, direction);
      if (!orders) return doc;

      return {
        ...doc,
        tasks: doc.tasks.map((item) =>
          orders.has(item.id) ? { ...item, order: orders.get(item.id) } : item,
        ),
      };
    }

    case 'task/relocate': {
      const { id, sectionId } = action.payload;
      const task = getTask(doc.tasks, id);
      if (!task || task.sectionId === sectionId || !getSection(doc.sections, sectionId)) return doc;

      const moved = new Set([id, ...subtasksOf(doc.tasks, id).map((item) => item.id)]);
      const order = nextOrder(sectionTasks(doc.tasks, sectionId));

      return {
        ...doc,
        tasks: doc.tasks.map((item) =>
          moved.has(item.id)
            ? touch({ ...item, sectionId, order: item.id === id ? order : item.order })
            : item,
        ),
        view: { ...doc.view, selectedSectionId: sectionId },
      };
    }

    /* --- Papelera ---------------------------------------------------- */

    case 'trash/restore': {
      const { entryId } = action.payload;
      const entry = doc.trash.find((item) => item.id === entryId);
      if (!entry) return doc;

      const existingSections = new Set(doc.sections.map((section) => section.id));
      const restoredSections = entry.payload.sections.map((section) => ({
        ...section,
        // Si el padre ya no existe, la sección vuelve como raíz.
        parentId:
          section.parentId && !existingSections.has(section.parentId) &&
          !entry.payload.sections.some((item) => item.id === section.parentId)
            ? null
            : section.parentId,
      }));

      let sections = [...doc.sections, ...restoredSections];
      let tasks = [...doc.tasks];
      const sectionIds = new Set(sections.map((section) => section.id));

      // Una tarea cuya sección ya no existe necesita un destino: antes de
      // perderla, se crea una sección de rescate.
      const orphans = entry.payload.tasks.filter((task) => !sectionIds.has(task.sectionId));
      let rescueId = null;
      if (orphans.length) {
        const rescue = createSection({
          title: 'Recuperado',
          x: 0,
          y: 0,
          order: nextOrder(childSections(sections, null)),
        });
        rescueId = rescue.id;
        sections = [...sections, rescue];
      }

      tasks = [
        ...tasks,
        ...entry.payload.tasks.map((task) => ({
          ...task,
          sectionId: sectionIds.has(task.sectionId) ? task.sectionId : rescueId,
        })),
      ];

      return {
        ...doc,
        sections,
        tasks,
        trash: doc.trash.filter((item) => item.id !== entryId),
        view: {
          ...doc.view,
          selectedSectionId:
            restoredSections[0]?.id ?? entry.payload.tasks[0]?.sectionId ?? doc.view.selectedSectionId,
        },
      };
    }

    case 'trash/purge':
      return { ...doc, trash: doc.trash.filter((item) => item.id !== action.payload.entryId) };

    case 'trash/empty':
      return { ...doc, trash: [] };

    /* --- Vista, filtros y ajustes (fuera del historial) --------------- */

    case 'view/patch':
      return { ...doc, view: { ...doc.view, ...action.payload } };

    case 'view/zoom':
      return {
        ...doc,
        view: { ...doc.view, zoom: clamp(action.payload.zoom, ZOOM_MIN, ZOOM_MAX) },
      };

    case 'view/camera':
      return {
        ...doc,
        view: {
          ...doc.view,
          pan: action.payload.pan ?? doc.view.pan,
          zoom: action.payload.zoom ? clamp(action.payload.zoom, ZOOM_MIN, ZOOM_MAX) : doc.view.zoom,
        },
      };

    case 'view/select': {
      const { sectionId = null, taskId = null, open = false } = action.payload ?? {};
      return {
        ...doc,
        view: {
          ...doc.view,
          selectedSectionId: sectionId,
          selectedTaskId: taskId,
          inspectorOpen: open || doc.view.inspectorOpen,
          expanded: sectionId ? { ...doc.view.expanded, [sectionId]: true } : doc.view.expanded,
        },
      };
    }

    case 'view/toggleExpanded': {
      const { id } = action.payload;
      return {
        ...doc,
        view: { ...doc.view, expanded: { ...doc.view.expanded, [id]: !doc.view.expanded[id] } },
      };
    }

    case 'view/reset':
      return { ...doc, view: { ...createDefaultView(), ...action.payload } };

    case 'settings/patch':
      return { ...doc, settings: { ...doc.settings, ...action.payload } };

    case 'filters/patch':
      return { ...doc, filters: { ...doc.filters, ...action.payload } };

    /* --- Documento completo ------------------------------------------ */

    case 'workspace/rename':
      return {
        ...doc,
        workspace: { ...doc.workspace, name: action.payload.name || 'Mi workspace' },
      };

    case 'month/select': {
      const current = syncActiveMonth(doc);
      const target = current.months.find((month) => month.id === action.payload.id);
      if (!target || target.id === current.activeMonthId) return doc;
      return {
        ...current,
        activeMonthId: target.id,
        sections: target.sections,
        tasks: target.tasks,
        trash: target.trash,
        view: target.view ?? createDefaultView(),
      };
    }

    case 'month/templateSave':
      return {
        ...doc,
        monthlyTemplate: {
          sourceMonthId: doc.activeMonthId,
          savedAt: nowIso(),
          sections: doc.sections,
          tasks: doc.tasks,
        },
      };

    case 'month/create': {
      const { id } = action.payload;
      if (!isMonthId(id) || !doc.monthlyTemplate) return doc;

      const current = syncActiveMonth(doc);
      const existing = current.months.find((month) => month.id === id);
      const month = existing ?? createMonthFromTemplate(current.monthlyTemplate, id);
      return {
        ...current,
        activeMonthId: id,
        months: existing ? current.months : [...current.months, month],
        sections: month.sections,
        tasks: month.tasks,
        trash: month.trash,
        view: {
          ...month.view,
          sidebarOpen: current.view.sidebarOpen,
          inspectorOpen: current.view.inspectorOpen,
        },
      };
    }

    case 'doc/replace':
      return action.payload.doc;

    case 'doc/reset':
      return createEmptyDocument();

    default:
      return doc;
  }
}

/* ------------------------------------------------------------------ *
 * Historial
 * ------------------------------------------------------------------ */

export const createInitialState = (doc) => ({ doc, past: [], future: [] });

export function workspaceReducer(state, action) {
  if (action.type === 'history/undo') {
    if (!state.past.length) return state;
    const previous = state.past[state.past.length - 1];
    return {
      doc: { ...state.doc, ...previous },
      past: state.past.slice(0, -1),
      future: [dataSlice(state.doc), ...state.future].slice(0, HISTORY_LIMIT),
    };
  }

  if (action.type === 'history/redo') {
    if (!state.future.length) return state;
    const [next, ...rest] = state.future;
    return {
      doc: { ...state.doc, ...next },
      past: [...state.past, dataSlice(state.doc)].slice(-HISTORY_LIMIT),
      future: rest,
    };
  }

  if (action.type === 'section/dragStart') {
    return { ...state, past: [...state.past, dataSlice(state.doc)].slice(-HISTORY_LIMIT), future: [] };
  }

  const nextDoc = documentReducer(state.doc, action);
  if (nextDoc === state.doc) return state;
  const doc = syncActiveMonth(nextDoc);

  if (action.type === 'doc/replace' || action.type === 'doc/reset') {
    return { doc, past: [], future: [] };
  }

  if (!UNDOABLE.has(action.type)) return { ...state, doc };

  return {
    doc,
    past: [...state.past, dataSlice(state.doc)].slice(-HISTORY_LIMIT),
    future: [],
  };
}
