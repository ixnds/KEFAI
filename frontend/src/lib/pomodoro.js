/**
 * Lógica pura del temporizador Pomodoro: fases, duraciones, historial diario
 * (sincronizado dentro de settings.pomodoro.history) y estadísticas.
 */

import { POMODORO_DEFAULTS } from './constants';

export const PHASES = {
  focus: { id: 'focus', label: 'Enfoque', short: 'Enfoque', verb: 'Concéntrate' },
  short: { id: 'short', label: 'Descanso corto', short: 'Descanso', verb: 'Respira' },
  long: { id: 'long', label: 'Descanso largo', short: 'Descanso largo', verb: 'Desconecta' },
};

/** Límites de duración (minutos) por fase. */
export const PHASE_LIMITS = {
  focus: { min: 1, max: 240, key: 'workMinutes' },
  short: { min: 1, max: 60, key: 'breakMinutes' },
  long: { min: 1, max: 90, key: 'longBreakMinutes' },
};

/** Atajos de un toque para elegir la duración de cada fase. */
export const DURATION_PRESETS = {
  focus: [15, 25, 45, 60, 90, 120, 180],
  short: [3, 5, 10, 15],
  long: [10, 15, 20, 30],
};

/** Animaciones de progreso disponibles en el modo enfoque. */
export const SCENES = [
  { id: 'rocket', label: 'Cohete', emoji: '🚀' },
  { id: 'plane', label: 'Avión', emoji: '✈️' },
  { id: 'apple', label: 'Manzana', emoji: '🍎' },
  { id: 'hourglass', label: 'Reloj de arena', emoji: '⏳' },
  { id: 'ring', label: 'Anillo', emoji: '⭕' },
];

const HISTORY_DAYS = 60;
const clampInt = (value, min, max, fallback) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

/** Configuración saneada a partir de settings.pomodoro. */
export const pomodoroConfig = (settings = {}) => ({
  workMinutes: clampInt(settings.workMinutes, PHASE_LIMITS.focus.min, PHASE_LIMITS.focus.max, POMODORO_DEFAULTS.workMinutes),
  breakMinutes: clampInt(settings.breakMinutes, PHASE_LIMITS.short.min, PHASE_LIMITS.short.max, POMODORO_DEFAULTS.breakMinutes),
  longBreakMinutes: clampInt(settings.longBreakMinutes, PHASE_LIMITS.long.min, PHASE_LIMITS.long.max, POMODORO_DEFAULTS.longBreakMinutes),
  roundsBeforeLongBreak: clampInt(settings.roundsBeforeLongBreak, 2, 8, POMODORO_DEFAULTS.roundsBeforeLongBreak),
  autoStartBreaks: settings.autoStartBreaks !== false,
  sound: settings.sound !== false,
  scene: SCENES.some((scene) => scene.id === settings.scene) ? settings.scene : 'rocket',
});

/** Minutos configurados para una fase. */
export const phaseMinutes = (phase, config) => config[PHASE_LIMITS[phase]?.key ?? 'workMinutes'];

export const phaseDurationMs = (phase, config) => {
  return phaseMinutes(phase, config) * 60 * 1000;
};

/** Fase que sigue a `phase`; `completedFocus` es el número de enfoques terminados en el ciclo. */
export const nextPhase = (phase, completedFocus, config) => {
  if (phase !== 'focus') return 'focus';
  return completedFocus > 0 && completedFocus % config.roundsBeforeLongBreak === 0 ? 'long' : 'short';
};

export const formatClock = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  // Desde una hora: H:MM:SS; por debajo, MM:SS.
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${String(minutes).padStart(2, '0')}:${seconds}`;
};

export const formatMinutes = (minutes) => {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

/** Etiqueta corta de un atajo: 45 min, 1 h, 1 h 30. */
export const formatPreset = (minutes) => {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest}` : `${minutes / 60} h`;
};

/** Fecha local AAAA-MM-DD. */
export const dayKey = (date = new Date()) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const normalizeHistory = (history) => {
  if (!history || typeof history !== 'object' || Array.isArray(history)) return {};
  const clean = {};
  for (const [key, value] of Object.entries(history)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !value || typeof value !== 'object') continue;
    clean[key] = {
      sessions: clampInt(value.sessions, 0, 500, 0),
      minutes: clampInt(value.minutes, 0, 24 * 60, 0),
    };
  }
  return clean;
};

/** Suma una sesión de enfoque al historial y descarta días con más de 60 días de antigüedad. */
export const recordFocusSession = (history, minutes, date = new Date()) => {
  const clean = normalizeHistory(history);
  const key = dayKey(date);
  const today = clean[key] ?? { sessions: 0, minutes: 0 };
  clean[key] = { sessions: today.sessions + 1, minutes: today.minutes + minutes };
  const cutoff = dayKey(new Date(date.getTime() - HISTORY_DAYS * 86400000));
  for (const day of Object.keys(clean)) {
    if (day < cutoff) delete clean[day];
  }
  return clean;
};

/** Hoy, últimos 7 días y racha de días seguidos con al menos una sesión. */
export const focusStats = (history, now = new Date()) => {
  const clean = normalizeHistory(history);
  const week = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(now.getTime() - offset * 86400000);
    const key = dayKey(date);
    week.push({
      key,
      label: date.toLocaleDateString('es', { weekday: 'narrow' }).toUpperCase(),
      minutes: clean[key]?.minutes ?? 0,
      sessions: clean[key]?.sessions ?? 0,
      isToday: offset === 0,
    });
  }
  let streak = 0;
  // Si hoy aún no hay sesiones, la racha cuenta hasta ayer (sigue viva).
  let cursor = clean[dayKey(now)]?.sessions ? 0 : 1;
  while (clean[dayKey(new Date(now.getTime() - cursor * 86400000))]?.sessions) {
    streak += 1;
    cursor += 1;
  }
  const today = clean[dayKey(now)] ?? { sessions: 0, minutes: 0 };
  const weekMinutes = week.reduce((sum, day) => sum + day.minutes, 0);
  return { today, week, weekMinutes, streak };
};
