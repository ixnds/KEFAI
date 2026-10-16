/** Selectores derivados sobre las listas planas de secciones y tareas. */

import { CARD_DEFAULT_WIDTH, LAYOUT_GAP_X, LAYOUT_GAP_Y, PRIORITY_MAP } from './constants';

const byOrder = (a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt);

export const childSections = (sections, parentId = null) =>
  sections.filter((section) => (section.parentId ?? null) === parentId).sort(byOrder);

export const rootSections = (sections) => childSections(sections, null);

export const getSection = (sections, id) => sections.find((section) => section.id === id) ?? null;

export const getTask = (tasks, id) => tasks.find((task) => task.id === id) ?? null;

/** Tareas de primer nivel de una sección (las subtareas cuelgan de su tarea). */
export const sectionTasks = (tasks, sectionId) =>
  tasks.filter((task) => task.sectionId === sectionId && !task.parentId).sort(byOrder);

export const subtasksOf = (tasks, taskId) =>
  tasks.filter((task) => task.parentId === taskId).sort(byOrder);

/** Ids de una sección y de toda su descendencia, en orden de profundidad. */
export const descendantSectionIds = (sections, rootId, { includeSelf = true } = {}) => {
  const result = includeSelf ? [rootId] : [];
  const walk = (parentId) => {
    for (const child of childSections(sections, parentId)) {
      result.push(child.id);
      walk(child.id);
    }
  };
  walk(rootId);
  return result;
};

/** Cadena de ancestros desde la raíz hasta la sección indicada, inclusive. */
export const sectionPath = (sections, id) => {
  const path = [];
  let current = getSection(sections, id);
  const guard = new Set();

  while (current && !guard.has(current.id)) {
    guard.add(current.id);
    path.unshift(current);
    current = current.parentId ? getSection(sections, current.parentId) : null;
  }
  return path;
};

export const sectionDepth = (sections, id) => Math.max(0, sectionPath(sections, id).length - 1);

/** `true` si `candidateId` está dentro del subárbol de `sectionId`. */
export const isDescendantOf = (sections, candidateId, sectionId) =>
  candidateId !== sectionId && descendantSectionIds(sections, sectionId).includes(candidateId);

/** Métricas agregadas de una sección, incluyendo su descendencia. */
export const sectionStats = (sections, tasks, sectionId) => {
  const ids = new Set(descendantSectionIds(sections, sectionId));
  const scoped = tasks.filter((task) => ids.has(task.sectionId));
  const done = scoped.filter((task) => task.status === 'done').length;
  const own = tasks.filter((task) => task.sectionId === sectionId && !task.parentId).length;

  return {
    total: scoped.length,
    done,
    pending: scoped.length - done,
    own,
    children: childSections(sections, sectionId).length,
    progress: scoped.length ? Math.round((done / scoped.length) * 100) : 0,
  };
};

export const workspaceStats = (sections, tasks) => {
  const done = tasks.filter((task) => task.status === 'done').length;
  const overdue = tasks.filter(
    (task) => task.status !== 'done' && task.due && new Date(`${task.due}T23:59:59`) < new Date(),
  ).length;

  return {
    sections: sections.length,
    tasks: tasks.length,
    done,
    pending: tasks.length - done,
    overdue,
    urgent: tasks.filter((task) => task.urgent && task.status !== 'done').length,
    progress: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
  };
};

/** Siguiente valor de `order` libre dentro de un grupo. */
export const nextOrder = (items) =>
  items.length ? Math.max(...items.map((item) => item.order ?? 0)) + 1 : 0;

export const comparePriority = (a, b) =>
  (PRIORITY_MAP[b.priority]?.weight ?? 0) - (PRIORITY_MAP[a.priority]?.weight ?? 0);

/* ------------------------------------------------------------------ *
 * Geometría del lienzo
 * ------------------------------------------------------------------ */

const HEADER_HEIGHT = 108;
const ROW_HEIGHT = 34;
const FOOTER_HEIGHT = 58;

/** Alto aproximado de una tarjeta; el alto real lo decide el contenido. */
export const estimateCardHeight = (taskCount) =>
  HEADER_HEIGHT + Math.min(taskCount, 6) * ROW_HEIGHT + FOOTER_HEIGHT;

export const cardHeightOf = (tasks, section) =>
  section.collapsed ? 76 : estimateCardHeight(sectionTasks(tasks, section.id).length);

/** Secciones visibles en el lienzo: las plegadas ocultan su descendencia. */
export const visibleSections = (sections) => {
  const hidden = new Set();
  for (const section of sections) {
    if (section.collapsed) {
      for (const id of descendantSectionIds(sections, section.id, { includeSelf: false })) {
        hidden.add(id);
      }
    }
  }
  return sections.filter((section) => !hidden.has(section.id));
};

/** Caja envolvente de un conjunto de tarjetas, en coordenadas del mundo. */
export const boundingBox = (tasks, scope) => {
  if (!scope.length) return null;

  return scope.reduce(
    (box, section) => {
      const height = cardHeightOf(tasks, section);
      const width = section.width ?? CARD_DEFAULT_WIDTH;
      return {
        minX: Math.min(box.minX, section.x),
        minY: Math.min(box.minY, section.y),
        maxX: Math.max(box.maxX, section.x + width),
        maxY: Math.max(box.maxY, section.y + height),
      };
    },
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
};

/**
 * Posición libre para una nueva tarjeta hermana, evitando solapamientos con
 * las tarjetas ya colocadas.
 */
export const findFreeSpot = (sections, tasks, { parentId = null, preferred = null } = {}) => {
  const parent = parentId ? getSection(sections, parentId) : null;
  const siblings = childSections(sections, parentId);

  let candidate = preferred;
  if (!candidate) {
    candidate = parent
      ? { x: parent.x + (parent.width ?? CARD_DEFAULT_WIDTH) + LAYOUT_GAP_X, y: parent.y }
      : { x: 0, y: 0 };
  }

  const subtreeHeight = (section) => {
    const ownHeight = cardHeightOf(tasks, section);
    if (section.collapsed) return ownHeight;
    const children = childSections(sections, section.id);
    return children.length
      ? ownHeight + 32 + children.reduce((height, child) => height + subtreeHeight(child) + LAYOUT_GAP_Y, 0)
      : ownHeight;
  };

  const occupied = rootSections(sections).map((section) => ({
    x: section.x,
    y: section.y,
    width: section.width ?? CARD_DEFAULT_WIDTH,
    height: subtreeHeight(section),
  }));

  const overlaps = (point) =>
    occupied.some(
      (box) =>
        point.x < box.x + box.width + 24 &&
        point.x + CARD_DEFAULT_WIDTH + 24 > box.x &&
        point.y < box.y + box.height + 24 &&
        point.y + 200 > box.y,
    );

  for (let step = 0; step < 200 && overlaps(candidate); step += 1) {
    const reference = siblings[siblings.length - 1];
    candidate = {
      x: candidate.x,
      y: candidate.y + (reference ? subtreeHeight(reference) : 220) + LAYOUT_GAP_Y,
    };
  }

  return candidate;
};

/** Auto-ordenado: distribuye los árboles raíz verticalmente en el lienzo. */
export const computeTidyLayout = (sections, tasks) => {
  const positions = new Map();
  let cursorY = 0;

  const subtreeHeight = (section) => {
    const ownHeight = cardHeightOf(tasks, section);
    if (section.collapsed) return ownHeight;
    const children = childSections(sections, section.id);
    return children.length
      ? ownHeight + 32 + children.reduce((height, child) => height + subtreeHeight(child) + LAYOUT_GAP_Y, 0)
      : ownHeight;
  };

  for (const root of rootSections(sections)) {
    positions.set(root.id, { x: 0, y: cursorY });
    cursorY += subtreeHeight(root) + LAYOUT_GAP_Y * 2;
  }

  return sections.map((section) => {
    const position = positions.get(section.id);
    return position ? { ...section, x: position.x, y: position.y } : section;
  });
};
