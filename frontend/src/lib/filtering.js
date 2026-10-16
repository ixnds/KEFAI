/** Lógica de filtrado compartida por el lienzo, el árbol y el inspector. */

import { fuzzyMatch, normalize } from './utils';
import { sectionPath } from './tree';

export const isFiltersActive = (filters) =>
  Boolean(
    filters.query.trim() ||
      filters.statuses.length ||
      filters.priorities.length ||
      filters.urgentOnly ||
      filters.hideDone,
  );

/** `true` si la tarea pasa todos los filtros activos. */
export const taskMatches = (task, filters) => {
  if (filters.hideDone && task.status === 'done') return false;
  if (filters.urgentOnly && !task.urgent) return false;
  if (filters.statuses.length && !filters.statuses.includes(task.status)) return false;
  if (filters.priorities.length && !filters.priorities.includes(task.priority)) return false;

  const query = filters.query.trim();
  if (!query) return true;

  // `#etiqueta` busca solo entre las etiquetas.
  if (query.startsWith('#')) {
    const needle = normalize(query.slice(1));
    return task.tags.some((tag) => normalize(tag).includes(needle));
  }

  return fuzzyMatch(query, `${task.title} ${task.notes} ${task.tags.join(' ')}`);
};

const sectionMatchesQuery = (section, filters) => {
  const query = filters.query.trim();
  if (!query || query.startsWith('#')) return false;
  return fuzzyMatch(query, `${section.title} ${section.notes}`);
};

/**
 * Secciones relevantes para los filtros actuales: las que coinciden por
 * nombre, las que contienen tareas coincidentes y los ancestros de ambas,
 * para que el árbol siga siendo navegable.
 */
export const matchedSectionIds = (sections, tasks, filters) => {
  const result = new Set();
  if (!isFiltersActive(filters)) {
    for (const section of sections) result.add(section.id);
    return result;
  }

  const direct = new Set();
  for (const section of sections) {
    if (sectionMatchesQuery(section, filters)) direct.add(section.id);
  }
  for (const task of tasks) {
    if (taskMatches(task, filters)) direct.add(task.sectionId);
  }

  for (const id of direct) {
    for (const ancestor of sectionPath(sections, id)) result.add(ancestor.id);
  }

  return result;
};
