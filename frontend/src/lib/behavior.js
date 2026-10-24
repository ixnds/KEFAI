/**
 * Comportamiento de una categoría: cómo viven sus tareas en el tiempo.
 *
 *  - list:      lista normal, lo hecho queda hecho.
 *  - daily:     hábito diario, se desmarca cada día a una hora.
 *  - weekly:    compromiso semanal, se desmarca un día de la semana a una hora.
 *  - monthly:   meta mensual, se desmarca un día del mes.
 *  - checklist: checklist reutilizable, se reinicia cuando el usuario quiere.
 *  - sequence:  ruta de aprendizaje, las tareas se desbloquean en orden.
 *  - shopping:  lista de compras; las subcategorías son pasillos (lib/shopping.js).
 *
 * Los modos periódicos guardan en `section.behaviorState` el periodo actual
 * (`periodKey`) y el historial de periodos cerrados, que alimenta la racha.
 * Todo es puro: el reinicio lo aplica el reductor (`behavior/rollover`).
 */

export const BEHAVIOR_MODES = [
  {
    id: 'list',
    label: 'Lista normal',
    icon: 'list',
    description: 'Cada tarea se completa una vez y queda hecha.',
  },
  {
    id: 'weekly',
    label: 'Compromiso semanal',
    icon: 'repeat',
    description: 'Se desmarcan solas cada semana. Ideal para rutinas de estudio.',
  },
  {
    id: 'daily',
    label: 'Hábito diario',
    icon: 'sun',
    description: 'Se desmarcan cada día a la hora que elijas.',
  },
  {
    id: 'monthly',
    label: 'Meta mensual',
    icon: 'calendar',
    description: 'Se reinician un día concreto de cada mes.',
  },
  {
    id: 'checklist',
    label: 'Checklist reutilizable',
    icon: 'restore',
    description: 'Tú decides cuándo empezar otra ronda, con un botón.',
  },
  {
    id: 'sequence',
    label: 'Ruta de aprendizaje',
    icon: 'flag',
    description: 'Avanzas en orden: cada tarea desbloquea la siguiente.',
  },
  {
    id: 'shopping',
    label: 'Lista de compras',
    icon: 'cart',
    description: 'Subcategorías como pasillos, modo súper y lista reutilizable.',
  },
];

export const BEHAVIOR_MAP = Object.fromEntries(BEHAVIOR_MODES.map((mode) => [mode.id, mode]));

/** Lunes primero, como se lee la semana en español. `value` usa getDay() (0 = domingo). */
export const WEEKDAYS = [
  { value: 1, short: 'L', name: 'lunes' },
  { value: 2, short: 'M', name: 'martes' },
  { value: 3, short: 'X', name: 'miércoles' },
  { value: 4, short: 'J', name: 'jueves' },
  { value: 5, short: 'V', name: 'viernes' },
  { value: 6, short: 'S', name: 'sábado' },
  { value: 0, short: 'D', name: 'domingo' },
];
const WEEKDAY_NAME = Object.fromEntries(WEEKDAYS.map((day) => [day.value, day.name]));

const PERIODIC = new Set(['daily', 'weekly', 'monthly']);
const HISTORY_LIMIT = 52;

export const DEFAULT_BEHAVIOR = {
  mode: 'list',
  weekday: 0,
  hour: 12,
  minute: 0,
  dayOfMonth: 1,
  goal: null,
  note: '',
};

const int = (value, min, max, fallback) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

/** Comportamiento saneado (también sirve para documentos antiguos sin él). */
export const normalizeBehavior = (raw) => {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_BEHAVIOR };
  return {
    mode: BEHAVIOR_MAP[raw.mode] ? raw.mode : 'list',
    weekday: int(raw.weekday, 0, 6, DEFAULT_BEHAVIOR.weekday),
    hour: int(raw.hour, 0, 23, DEFAULT_BEHAVIOR.hour),
    minute: int(raw.minute, 0, 59, DEFAULT_BEHAVIOR.minute),
    dayOfMonth: int(raw.dayOfMonth, 1, 31, DEFAULT_BEHAVIOR.dayOfMonth),
    goal: raw.goal == null ? null : int(raw.goal, 1, 99, null),
    note: typeof raw.note === 'string' ? raw.note.slice(0, 280) : '',
  };
};

export const normalizeBehaviorState = (raw) => {
  if (!raw || typeof raw !== 'object') return { periodKey: null, history: [] };
  return {
    periodKey: typeof raw.periodKey === 'string' ? raw.periodKey : null,
    history: (Array.isArray(raw.history) ? raw.history : [])
      .filter((entry) => entry && typeof entry.key === 'string')
      .map((entry) => ({ key: entry.key, done: int(entry.done, 0, 999, 0), total: int(entry.total, 0, 999, 0) }))
      .slice(-HISTORY_LIMIT),
  };
};

export const isPeriodic = (behavior) => PERIODIC.has(behavior?.mode);
export const isResettable = (behavior) => behavior?.mode && behavior.mode !== 'list';

/* ------------------------------------------------------------- periodos */

const daysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
const pad = (value) => String(value).padStart(2, '0');

/** Clave local AAAA-MM-DDTHH:MM del inicio de un periodo. */
export const periodKeyOf = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

const parseKey = (key) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(key ?? '');
  return match ? new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5]) : null;
};

/** Momento de reinicio más reciente que no es posterior a `now`. */
export const periodStart = (behavior, now = new Date()) => {
  const { hour, minute } = behavior;
  const at = (year, month, day) => new Date(year, month, day, hour, minute, 0, 0);
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  if (behavior.mode === 'daily') {
    const start = at(y, m, d);
    return start > now ? at(y, m, d - 1) : start;
  }
  if (behavior.mode === 'weekly') {
    const start = at(y, m, d - ((now.getDay() - behavior.weekday + 7) % 7));
    return start > now ? at(start.getFullYear(), start.getMonth(), start.getDate() - 7) : start;
  }
  if (behavior.mode === 'monthly') {
    const start = at(y, m, Math.min(behavior.dayOfMonth, daysInMonth(y, m)));
    if (start <= now) return start;
    const py = m === 0 ? y - 1 : y;
    const pm = m === 0 ? 11 : m - 1;
    return at(py, pm, Math.min(behavior.dayOfMonth, daysInMonth(py, pm)));
  }
  return null;
};

/** Inicio del periodo siguiente a `start`. */
export const nextPeriodStart = (behavior, start) => {
  const { hour, minute } = behavior;
  const y = start.getFullYear();
  const m = start.getMonth();
  if (behavior.mode === 'daily') return new Date(y, m, start.getDate() + 1, hour, minute);
  if (behavior.mode === 'weekly') return new Date(y, m, start.getDate() + 7, hour, minute);
  if (behavior.mode === 'monthly') {
    const ny = m === 11 ? y + 1 : y;
    const nm = (m + 1) % 12;
    return new Date(ny, nm, Math.min(behavior.dayOfMonth, daysInMonth(ny, nm)), hour, minute);
  }
  return null;
};

/** Clave del periodo en curso o `null` si el modo no es periódico. */
export const currentPeriodKey = (behavior, now = new Date()) => {
  const start = isPeriodic(behavior) ? periodStart(behavior, now) : null;
  return start ? periodKeyOf(start) : null;
};

/* ------------------------------------------------------------ reinicio */

const directTasks = (tasks, sectionId) => tasks.filter((task) => task.sectionId === sectionId && !task.parentId);

const countDone = (tasks, sectionId) => {
  const own = directTasks(tasks, sectionId);
  return { done: own.filter((task) => task.status === 'done').length, total: own.length };
};

const reopenTasks = (tasks, sectionId, at) => tasks.map((task) => (
  task.sectionId === sectionId && task.status === 'done'
    ? { ...task, status: 'not_started', completedAt: null, updatedAt: at }
    : task
));

/**
 * Cierra los periodos vencidos de las categorías periódicas y desmarca sus
 * tareas. Devuelve `null` si no hay nada que hacer y, si lo hay, las listas
 * nuevas y un resumen por categoría (para avisar al usuario).
 */
export const applyRollovers = (sections, tasks, now = new Date()) => {
  let nextSections = null;
  let nextTasks = tasks;
  const summaries = [];

  sections.forEach((section, index) => {
    const behavior = normalizeBehavior(section.behavior);
    if (!isPeriodic(behavior)) return;
    const key = currentPeriodKey(behavior, now);
    const state = normalizeBehaviorState(section.behaviorState);
    if (state.periodKey === key) return;

    const previous = parseKey(state.periodKey);
    let behaviorState;
    if (!previous || previous > now) {
      // Recién configurada (o reloj atrasado): empieza a contar sin desmarcar nada.
      behaviorState = { ...state, periodKey: key };
    } else {
      const closed = countDone(nextTasks, section.id);
      const history = [...state.history, { key: state.periodKey, ...closed }];
      // Periodos enteros sin abrir la app: cuentan como no cumplidos.
      let cursor = nextPeriodStart(behavior, previous);
      for (let guard = 0; cursor && periodKeyOf(cursor) < key && guard < HISTORY_LIMIT; guard += 1) {
        history.push({ key: periodKeyOf(cursor), done: 0, total: closed.total });
        cursor = nextPeriodStart(behavior, cursor);
      }
      behaviorState = { periodKey: key, history: history.slice(-HISTORY_LIMIT) };
      // Marca determinista (inicio del periodo): dos dispositivos abiertos a la vez
      // producen exactamente el mismo documento y no generan un falso conflicto.
      nextTasks = reopenTasks(nextTasks, section.id, parseKey(key).toISOString());
      summaries.push({ sectionId: section.id, title: section.title, mode: behavior.mode, ...closed });
    }
    nextSections = nextSections ?? [...sections];
    nextSections[index] = { ...section, behaviorState };
  });

  return nextSections ? { sections: nextSections, tasks: nextTasks, summaries } : null;
};

/** Reinicio manual: cierra la ronda actual y desmarca todo. */
export const resetSectionNow = (section, tasks, now = new Date()) => {
  const behavior = normalizeBehavior(section.behavior);
  const state = normalizeBehaviorState(section.behaviorState);
  const closed = countDone(tasks, section.id);
  const key = isPeriodic(behavior) ? state.periodKey ?? currentPeriodKey(behavior, now) : periodKeyOf(now);
  return {
    section: {
      ...section,
      behaviorState: {
        periodKey: isPeriodic(behavior) ? currentPeriodKey(behavior, now) : null,
        history: closed.total ? [...state.history, { key, ...closed }].slice(-HISTORY_LIMIT) : state.history,
      },
    },
    tasks: reopenTasks(tasks, section.id, now.toISOString()),
  };
};

/** Al cambiar el comportamiento: el periodo empieza ahora; el historial solo se conserva si el modo no cambia. */
export const behaviorStateFor = (previousBehavior, nextBehavior, previousState, now = new Date()) => {
  const state = normalizeBehaviorState(previousState);
  return {
    periodKey: currentPeriodKey(nextBehavior, now),
    history: previousBehavior?.mode === nextBehavior.mode ? state.history : [],
  };
};

/* ------------------------------------------------------- lectura y UI */

export const periodNoun = (mode, count = 1) => ({
  daily: count === 1 ? 'día' : 'días',
  weekly: count === 1 ? 'semana' : 'semanas',
  monthly: count === 1 ? 'mes' : 'meses',
  checklist: count === 1 ? 'ronda' : 'rondas',
}[mode] ?? '');

export const thisPeriodLabel = (mode) => ({
  daily: 'hoy',
  weekly: 'esta semana',
  monthly: 'este mes',
  checklist: 'en esta ronda',
}[mode] ?? '');

export const formatTime = (behavior) => `${pad(behavior.hour)}:${pad(behavior.minute)}`;

const shortDate = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' });

/** "en 2 días", "en 5 h", "en 12 min". */
export const formatRelative = (date, now = new Date()) => {
  const minutes = Math.max(0, Math.round((date - now) / 60000));
  if (minutes < 60) return `en ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 12) return `en ${hours} h`;
  // Más allá de unas horas se cuenta en días de calendario: «hoy», «mañana», «en 3 días».
  const day = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const days = Math.round((day(date) - day(now)) / 86400000);
  if (days <= 0) return `hoy a las ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return days === 1 ? 'mañana' : `en ${days} días`;
};

/** Frase que explica el comportamiento, para el inspector y la tarjeta. */
export const describeBehavior = (behavior) => {
  const time = formatTime(behavior);
  switch (behavior.mode) {
    case 'daily': return `Se desmarcan cada día a las ${time}.`;
    case 'weekly': return `Se desmarcan cada ${WEEKDAY_NAME[behavior.weekday]} a las ${time}.`;
    case 'monthly': return `Se desmarcan el día ${behavior.dayOfMonth} de cada mes a las ${time}.`;
    case 'checklist': return 'Se reinician cuando pulses «Nueva ronda».';
    case 'sequence': return 'Se completan en orden: la siguiente se desbloquea al terminar la anterior.';
    case 'shopping': return 'Cada subcategoría es un pasillo. Marca lo que echas al carro y, al terminar, la lista queda lista para la próxima compra.';
    default: return 'Las tareas se completan una vez y quedan hechas.';
  }
};

/** Etiqueta corta para la tarjeta del lienzo. */
export const behaviorBadge = (behavior) => {
  const time = formatTime(behavior);
  switch (behavior.mode) {
    case 'daily': return `Diario · ${time}`;
    case 'weekly': return `Semanal · ${WEEKDAY_NAME[behavior.weekday].slice(0, 3)} ${time}`;
    case 'monthly': return `Mensual · día ${behavior.dayOfMonth}`;
    case 'checklist': return 'Checklist';
    case 'sequence': return 'Ruta';
    case 'shopping': return 'Lista de compras';
    default: return '';
  }
};

const metGoal = (entry, goal) => entry.total > 0 && entry.done >= Math.min(goal ?? entry.total, entry.total);

/**
 * Resumen vivo de la categoría: avance del periodo, meta, racha, próximo
 * reinicio e historial reciente.
 */
export const behaviorSummary = (section, tasks, now = new Date()) => {
  const behavior = normalizeBehavior(section.behavior);
  const state = normalizeBehaviorState(section.behaviorState);
  const current = countDone(tasks, section.id);
  const goal = behavior.goal ? Math.min(behavior.goal, current.total || behavior.goal) : current.total;
  const met = metGoal(current, behavior.goal);

  let streak = 0;
  for (let index = state.history.length - 1; index >= 0 && metGoal(state.history[index], behavior.goal); index -= 1) {
    streak += 1;
  }
  if (met && behavior.mode !== 'checklist') streak += 1;

  const start = isPeriodic(behavior) ? periodStart(behavior, now) : null;
  const nextReset = start ? nextPeriodStart(behavior, start) : null;

  return {
    behavior,
    ...current,
    goal,
    met,
    streak,
    nextReset,
    nextResetLabel: nextReset ? `${shortDate.format(nextReset)} · ${formatTime(behavior)}` : '',
    nextResetRelative: nextReset ? formatRelative(nextReset, now) : '',
    history: state.history.slice(-8).map((entry) => ({ ...entry, met: metGoal(entry, behavior.goal) })),
  };
};

/** Ruta de aprendizaje: la primera tarea pendiente está activa y las demás pendientes, bloqueadas. */
export const sequenceState = (orderedTasks) => {
  const pending = orderedTasks.filter((task) => task.status !== 'done');
  return {
    currentId: pending[0]?.id ?? null,
    locked: new Set(pending.slice(1).map((task) => task.id)),
    step: orderedTasks.length - pending.length + (pending.length ? 1 : 0),
  };
};

/* ------------------------------------------------- lenguaje natural */

const strip = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const DAY_WORDS = [
  ['domingo', 0], ['lunes', 1], ['martes', 2], ['miercoles', 3], ['jueves', 4], ['viernes', 5], ['sabado', 6],
];

const NUMBER_WORDS = { una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };

/**
 * Interpreta una descripción como «quiero que se reinicien todos los domingos
 * después de las 12» y devuelve el comportamiento resultante (o null si no
 * entiende nada). No usa servicios externos.
 */
export const parseBehavior = (text, base = DEFAULT_BEHAVIOR) => {
  const input = strip(text ?? '').trim();
  if (!input) return null;
  const next = { ...normalizeBehavior(base), note: (text ?? '').trim().slice(0, 280) };
  let understood = false;

  const day = DAY_WORDS.find(([word]) => new RegExp(`\\b${word}s?\\b`).test(input));

  if (/\b(super|supermercado|mercado|compras?|lista de (la )?compra|feria|despensa)\b/.test(input)) {
    next.mode = 'shopping';
    understood = true;
  } else if (/\b(en orden|paso a paso|una (tarea )?(a|por) (la )?vez|secuencia|ruta|curso|leccion|modulo|desbloque)/.test(input)) {
    next.mode = 'sequence';
    understood = true;
  } else if (/\b(manual|cuando (yo )?(quiera|decida|pulse)|reutiliz|checklist|cada (clase|sesion|viaje|vez que))/.test(input)) {
    next.mode = 'checklist';
    understood = true;
  } else if (/\b(mensual|cada mes|todos los meses|al mes|del mes)\b/.test(input)) {
    next.mode = 'monthly';
    understood = true;
  } else if (day || /\b(semanal|cada semana|todas las semanas|a la semana|por semana)\b/.test(input)) {
    next.mode = 'weekly';
    understood = true;
  } else if (/\b(diari|cada dia|todos los dias|al dia|por dia|habito)/.test(input)) {
    next.mode = 'daily';
    understood = true;
  } else if (/\b(normal|una sola vez|una vez)\b/.test(input)) {
    next.mode = 'list';
    understood = true;
  }

  if (day) {
    next.weekday = day[1];
    understood = true;
  }

  // Hora: «a las 9», «después de las 12», «8:30 pm», «mediodía», «medianoche».
  if (/mediodia/.test(input)) {
    next.hour = 12; next.minute = 0; understood = true;
  } else if (/medianoche/.test(input)) {
    next.hour = 0; next.minute = 0; understood = true;
  } else {
    const time = /(?:a las|a la|despues de las|desde las|tras las|antes de las|las)\s+(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|de la manana|de la tarde|de la noche|hrs|h)?/.exec(input)
      ?? /\b(\d{1,2})[:.](\d{2})\s*(am|pm)?\b/.exec(input)
      ?? /\b(\d{1,2})\s*(am|pm)\b/.exec(input);
    if (time) {
      let hour = Number(time[1]);
      const minute = time[2] && /^\d{2}$/.test(time[2]) ? Number(time[2]) : 0;
      const suffix = time[3] ?? (time[2] && !/^\d{2}$/.test(time[2]) ? time[2] : '');
      if (/pm|tarde|noche/.test(suffix) && hour < 12) hour += 12;
      if (/am|manana/.test(suffix) && hour === 12) hour = 0;
      if (hour <= 23 && minute <= 59) {
        next.hour = hour;
        next.minute = minute;
        understood = true;
      }
    }
  }

  const dayOfMonth = /\bdia (\d{1,2})\b/.exec(input);
  if (dayOfMonth && next.mode === 'monthly') {
    next.dayOfMonth = int(dayOfMonth[1], 1, 31, 1);
    understood = true;
  } else if (/\b(primer dia|inicio de mes|principio de mes)\b/.test(input)) {
    next.dayOfMonth = 1;
  }

  // Meta: «al menos 5», «mínimo tres», «5 de 7».
  const goal = /\b(?:al menos|minimo|como minimo|por lo menos)\s+(\d{1,2}|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b/.exec(input)
    ?? /\b(\d{1,2}) de (\d{1,2})\b/.exec(input);
  if (goal) {
    const value = NUMBER_WORDS[goal[1]] ?? Number(goal[1]);
    if (value > 0) {
      next.goal = value;
      understood = true;
    }
  } else if (/\b(todas|todo)\b/.test(input)) {
    next.goal = null;
  }

  return understood ? next : null;
};

/** Ejemplos que se muestran en el campo de descripción libre. */
export const BEHAVIOR_EXAMPLES = [
  'Recordatorios que se reinicien todos los domingos después de las 12',
  'Hábito diario que se desmarque a las 6 am, al menos 3',
  'Ruta de aprendizaje: una lección a la vez',
  'Meta mensual el día 1',
  'Lista para el supermercado que pueda reutilizar',
];
