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
  { id: 'not_started', label: 'Por hacer', color: '#64748b' },
  { id: 'in_progress', label: 'En curso', color: '#2f6db3' },
  { id: 'blocked', label: 'Bloqueada', color: '#b23b2c' },
  { id: 'done', label: 'Completada', color: '#2f7d4f' },
];

export const STATUS_MAP = Object.fromEntries(STATUSES.map((status) => [status.id, status]));

export const PRIORITIES = [
  { id: 'low', label: 'Baja', color: '#94a3b8', weight: 0 },
  { id: 'medium', label: 'Media', color: '#c08a1e', weight: 1 },
  { id: 'high', label: 'Alta', color: '#c0483a', weight: 2 },
];

export const PRIORITY_MAP = Object.fromEntries(PRIORITIES.map((priority) => [priority.id, priority]));

/**
 * Temas armónicos según el círculo cromático. Cada uno usa:
 * - primary: color de marca (botones, selección, foco) — se usa con moderación;
 * - secondary: análogo (vecino en el círculo) para apoyos y estados secundarios;
 * - tertiary: complementario (opuesto) solo para destacar (rachas, avisos);
 * - surface: neutro levemente teñido hacia el principal.
 */
export const THEME_PRESETS = [
  // Identidad de marca (predeterminado): salvia sereno, azul pizarra análogo y ámbar arena cálido (60-30-10 Calm-Tech).
  { name: 'KEFAI', primary: '#3b6b56', secondary: '#4a768c', tertiary: '#b88346', surface: '#f5f3ee' },
  { name: 'KEFAI Noche', primary: '#7fb095', secondary: '#7ca8c2', tertiary: '#d4a46a', surface: '#131614' },
  { name: 'Pizarra', primary: '#475569', secondary: '#4a768c', tertiary: '#b88346', surface: '#f4f6f8' },
  { name: 'Índigo', primary: '#4f46e5', secondary: '#2f6db3', tertiary: '#c08a1e', surface: '#f6f7fb' },
  { name: 'Océano', primary: '#1d4ed8', secondary: '#0e7490', tertiary: '#b88346', surface: '#f5f8fb' },
  { name: 'Bosque', primary: '#0f766e', secondary: '#3b6b56', tertiary: '#b88346', surface: '#f4f8f6' },
  { name: 'Ciruela', primary: '#7e22ce', secondary: '#a14d7c', tertiary: '#a87d16', surface: '#f8f6fb' },
  { name: 'Noche', primary: '#8b93f8', secondary: '#7fb0ee', tertiary: '#e0b04a', surface: '#12141c' },
];

/** Temas anteriores (paleta pastel y antiguo naranja) → su equivalente armónico. Clave: principal|fondo. */
export const LEGACY_THEME_MAP = {
  '#f5865f|#fbf7f4': 'KEFAI',
  '#f5865f|#16110f': 'KEFAI Noche',
  '#8b5cf6|#f7f5fd': 'Índigo',
  '#d946ef|#fdf6fb': 'Ciruela',
  '#0ea5e9|#f3f9fc': 'Océano',
  '#f97316|#fdf7f3': 'KEFAI',
  '#10b981|#f3fbf7': 'Bosque',
  '#a78bfa|#0f0e17': 'Noche',
};

/** Tema predeterminado antes de la identidad KEFAI Calm-Tech: quien seguía en el naranja pasa a Salvia. */
export const PREVIOUS_DEFAULT_THEME = 'Índigo';
export const THEME_REVISION = 3;

/** Tema verde oscuro que fue el predeterminado antes del rediseño pastel. */
export const LEGACY_DEFAULT_THEME = { primary: '#acc98f', secondary: '#82d1c4', surface: '#0a0a0a' };

/** Colores de acento por sección (el primero significa "usa el color del tema"). */
/**
 * Colores de categoría (el primero significa "usa el color del tema"). Todos
 * tienen luminosidad y saturación parecidas y solo varía el tono, repartido por
 * el círculo cromático: combinan entre sí y cumplen contraste 3:1 sobre blanco.
 */
export const SECTION_COLORS = [
  '',
  '#5a5fcf',
  '#3a78c2',
  '#1d8a8a',
  '#4b8f63',
  '#738536',
  '#a87d16',
  '#bf6f22',
  '#c0583a',
  '#b14d74',
  '#8656ad',
  '#5d6b82',
  '#24879f',
];

/**
 * Colores de categoría anteriores → el tono armónico más cercano en el círculo
 * cromático (no por posición: el índigo sigue siendo índigo, el cielo pasa a azul…).
 */
export const LEGACY_SECTION_COLORS = {
  '#8b5cf6': '#8656ad',
  '#ec4899': '#b14d74',
  '#f59e0b': '#bf6f22',
  '#10b981': '#4b8f63',
  '#0ea5e9': '#3a78c2',
  '#f97316': '#c0583a',
  '#d946ef': '#b14d74',
  '#14b8a6': '#1d8a8a',
  '#6366f1': '#5a5fcf',
  '#84cc16': '#738536',
  '#f43f5e': '#c0583a',
  '#06b6d4': '#24879f',
  '#eab308': '#a87d16',
};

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
  { keys: ['Ctrl', 'J'], description: 'Abrir KEISON (Centro de control y proyectos)' },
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
