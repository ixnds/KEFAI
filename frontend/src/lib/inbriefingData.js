/**
 * Datos y persistencia compartida del Brief Diario, Registro de Horas / Turnos KAB y Proyectos.
 *
 * Aislamiento multi-usuario:
 * - Solo la cuenta propietaria (`isOwnerAccount`) conserva los presets personales
 *   de Tomás (KAB Organization, White Dog, Antigravity, Drive Hub).
 * - Cualquier otro usuario (nuevo o invitado) recibe un Brief personal limpio,
 *   editable y útil con su propio nombre, fecha actual y cero datos ajenos.
 * - Las claves de localStorage se aíslan por `account.id`.
 */

export const INBRIEFING_LOCAL_KEY = 'kefai:inbriefing:v1';

const OWNER_EMAILS = new Set(['makowbrao@gmail.com', 'tomasriveroscc@gmail.com']);
const OWNER_USERNAMES = new Set(['tomas', 'sai1ss']);

export function isOwnerAccount(account) {
  if (!account) return false;
  const email = String(account.email || '').trim().toLowerCase();
  const username = String(account.username || '').trim().toLowerCase();
  return OWNER_EMAILS.has(email) || OWNER_USERNAMES.has(username);
}

export function getUserDisplayName(account) {
  if (!account) return '';
  const raw = String(account.username || '').trim()
    || String(account.email || '').split('@')[0].trim();
  if (!raw) return '';
  const clean = raw.replace(/[._-]+/g, ' ').trim();
  return clean
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

function todayISO() {
  const dt = new Date();
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function addDaysISO(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function toShortLabel(iso) {
  const parts = String(iso || '').split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
}

export function createPersonalBriefing(account = null) {
  const name = getUserDisplayName(account);
  const today = todayISO();
  return {
    date: today,
    generated_at: 'Actualizado hoy',
    mode: 'personal',
    greeting: name ? `Hola, ${name}` : 'Tu Brief Diario',
    summary_line: 'Organiza tus 3 prioridades del día, gestiona tus tareas en el Tablero y conecta tu correo o calendario cuando quieras.',
    top3: [
      {
        id: 'top-1',
        pillar: 'ingresos',
        badge: 'Prioridad #1',
        title: 'Define tu meta más importante de hoy',
        detail: 'Pulsa «Editar Top 3» para escribir tus objetivos reales y marcarlos al completarlos.',
      },
      {
        id: 'top-2',
        pillar: 'producto',
        badge: 'Organización',
        title: 'Arma tus categorías en el Tablero',
        detail: 'Crea secciones para Trabajo, Personal, Estudios o Compras, o carga la plantilla inicial en 1 toque.',
      },
      {
        id: 'top-3',
        pillar: 'personal',
        badge: 'Conectores',
        title: 'Conecta tu Gmail o Google Calendar en KEISON',
        detail: 'Desde el botón KEISON → Conectores puedes vincular tu propio correo y agenda de forma privada.',
      },
    ],
    checks: {},
    gmail_urgent: [],
    calendar: {
      events: [],
      deep_work_blocks: [
        { range: '09:00 – 11:00', suggestion: 'Bloque de enfoque profundo para avanzar tu prioridad #1.' },
        { range: '15:00 – 16:30', suggestion: 'Cierre de pendientes, mensajes y planificación del día siguiente.' },
      ],
      tomorrow_heads_up: '',
    },
    pipeline: {
      leads_followup: [],
      projects: [],
    },
    antigravity_projects: [],
    tech_health: {
      all_green: true,
      headline: 'Tu espacio KEFAI está activo y sincronizado de forma privada.',
    },
    english_micro: {
      trap_es: "Decir 'Actually' cuando quieres decir 'Actualmente'",
      wrong_en: 'Actually, I am working on a new project.',
      right_en: 'Currently, I am working on a new project.',
      why: "'Actually' significa 'de hecho'. Para hablar de algo en curso hoy usa 'currently'.",
      phrase_en: "Let's align on the top three priorities before jumping into details.",
      phrase_es: 'Alineemos las tres prioridades principales antes de entrar en detalles.',
    },
  };
}

export function createPersonalTimesheet(account = null) {
  const name = getUserDisplayName(account);
  const start = todayISO();
  const end = addDaysISO(start, 13);
  const payday = addDaysISO(end, 5);
  return {
    worker_name: name || '',
    company: '',
    recipient_email: '',
    default_break_minutes: 30,
    recent_projects: [],
    periods: [
      {
        id: `${start}_${end}`,
        start_date: start,
        end_date: end,
        period_label: `${toShortLabel(start)} - ${toShortLabel(end)}`,
        payday,
        status: 'activo',
        shifts: [],
      },
    ],
  };
}

export const DEFAULT_ANTIGRAVITY_PROJECTS = [
  {
    id: 'prj-kefai',
    name: 'KEFAI',
    status: 'LIVE v3.4',
    updatedAt: '2026-12-31',
    lastStep: 'Arquitectura multi-usuario, inBriefing editable y atajos inteligentes listos.',
    nextStep: 'Validar experiencia multi-usuario y conectores de correo/calendario.',
    repo: 'ixnds/KEFAI',
  },
  {
    id: 'prj-inbriefing',
    name: 'inBriefing & KAB',
    status: 'LIVE v1.0',
    updatedAt: '2026-12-31',
    lastStep: 'Automatizaciones L–V 6:00 AM / S–D 8:00 AM y timesheet PDF oficial KAB listos.',
    nextStep: 'Registrar turnos de quincena 12-28-2026/01-10-2027 (pago viernes 15 ene).',
    repo: 'Drive · INBRIEFING',
  },
  {
    id: 'prj-englishflow',
    name: 'EnglishFlow',
    status: 'READY V6',
    updatedAt: '2026-12-25',
    lastStep: 'Copy nativo carismático y arquitectura V6 completada al 100%.',
    nextStep: 'Ejecutar npm.cmd run publish en local y probar PWA en iPhone.',
    repo: 'ixnds/englishflow',
  },
  {
    id: 'prj-casaflow',
    name: 'CasaFlow',
    status: 'ACTIVO',
    updatedAt: '2026-12-31',
    lastStep: 'Bootstrap idempotente POSTGRES_DB_NAME para DB aislada en Railway.',
    nextStep: 'Verificar volumen Postgres en Railway y avanzar hito de finanzas.',
    repo: 'ixnds/casaflow',
  },
  {
    id: 'prj-whitedogcmr',
    name: 'WhitedogCMR',
    status: 'LIVE PWA',
    updatedAt: '2026-12-29',
    lastStep: 'Paridad estática completa (auditoría cliente + discovery) desplegada en GitHub Pages.',
    nextStep: 'Dar seguimiento a los 8 leads high-ticket del 28 dic (Edmonton + Chile).',
    repo: 'ixnds/WhitedogCMR',
  },
  {
    id: 'prj-whitedog-radar',
    name: 'White Dog Radar',
    status: 'ACTIVO',
    updatedAt: '2026-12-28',
    lastStep: 'Sección Primer Contacto restaurada (mensajes ejecutivo, analítico y resolutivo).',
    nextStep: 'Contactar Ridgeline Solar & Zavy Woodworks (Edmonton) y 2 leads de Chile.',
    repo: 'ixnds/white-dog-radar',
  },
];

export const DEFAULT_BRIEFING = {
  date: '2026-12-31',
  generated_at: 'Actualizado · America/Edmonton',
  mode: 'semana',
  greeting: 'Buenos días, Tomás',
  summary_line: 'Cierre de año con KEFAI, Gmail y GitHub en verde. Foco: seguimiento a tus 8 leads del 28 dic (Edmonton + Chile) y publicar EnglishFlow v6.',
  top3: [
    {
      id: 'top-1',
      pillar: 'ingresos',
      badge: 'Ingresos · White Dog',
      title: 'Dar seguimiento a Ridgeline Solar & Zavy Woodworks',
      detail: '2 prospectos en Edmonton y 6 en Chile dentro de WHITE DOG CAPTACION HIGH TICKET (2026-12-28).',
    },
    {
      id: 'top-2',
      pillar: 'producto',
      badge: 'Producto · Código',
      title: 'Publicar EnglishFlow v6 y revisar CasaFlow',
      detail: 'EnglishFlow está listo para publicar (npm.cmd run publish); CasaFlow tuvo push hoy.',
    },
    {
      id: 'top-3',
      pillar: 'personal',
      badge: 'Proyectos · KEISON',
      title: 'Revisar avances de proyectos Antigravity en KEISON',
      detail: 'Sincroniza los cuadros automáticos al carril derecho para ver cada último paso sin mezclar con tu lienzo.',
    },
  ],
  checks: {},
  gmail_urgent: [
    {
      category: 'Conectores',
      sender: 'Gmail Plugin',
      subject: 'Gmail conectado · Sin correos críticos bloqueantes',
      summary: 'La lectura de tu bandeja está operativa para tus briefings matutinos.',
      action: 'Usa KEISON → Conectores cuando quieras revisar correos no leídos al instante.',
      urgent: false,
    },
  ],
  calendar: {
    events: [
      { time: 'Todo el día', title: 'Año Nuevo Gastronómico 🎆', note: 'Menús de pasos, cotillón y alta demanda de delivery.' },
    ],
    deep_work_blocks: [
      { range: '06:15 – 08:30', suggestion: 'Seguimiento leads Edmonton y publicar EnglishFlow v6.' },
      { range: '10:00 – 12:00', suggestion: 'Revisar CasaFlow / WhitedogCMR antes del cierre de año.' },
    ],
    tomorrow_heads_up: '2027-01-01 sin eventos agendados.',
  },
  pipeline: {
    leads_followup: [
      { name: 'RIDGELINE SOLAR (Edmonton)', status: '2026-12-28', next_step: 'Seguimiento high-ticket en inglés.' },
      { name: 'ZAVY WOODWORKS (Edmonton)', status: '2026-12-28', next_step: 'Contacto local Edmonton.' },
      { name: 'AQUAPLANTS / ASGREEN / FOVOLTEC / SOLARES CL', status: 'Chile', next_step: 'Elegir 2 para seguimiento hoy.' },
    ],
    projects: [
      { name: 'KEFAI', status: 'LIVE v3.4', next_step: 'Multi-usuario aislado + Brief editable + onboarding en 1 toque.' },
      { name: 'EnglishFlow', status: 'READY V6', next_step: 'Ejecutar npm.cmd run publish.' },
      { name: 'CasaFlow', status: 'ACTIVO', next_step: 'Verificar volumen Postgres en Railway.' },
    ],
  },
  antigravity_projects: DEFAULT_ANTIGRAVITY_PROJECTS,
  tech_health: {
    all_green: true,
    headline: 'Todo en verde — KEFAI online en Railway, Gmail conectado y workflows de GitHub exitosos.',
  },
  english_micro: {
    trap_es: "Decir 'Actually' cuando quieres decir 'Actualmente'",
    wrong_en: 'Actually, I am following up with eight prospects.',
    right_en: 'Currently, I am following up with eight prospects.',
    why: "'Actually' significa 'de hecho'. Para presente en curso usa 'currently'.",
    phrase_en: "I'm wrapping up the year with a clear roadmap — happy to reconnect early next week.",
    phrase_es: 'Estoy cerrando el año con una hoja de ruta clara; con gusto retomamos a inicios de la próxima semana.',
  },
};

export const DEFAULT_KAB = {
  worker_name: 'Tomas Riveros',
  company: 'KAB ORGANIZATION',
  recipient_email: 'kaborganization1@gmail.com',
  default_break_minutes: 30,
  recent_projects: ['Southgate HBC', 'Sherwood Park'],
  periods: [
    {
      id: '2026-12-28_2027-01-10',
      start_date: '2026-12-28',
      end_date: '2027-01-10',
      period_label: '12-28-2026/01-10-2027',
      payday: '2027-01-15',
      status: 'activo',
      shifts: [],
    },
    {
      id: '2026-12-14_2026-12-27',
      start_date: '2026-12-14',
      end_date: '2026-12-27',
      period_label: '12-14-2026/12-23-2026',
      payday: '2027-01-01',
      status: 'enviado',
      shifts: [
        { id: 'sh-20261214', date: '2026-12-14', project: 'Southgate HBC', signature: 'Tomas Riveros', in: '07:00', out: '17:30', break_min: 30, hours: 10 },
        { id: 'sh-20261215', date: '2026-12-15', project: 'Southgate HBC', signature: 'Tomas Riveros', in: '07:00', out: '17:30', break_min: 30, hours: 10 },
        { id: 'sh-20261216', date: '2026-12-16', project: 'Southgate HBC', signature: 'Tomas Riveros', in: '07:00', out: '16:30', break_min: 30, hours: 9 },
        { id: 'sh-20261217', date: '2026-12-17', project: 'Southgate HBC', signature: 'Tomas Riveros', in: '07:00', out: '17:30', break_min: 30, hours: 10 },
        { id: 'sh-20261218', date: '2026-12-18', project: 'Southgate HBC', signature: 'Tomas Riveros', in: '07:00', out: '15:30', break_min: 30, hours: 8 },
        { id: 'sh-20261221', date: '2026-12-21', project: 'Sherwood Park', signature: 'Tomas Riveros', in: '07:00', out: '17:30', break_min: 30, hours: 10 },
        { id: 'sh-20261222', date: '2026-12-22', project: 'Sherwood Park', signature: 'Tomas Riveros', in: '07:00', out: '17:30', break_min: 30, hours: 10 },
        { id: 'sh-20261223', date: '2026-12-23', project: 'Sherwood Park', signature: 'Tomas Riveros', in: '07:00', out: '15:30', break_min: 30, hours: 8 },
      ],
    },
  ],
};

export function inBriefingStorageKey(account = null) {
  return account?.id ? `kefai:inbriefing:v2:user:${account.id}` : 'kefai:inbriefing:v2:local';
}

export function ensureBriefingShape(raw, account = null) {
  const owner = isOwnerAccount(account);
  const fallbackBriefing = owner ? DEFAULT_BRIEFING : createPersonalBriefing(account);
  const fallbackKab = owner ? DEFAULT_KAB : createPersonalTimesheet(account);

  const hasSavedBriefing = raw?.briefing && Array.isArray(raw.briefing.top3) && raw.briefing.top3.length > 0;
  const sourceBriefing = hasSavedBriefing ? raw.briefing : fallbackBriefing;

  const projects = Array.isArray(sourceBriefing.antigravity_projects)
    ? (sourceBriefing.antigravity_projects.length ? sourceBriefing.antigravity_projects : (owner ? DEFAULT_ANTIGRAVITY_PROJECTS : []))
    : (owner ? DEFAULT_ANTIGRAVITY_PROJECTS : []);

  const cleanedTop3 = sourceBriefing.top3.map((item) => (
    /Reconectar permiso de Gmail|Plugins Manager/i.test(`${item?.title || ''} ${item?.detail || ''}`)
      ? fallbackBriefing.top3[2]
      : item
  ));

  const rawGmail = Array.isArray(sourceBriefing.gmail_urgent) ? sourceBriefing.gmail_urgent : fallbackBriefing.gmail_urgent;
  const hasStale403 = rawGmail.some((m) => /ACCESS_TOKEN_SCOPE_INSUFFICIENT|\(403\)/i.test(`${m?.subject || ''} ${m?.summary || ''}`));
  const cleanedGmail = hasStale403 ? fallbackBriefing.gmail_urgent : rawGmail;

  const hasSavedKab = raw?.kab && Array.isArray(raw.kab.periods) && raw.kab.periods.length > 0;
  const sourceKab = hasSavedKab ? { ...fallbackKab, ...raw.kab } : fallbackKab;

  return {
    briefing: {
      ...fallbackBriefing,
      ...sourceBriefing,
      top3: cleanedTop3,
      gmail_urgent: cleanedGmail,
      antigravity_projects: projects,
    },
    kab: sourceKab,
  };
}

export function loadInBriefingLocal(account = null) {
  try {
    const scopedKey = inBriefingStorageKey(account);
    const raw = window.localStorage.getItem(scopedKey);
    if (raw) return ensureBriefingShape(JSON.parse(raw), account);
    // Solo migra la copia legacy sin ámbito si pertenece al propietario original.
    if (isOwnerAccount(account)) {
      const legacy = window.localStorage.getItem(INBRIEFING_LOCAL_KEY);
      if (legacy) return ensureBriefingShape(JSON.parse(legacy), account);
    }
    return null;
  } catch {
    return null;
  }
}

export function saveInBriefingLocal(briefing, kab, account = null) {
  try {
    window.localStorage.setItem(inBriefingStorageKey(account), JSON.stringify({ briefing, kab }));
  } catch {
    // ignore quota
  }
}
