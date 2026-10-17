/** Utilidades puras compartidas por todo el cliente. */

export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export const createId = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const nowIso = () => new Date().toISOString();

export const padTime = (value) => String(value).padStart(2, '0');

export const formatClock = (totalSeconds) => {
  const safe = Math.max(0, Math.round(totalSeconds));
  return `${padTime(Math.floor(safe / 60))}:${padTime(safe % 60)}`;
};

export const hexToRgb = (hex) => {
  const clean = String(hex || '').replace('#', '');
  const value = clean.length === 3 ? clean.split('').map((char) => char + char).join('') : clean;
  const num = Number.parseInt(value, 16);
  if (Number.isNaN(num)) return '172, 201, 143';
  return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
};

/** Normaliza texto para búsquedas: minúsculas y sin acentos. */
export const normalize = (value) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Coincidencia por subsecuencia, al estilo de un buscador de comandos. */
export const fuzzyMatch = (query, text) => {
  const q = normalize(query).trim();
  if (!q) return true;
  const t = normalize(text);
  if (t.includes(q)) return true;

  let index = 0;
  for (const char of q) {
    if (char === ' ') continue;
    index = t.indexOf(char, index);
    if (index === -1) return false;
    index += 1;
  }
  return true;
};

const DAY_MS = 86400000;

const startOfDay = (date) => {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
};

// "Hoy" se calcula una vez por día y cada fecha se resuelve una sola vez:
// las fechas se muestran en cada fila de tarea y crear objetos Date/Intl en cada
// render era una de las partes más caras de pintar las tarjetas.
let todayStart = 0;
let nextMidnight = 0;
const dayCache = new Map();
const dueLabelCache = new Map();
const shortDateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

const refreshToday = () => {
  const now = Date.now();
  if (now < nextMidnight) return;
  const start = startOfDay(new Date(now));
  todayStart = start.getTime();
  nextMidnight = todayStart + DAY_MS;
  dayCache.clear();
  dueLabelCache.clear();
};

/** Devuelve la diferencia en días naturales entre hoy y una fecha `YYYY-MM-DD`. */
export const daysUntil = (isoDate) => {
  if (!isoDate) return null;
  refreshToday();
  if (dayCache.has(isoDate)) return dayCache.get(isoDate);
  const target = new Date(`${isoDate}T00:00:00`);
  const diff = Number.isNaN(target.getTime()) ? null : Math.round((startOfDay(target) - todayStart) / DAY_MS);
  dayCache.set(isoDate, diff);
  return diff;
};

export const formatDueDate = (isoDate) => {
  refreshToday();
  if (dueLabelCache.has(isoDate)) return dueLabelCache.get(isoDate);
  const label = computeDueLabel(isoDate);
  dueLabelCache.set(isoDate, label);
  return label;
};

const computeDueLabel = (isoDate) => {
  const diff = daysUntil(isoDate);
  if (diff === null) return '';
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  if (diff === -1) return 'Ayer';
  if (diff < 0) return `Hace ${Math.abs(diff)} días`;
  if (diff <= 7) return `En ${diff} días`;

  return shortDateFormat.format(new Date(`${isoDate}T00:00:00`));
};

export const formatRelativeTime = (timestamp) => {
  if (!timestamp) return 'nunca';
  const seconds = Math.round((Date.now() - new Date(timestamp).getTime()) / 1000);
  if (seconds < 5) return 'ahora mismo';
  if (seconds < 60) return `hace ${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return new Date(timestamp).toLocaleDateString('es', { day: 'numeric', month: 'short' });
};

export const todayIso = () => {
  const date = new Date();
  return `${date.getFullYear()}-${padTime(date.getMonth() + 1)}-${padTime(date.getDate())}`;
};

export const addDaysIso = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${padTime(date.getMonth() + 1)}-${padTime(date.getDate())}`;
};

/** `true` si el foco está en un campo de texto y no debemos robar la tecla. */
export const isTypingTarget = (target) => {
  if (!target) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable === true
  );
};
