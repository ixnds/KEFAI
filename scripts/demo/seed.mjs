#!/usr/bin/env node
/**
 * Crea (o actualiza) las cuentas demo de KEFAI con contenido realista.
 *
 *   node scripts/demo/seed.mjs [URL]        # por defecto, producción
 *   node scripts/demo/seed.mjs http://localhost:5173
 *
 * Es idempotente: si la cuenta existe, inicia sesión y reemplaza su espacio de
 * trabajo (queda una copia en el historial en la nube del servidor).
 */

import { THEME_PRESETS } from '../../frontend/src/lib/constants.js';
import {
  currentPeriodKey,
  isPeriodic,
  normalizeBehavior,
  periodKeyOf,
  periodStart,
} from '../../frontend/src/lib/behavior.js';

/** Comportamiento de la categoría con un historial de periodos ya cerrados (racha). */
const behaviorFields = (entry, now) => {
  if (!entry.behavior) return {};
  const behavior = normalizeBehavior(entry.behavior);
  const history = [];
  if (isPeriodic(behavior)) {
    let start = periodStart(behavior, now);
    const total = entry.tasks.length;
    for (const ratio of [...(entry.behaviorHistory ?? [])].reverse()) {
      start = periodStart(behavior, new Date(start.getTime() - 60000));
      history.unshift({ key: periodKeyOf(start), done: Math.round(ratio * total), total });
    }
  }
  return { behavior, behaviorState: { periodKey: currentPeriodKey(behavior, now), history } };
};
import { DEMO_PASSWORD, PERSONAS } from './personas.mjs';

const BASE = (process.argv[2] ?? 'https://kefai-task.up.railway.app').replace(/\/$/, '');
const STATUS = { todo: 'not_started', doing: 'in_progress', blocked: 'blocked', done: 'done' };
const DAY = 86400000;

const pad = (value) => String(value).padStart(2, '0');
const isoDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const monthId = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
const addDays = (date, days) => new Date(date.getTime() + days * DAY);

/* ------------------------------------------------------------ documento */

const CARD_WIDTH = 300;
const COLUMN_GAP = 36;
const ROW_GAP = 44;

const estimateHeight = (section) =>
  104 + section.tasks.length * 46 + 70 + (section.children ?? []).reduce((sum, child) => sum + estimateHeight(child) + 16, 0);

function buildMonth(persona, now, { suffix = '', shiftDays = 0, finished = false } = {}) {
  const sections = [];
  const tasks = [];
  const columns = new Map();
  const createdAt = addDays(now, shiftDays - 20).toISOString();

  const addSection = (entry, parent, order) => {
    const id = `sec-${persona.key}-${entry.key}${suffix}`;
    let x = 0;
    let y = 0;
    if (!parent) {
      const column = entry.col ?? 0;
      y = columns.get(column) ?? 0;
      x = column * (CARD_WIDTH + COLUMN_GAP);
      columns.set(column, y + estimateHeight(entry) + ROW_GAP);
    }
    sections.push({
      id,
      parentId: parent,
      title: entry.title,
      notes: '',
      color: entry.color,
      x,
      y,
      width: CARD_WIDTH,
      collapsed: false,
      ...behaviorFields(entry, now),
      order,
      createdAt,
      updatedAt: createdAt,
    });
    entry.tasks.forEach((task, index) => {
      const status = finished ? (index === 2 ? 'not_started' : 'done') : STATUS[task.s];
      const due = typeof task.d === 'number' ? isoDate(addDays(now, task.d + shiftDays)) : null;
      tasks.push({
        id: `task-${persona.key}-${entry.key}-${index}${suffix}`,
        sectionId: id,
        parentId: null,
        title: task.t,
        notes: task.n ?? '',
        status,
        priority: task.p ?? 'medium',
        urgent: Boolean(task.u) && status !== 'done',
        due,
        tags: task.tags ?? [],
        order: index,
        createdAt,
        updatedAt: createdAt,
        completedAt: status === 'done' ? addDays(now, shiftDays - (index % 4)).toISOString() : null,
      });
    });
    (entry.children ?? []).forEach((child, index) => addSection(child, id, index));
  };

  persona.sections.forEach((entry, index) => addSection(entry, null, index));
  return { sections, tasks };
}

function focusHistory(persona, now) {
  const history = {};
  const { streak, todaySessions } = persona.focus;
  for (let offset = 0; offset < streak; offset += 1) {
    const sessions = offset === 0 ? todaySessions : 2 + ((offset * 7 + persona.key.length) % 4);
    history[isoDate(addDays(now, -offset))] = { sessions, minutes: sessions * 25 };
  }
  // Algunos días sueltos antes de la racha actual.
  [streak + 2, streak + 4, streak + 7].forEach((offset, index) => {
    history[isoDate(addDays(now, -offset))] = { sessions: 1 + index, minutes: (1 + index) * 25 };
  });
  return history;
}

function buildDocument(persona, now = new Date()) {
  const preset = THEME_PRESETS.find((item) => item.name === persona.theme) ?? THEME_PRESETS[0];
  const active = buildMonth(persona, now);
  const previousDate = new Date(now.getFullYear(), now.getMonth() - 1, 15);
  const previous = buildMonth(persona, now, { suffix: '-prev', shiftDays: -30, finished: true });
  const [selectedKey, selectedIndex] = persona.selected.split(':');
  const selectedSectionId = `sec-${persona.key}-${selectedKey}`;
  const selectedTaskId = `task-${persona.key}-${selectedKey}-${selectedIndex}`;
  const view = {
    pan: { x: 0, y: 0 },
    zoom: 1,
    selectedSectionId,
    selectedTaskId,
    sidebarOpen: true,
    inspectorOpen: true,
    expanded: Object.fromEntries(active.sections.filter((s) => !s.parentId).map((s) => [s.id, true])),
  };
  const activeMonthId = monthId(now);
  const previousMonthId = monthId(previousDate);

  return {
    version: 4,
    workspace: {
      id: `ws-demo-${persona.key}`,
      name: persona.workspace,
      createdAt: addDays(now, -45).toISOString(),
      updatedAt: now.toISOString(),
    },
    sections: active.sections,
    tasks: active.tasks,
    trash: [],
    settings: {
      theme: {
        primary: preset.primary,
        secondary: preset.secondary,
        tertiary: preset.tertiary,
        surface: preset.surface,
      },
      pomodoro: {
        workMinutes: 25,
        breakMinutes: 5,
        longBreakMinutes: 15,
        roundsBeforeLongBreak: 4,
        autoStartBreaks: true,
        sound: true,
        scene: persona.focus.scene ?? 'rocket',
        history: focusHistory(persona, now),
      },
      showGrid: true,
      reduceMotion: false,
      confirmDelete: false,
      showCompletedOnCanvas: true,
    },
    view,
    filters: { query: '', statuses: [], priorities: [], urgentOnly: false, hideDone: false },
    activeMonthId,
    months: [
      { id: previousMonthId, sections: previous.sections, tasks: previous.tasks, trash: [], view: { ...view, selectedSectionId: null, selectedTaskId: null } },
      { id: activeMonthId, sections: active.sections, tasks: active.tasks, trash: [], view },
    ],
    monthlyTemplate: {
      sourceMonthId: previousMonthId,
      savedAt: addDays(now, -20).toISOString(),
      sections: previous.sections,
      tasks: previous.tasks.map((task) => ({ ...task, status: 'not_started', completedAt: null })),
    },
  };
}

/* ------------------------------------------------------------------ API */

class Session {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
  }

  async request(path, { method = 'GET', body } = {}) {
    if (method !== 'GET' && !this.cookies.has('csrftoken')) await this.request('/api/auth/csrf/');
    const headers = { Accept: 'application/json', Origin: this.base, Referer: `${this.base}/` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (method !== 'GET') headers['X-CSRFToken'] = this.cookies.get('csrftoken');
    const response = await fetch(`${this.base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const cookie of response.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      this.cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    const payload = await response.json().catch(() => null);
    return { status: response.status, payload };
  }
}

async function seedPersona(persona) {
  const session = new Session(BASE);
  let result = await session.request('/api/auth/register/', {
    method: 'POST',
    body: { username: persona.username, email: persona.email, password: DEMO_PASSWORD },
  });
  let created = result.status === 201;
  if (!created) {
    result = await session.request('/api/auth/login/', {
      method: 'POST',
      body: { username: persona.username, password: DEMO_PASSWORD, remember: true },
    });
    if (result.status !== 200) throw new Error(`${persona.username}: no se pudo entrar (${result.status} ${result.payload?.error ?? ''})`);
  }
  const current = await session.request('/api/workspace/');
  const document = buildDocument(persona);
  const saved = await session.request('/api/workspace/', {
    method: 'PUT',
    body: { document, expectedRevision: current.payload?.revision ?? 0 },
  });
  if (saved.status !== 200) throw new Error(`${persona.username}: no se pudo guardar (${saved.status} ${saved.payload?.error ?? ''})`);
  const stats = `${document.sections.length} categorías, ${document.tasks.length} tareas`;
  console.log(`${created ? 'creada    ' : 'actualizada'} ${persona.username.padEnd(16)} rev ${saved.payload.revision} · ${stats}`);
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('seed.mjs')) {
  console.log(`Sembrando cuentas demo en ${BASE}`);
  for (const persona of PERSONAS) {
    await seedPersona(persona);
  }
}

export { buildDocument };
