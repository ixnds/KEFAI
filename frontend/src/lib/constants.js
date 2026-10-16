/**
 * Constantes de dominio y de UI.
 *
 * Los identificadores de estado y prioridad coinciden con los `choices` del
 * modelo Django (`backend/workspace_app/models.py`) para que el documento que
 * guardamos en local sea exportable al backend sin traducciones.
 */

export const STORAGE_KEY = 'taskeando:workspace';
export const SCHEMA_VERSION = 4;

/** Tiempo de espera antes de escribir en disco tras un cambio. */
export const AUTOSAVE_DEBOUNCE_MS = 250;

export const STATUSES = [
  { id: 'not_started', label: 'Por hacer', color: '#9aa8b2' },
  { id: 'in_progress', label: 'En curso', color: '#7cc7ff' },
  { id: 'blocked', label: 'Bloqueada', color: '#ff9a8b' },
  { id: 'done', label: 'Completada', color: '#9bd17f' },
];

export const STATUS_MAP = Object.fromEntries(STATUSES.map((status) => [status.id, status]));

export const PRIORITIES = [
  { id: 'low', label: 'Baja', color: '#9aa8b2', weight: 0 },
  { id: 'medium', label: 'Media', color: '#f7d070', weight: 1 },
  { id: 'high', label: 'Alta', color: '#ff8b8b', weight: 2 },
];

export const PRIORITY_MAP = Object.fromEntries(PRIORITIES.map((priority) => [priority.id, priority]));

export const THEME_PRESETS = [
  { name: 'Pastel', primary: '#8b5cf6', secondary: '#ec4899', tertiary: '#f59e0b', surface: '#f7f5fd' },
  { name: 'Algodón de azúcar', primary: '#d946ef', secondary: '#f472b6', tertiary: '#60a5fa', surface: '#fdf6fb' },
  { name: 'Brisa marina', primary: '#0ea5e9', secondary: '#14b8a6', tertiary: '#a78bfa', surface: '#f3f9fc' },
  { name: 'Atardecer', primary: '#f97316', secondary: '#ec4899', tertiary: '#eab308', surface: '#fdf7f3' },
  { name: 'Menta', primary: '#10b981', secondary: '#38bdf8', tertiary: '#a3e635', surface: '#f3fbf7' },
  { name: 'Noche', primary: '#a78bfa', secondary: '#f472b6', tertiary: '#fbbf24', surface: '#0f0e17' },
];

/** Tema verde oscuro que fue el predeterminado antes del rediseño pastel. */
export const LEGACY_DEFAULT_THEME = { primary: '#acc98f', secondary: '#82d1c4', surface: '#0a0a0a' };

/** Colores de acento por sección (el primero significa "usa el color del tema"). */
export const SECTION_COLORS = [
  '',
  '#8b5cf6',
  '#ec4899',
  '#f59e0b',
  '#10b981',
  '#0ea5e9',
  '#f97316',
  '#d946ef',
  '#14b8a6',
  '#6366f1',
  '#84cc16',
  '#f43f5e',
  '#06b6d4',
];

export const CARD_MIN_WIDTH = 240;
export const CARD_MAX_WIDTH = 520;
export const CARD_DEFAULT_WIDTH = 300;

/** Separación usada por el auto-ordenado del lienzo. */
export const LAYOUT_GAP_X = 120;
export const LAYOUT_GAP_Y = 36;

export const ZOOM_MIN = 0.35;
export const ZOOM_MAX = 2.2;

export const WORLD_BOUNDS = { minX: -6000, maxX: 6000, minY: -6000, maxY: 6000 };

export const POMODORO_DEFAULTS = {
  workMinutes: 25,
  breakMinutes: 5,
  longBreakMinutes: 15,
  roundsBeforeLongBreak: 4,
};

export const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], description: 'Abrir el buscador de comandos' },
  { keys: ['Ctrl', 'N'], description: 'Nueva sección raíz' },
  { keys: ['Ctrl', '⇧', 'N'], description: 'Nueva subsección dentro de la sección activa' },
  { keys: ['Ctrl', '⏎'], description: 'Nueva tarea en la sección activa' },
  { keys: ['Ctrl', 'Z'], description: 'Deshacer' },
  { keys: ['Ctrl', '⇧', 'Z'], description: 'Rehacer' },
  { keys: ['Ctrl', 'F'], description: 'Buscar tareas y secciones' },
  { keys: ['Espacio', '+ arrastrar'], description: 'Desplazar el lienzo' },
  { keys: ['Ctrl', 'rueda'], description: 'Zoom sobre el cursor' },
  { keys: ['+', '/', '−'], description: 'Acercar o alejar' },
  { keys: ['0'], description: 'Restablecer el zoom' },
  { keys: ['1'], description: 'Encajar todo en pantalla' },
  { keys: ['Supr'], description: 'Enviar lo seleccionado a la papelera' },
  { keys: ['Esc'], description: 'Cerrar paneles o deseleccionar' },
];
