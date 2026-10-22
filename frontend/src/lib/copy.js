/**
 * Glosario y textos compartidos de la interfaz (plan §2).
 *
 * Usa siempre estos términos en la UI visible: Categoría / Subcategoría,
 * Espacio de trabajo (nunca "Workspace"), Completada (nunca "Hecha"),
 * Personalizar, Cerrar sesión (nunca "Salir").
 */

export const COPY = {
  appName: 'KEFAI',
  section: 'Categoría',
  sections: 'Categorías',
  subsection: 'Subcategoría',
  subsections: 'Subcategorías',
  task: 'Tarea',
  tasks: 'Tareas',
  workspace: 'Espacio de trabajo',
  structurePanel: 'Estructura',
  detailsPanel: 'Detalles',
  canvas: 'Lienzo',
  statusDone: 'Completada',
  statusDonePlural: 'Completadas',
  hideDone: 'Ocultar completadas',
  urgentOnly: 'Solo urgentes',
  settings: 'Personalizar',
  logout: 'Cerrar sesión',
  newSection: 'Nueva categoría',
  newSubsection: 'Nueva subcategoría',
  newTask: 'Nueva tarea',
  addTask: 'Añadir tarea…',
  undo: 'Deshacer',
  redo: 'Rehacer',
  cancel: 'Cancelar',
  close: 'Cerrar',
  confirm: 'Confirmar',
  delete: 'Eliminar',
  restore: 'Restaurar',
  trash: 'Papelera',
  search: 'Buscar',
  clear: 'Limpiar',
  clearSearch: 'Borrar búsqueda',
  pending: 'Pendientes',
  overdue: 'Vencidas',
  urgent: 'Urgentes',
  progress: 'Progreso',
  loading: 'Cargando…',
  dismiss: 'Descartar aviso',
};

/** Estados de guardado y sincronización. */
export const SAVE_STATES = {
  local: 'Guardado en este dispositivo',
  saving: 'Guardando…',
  synced: (relative) => `Sincronizado · ${relative}`,
  syncing: 'Sincronizando…',
  offline: 'Sin conexión · cambios guardados aquí',
  auth: 'Sesión expirada',
  conflict: 'Conflicto entre dispositivos',
  error: 'No se pudo guardar',
};

/** Nombre en español de cada índice de `SECTION_COLORS` (lib/constants.js). */
export const SECTION_COLOR_NAMES = [
  'Color del tema',
  'Índigo',
  'Azul',
  'Petróleo',
  'Salvia',
  'Musgo',
  'Mostaza',
  'Ámbar',
  'Terracota',
  'Rosa antiguo',
  'Ciruela',
  'Pizarra',
  'Cian',
];

/** Elige singular o plural: `plural(3, 'tarea', 'tareas')` → "3 tareas". */
export const plural = (count, singular, pluralForm = `${singular}s`) =>
  `${count} ${count === 1 ? singular : pluralForm}`;

/** "octubre 2026" → "Octubre 2026". */
export const capitalize = (value) => {
  const text = String(value ?? '');
  return text ? text.charAt(0).toLocaleUpperCase('es') + text.slice(1) : text;
};

/** Ctrl o ⌘ según la plataforma. */
export const modKeyLabel = () => {
  if (typeof navigator === 'undefined') return 'Ctrl';
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘' : 'Ctrl';
};
