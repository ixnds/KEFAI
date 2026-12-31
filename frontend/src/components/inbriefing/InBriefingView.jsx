/**
 * inBriefing & Turnos KAB — Integrated native view inside KEFAI.
 * Lazy-loaded via React.lazy so entry bundle stays lean.
 * Persists to PostgreSQL via GET/PUT /api/inbriefing when signed in,
 * or cleanly offline in localStorage when using local mode.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import BrandLogo from '../BrandLogo';
import { getInBriefing, saveInBriefing } from '../../lib/api';
import '../../styles/inbriefing.css';

const LOCAL_KEY = 'kefai:inbriefing:v1';
const RATE_KEY = 'kefai:inbriefing:rate';
const RATE_MASK_KEY = 'kefai:inbriefing:rate_masked';
const DRIVE_HUB_URL = 'https://drive.google.com/drive/folders/1bMoEpnhbuHoFr996dENd3Vlg02KqgOO7';
const KAB_DRIVE_URL = 'https://drive.google.com/drive/folders/1phOHoKP29sN9dSjvQSsAnEKis_gEPPiK';
const RING_CIRC = 2 * Math.PI * 22;

const DEFAULT_BRIEFING = {
  date: '2026-12-31',
  generated_at: 'Actualizado · America/Edmonton',
  mode: 'semana',
  greeting: 'Buenos días, Tomás',
  summary_line: 'Cierre de año con KEFAI y GitHub en verde. Foco: seguimiento a tus 8 leads del 28 dic (Edmonton + Chile) y publicar EnglishFlow v6.',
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
      badge: 'Personal · Conectores',
      title: 'Reconectar permiso de Gmail en Plugins Manager',
      detail: 'Para que el resumen de correos no leídos entre automáticamente cada mañana.',
    },
  ],
  checks: {},
  gmail_urgent: [
    {
      category: 'Técnico',
      sender: 'Plugin Gmail',
      subject: 'Lectura de Gmail requiere reconexión de permisos (403)',
      summary: 'El token actual devolvió ACCESS_TOKEN_SCOPE_INSUFFICIENT al buscar correos.',
      action: 'Reconectar Gmail en Plugins Manager.',
      urgent: true,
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
      { name: 'KEFAI', status: 'LIVE v2.6', next_step: 'inBriefing + Turnos KAB integrados en nube.' },
      { name: 'EnglishFlow', status: 'READY V6', next_step: 'Ejecutar npm.cmd run publish.' },
      { name: 'CasaFlow', status: 'Activo', next_step: 'Continuar siguiente hito de finanzas.' },
    ],
  },
  tech_health: {
    all_green: true,
    headline: 'Todo en verde — KEFAI online en Railway y workflows de GitHub exitosos.',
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

const DEFAULT_KAB = {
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

function parseISO(iso) {
  const p = String(iso || '').split('-').map(Number);
  if (p.length !== 3 || Number.isNaN(p[0])) return new Date();
  return new Date(p[0], p[1] - 1, p[2]);
}
function toISO(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
function toUSDate(iso) {
  const p = String(iso || '').split('-');
  return p.length === 3 ? `${p[1]}-${p[2]}-${p[0]}` : iso || '';
}
function to12h(hhmm) {
  const [hs, ms] = String(hhmm || '00:00').split(':');
  let h = parseInt(hs, 10);
  const m = String(parseInt(ms || '0', 10)).padStart(2, '0');
  if (Number.isNaN(h)) return hhmm || '';
  const ap = h >= 12 ? 'pm' : 'am';
  h %= 12;
  if (h === 0) h = 12;
  return `${h}:${m}${ap}`;
}
function calcHours(inStr, outStr, breakMin) {
  if (!inStr || !outStr) return 0;
  const [ih, im] = inStr.split(':').map(Number);
  const [oh, om] = outStr.split(':').map(Number);
  if ([ih, im, oh, om].some(Number.isNaN)) return 0;
  const mins = Math.max(0, (oh * 60 + om) - (ih * 60 + im) - (Number(breakMin) || 0));
  return Math.round((mins / 60) * 100) / 100;
}
function fmtHrs(h) {
  const n = Math.round((Number(h) || 0) * 100) / 100;
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')}hrs.`;
}
function addDays(iso, days) {
  const dt = parseISO(iso);
  dt.setDate(dt.getDate() + days);
  return toISO(dt);
}
function nextFridayAfter(iso) {
  const dt = parseISO(iso);
  let diff = (5 - dt.getDay() + 7) % 7;
  if (diff === 0) diff = 7;
  dt.setDate(dt.getDate() + diff);
  return toISO(dt);
}
function daysBetween(isoA, isoB) {
  return Math.round((parseISO(isoB) - parseISO(isoA)) / 86400000);
}
function periodTotal(period) {
  if (!period || !Array.isArray(period.shifts)) return 0;
  return Math.round(period.shifts.reduce((acc, s) => acc + (Number(s.hours) || 0), 0) * 100) / 100;
}

function loadLocal() {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default function InBriefingView({ account, onClose, notify }) {
  const initialLocal = useMemo(() => loadLocal(), []);
  const [subTab, setSubTab] = useState('briefing');
  const [briefing, setBriefing] = useState(() => (initialLocal?.briefing?.top3 ? initialLocal.briefing : DEFAULT_BRIEFING));
  const [kab, setKab] = useState(() => (initialLocal?.kab?.periods?.length ? initialLocal.kab : DEFAULT_KAB));
  const [syncLabel, setSyncLabel] = useState(account ? 'Cargando nube…' : 'Modo local');
  const [selectedPeriodId, setSelectedPeriodId] = useState(() => {
    const periods = initialLocal?.kab?.periods?.length ? initialLocal.kab.periods : DEFAULT_KAB.periods;
    return (periods.find((p) => p.status === 'activo') || periods[0])?.id || '';
  });

  // Shift form state
  const [shiftDate, setShiftDate] = useState(() => toISO(new Date()));
  const [shiftProject, setShiftProject] = useState('Southgate HBC');
  const [shiftIn, setShiftIn] = useState('07:00');
  const [shiftOut, setShiftOut] = useState('17:30');
  const [shiftBreak, setShiftBreak] = useState(30);
  const [shiftSig, setShiftSig] = useState('Tomas Riveros');
  const [rate, setRate] = useState(() => window.localStorage.getItem(RATE_KEY) || '');
  const [rateMasked, setRateMasked] = useState(() => window.localStorage.getItem(RATE_MASK_KEY) !== '0');

  const saveTimerRef = useRef(null);
  const kabLogoUrl = `${import.meta.env.BASE_URL}brand/kab-logo.jpg`;

  // Load from backend when signed in
  useEffect(() => {
    if (!account) {
      setSyncLabel('Modo local');
      return undefined;
    }
    let alive = true;
    getInBriefing()
      .then((res) => {
        if (!alive) return;
        if (res?.briefing && Array.isArray(res.briefing.top3) && res.briefing.top3.length) {
          setBriefing(res.briefing);
        }
        if (res?.kab && Array.isArray(res.kab.periods) && res.kab.periods.length) {
          setKab(res.kab);
          setSelectedPeriodId((prev) => (res.kab.periods.some((p) => p.id === prev) ? prev : (res.kab.periods.find((p) => p.status === 'activo') || res.kab.periods[0]).id));
        }
        setSyncLabel('Sincronizado en nube');
      })
      .catch(() => {
        if (alive) setSyncLabel('Copia local (sin conexión)');
      });
    return () => { alive = false; };
  }, [account]);

  // Persist changes locally always + debounced PUT to PostgreSQL when signed in
  const persistState = (nextBriefing, nextKab) => {
    try {
      window.localStorage.setItem(LOCAL_KEY, JSON.stringify({ briefing: nextBriefing, kab: nextKab }));
    } catch {
      // ignore quota
    }
    if (!account) return;
    setSyncLabel('Guardando…');
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveInBriefing({ briefing: nextBriefing, kab: nextKab })
        .then(() => setSyncLabel('Sincronizado en nube'))
        .catch(() => setSyncLabel('Error al guardar en nube'));
    }, 350);
  };

  useEffect(() => () => window.clearTimeout(saveTimerRef.current), []);

  const activePeriod = useMemo(
    () => kab.periods.find((p) => p.status === 'activo') || kab.periods[0] || null,
    [kab.periods],
  );
  const selectedPeriod = useMemo(
    () => kab.periods.find((p) => p.id === selectedPeriodId) || activePeriod,
    [kab.periods, selectedPeriodId, activePeriod],
  );

  const sortedShifts = useMemo(
    () => (selectedPeriod?.shifts || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [selectedPeriod],
  );

  const previewHours = calcHours(shiftIn, shiftOut, shiftBreak);
  const activeHours = periodTotal(activePeriod);
  const selectedHours = periodTotal(selectedPeriod);

  const todayIso = toISO(new Date());
  const elapsedDays = activePeriod ? Math.max(0, Math.min(14, daysBetween(activePeriod.start_date, todayIso) + 1)) : 0;
  const daysLeft = activePeriod ? daysBetween(todayIso, activePeriod.end_date) : 0;

  // Top 3 checks
  const checks = briefing.checks || {};
  const top3 = Array.isArray(briefing.top3) ? briefing.top3 : [];
  const doneCount = top3.filter((item) => Boolean(checks[item.id])).length;
  const ringOffset = RING_CIRC * (1 - doneCount / Math.max(top3.length, 1));

  const toggleTopItem = (id) => {
    const next = { ...briefing, checks: { ...checks, [id]: !checks[id] } };
    setBriefing(next);
    persistState(next, kab);
  };

  const speakPhrase = (text) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text));
      u.lang = 'en-US';
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore
    }
  };

  const handleAddShift = (e) => {
    e.preventDefault();
    if (!selectedPeriod || !shiftDate || !shiftProject.trim() || previewHours <= 0) {
      notify?.('Completa fecha, proyecto y horas válidas para agregar el turno.');
      return;
    }
    const newShift = {
      id: `sh-${Date.now()}`,
      date: shiftDate,
      project: shiftProject.trim(),
      signature: shiftSig.trim() || kab.worker_name || 'Tomas Riveros',
      in: shiftIn,
      out: shiftOut,
      break_min: Number(shiftBreak) || 0,
      hours: previewHours,
    };
    const nextPeriods = kab.periods.map((p) => (
      p.id === selectedPeriod.id ? { ...p, shifts: [...(p.shifts || []), newShift] } : p
    ));
    const proj = shiftProject.trim();
    const nextRecent = [proj, ...(kab.recent_projects || []).filter((n) => n !== proj)].slice(0, 8);
    const nextKab = { ...kab, recent_projects: nextRecent, periods: nextPeriods };
    setKab(nextKab);
    persistState(briefing, nextKab);
    notify?.(`Turno agregado: ${proj} (${previewHours} hrs).`);
  };

  const handleDeleteShift = (shiftId) => {
    if (!selectedPeriod) return;
    const nextPeriods = kab.periods.map((p) => (
      p.id === selectedPeriod.id ? { ...p, shifts: (p.shifts || []).filter((s) => s.id !== shiftId) } : p
    ));
    const nextKab = { ...kab, periods: nextPeriods };
    setKab(nextKab);
    persistState(briefing, nextKab);
    notify?.('Turno eliminado.');
  };

  const handleToggleStatus = () => {
    if (!selectedPeriod) return;
    const nextStatus = selectedPeriod.status === 'enviado' ? 'activo' : 'enviado';
    const nextPeriods = kab.periods.map((p) => (
      p.id === selectedPeriod.id ? { ...p, status: nextStatus } : p
    ));
    const nextKab = { ...kab, periods: nextPeriods };
    setKab(nextKab);
    persistState(briefing, nextKab);
    notify?.(`Período marcado como ${nextStatus}.`);
  };

  const handleNewPeriod = () => {
    const latest = kab.periods[0];
    const start = latest ? addDays(latest.end_date, 1) : toISO(new Date());
    const end = addDays(start, 13);
    const payday = nextFridayAfter(end);
    const id = `${start}_${end}`;
    const created = {
      id,
      start_date: start,
      end_date: end,
      period_label: `${toUSDate(start)}/${toUSDate(end)}`,
      payday,
      status: 'activo',
      shifts: [],
    };
    const nextKab = { ...kab, periods: [created, ...kab.periods] };
    setKab(nextKab);
    setSelectedPeriodId(id);
    persistState(briefing, nextKab);
    notify?.(`Nuevo período creado: ${created.period_label}.`);
  };

  const handlePeriodLabel = (val) => {
    if (!selectedPeriod) return;
    const nextPeriods = kab.periods.map((p) => (
      p.id === selectedPeriod.id ? { ...p, period_label: val } : p
    ));
    const nextKab = { ...kab, periods: nextPeriods };
    setKab(nextKab);
    persistState(briefing, nextKab);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(kab, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kab_timesheets.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify?.('Respaldo kab_timesheets.json descargado.');
  };

  const handlePrepareEmail = () => {
    if (!selectedPeriod) return;
    const label = selectedPeriod.period_label || `${toUSDate(selectedPeriod.start_date)}/${toUSDate(selectedPeriod.end_date)}`;
    const subject = `Worker Timesheet - ${kab.worker_name || 'Tomas Riveros'} - Period ${label}`;
    const body = [
      'Hi KAB Organization Team,',
      '',
      `Please find attached my completed Worker Timesheet for the period ${label}.`,
      `Total Hours Reported: ${fmtHrs(selectedHours)}`,
      '',
      'Best regards,',
      kab.worker_name || 'Tomas Riveros',
    ].join('\n');
    try {
      navigator.clipboard?.writeText(body);
    } catch {
      // ignore
    }
    window.location.href = `mailto:${encodeURIComponent(kab.recipient_email || 'kaborganization1@gmail.com')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    notify?.('Correo a KAB preparado y copiado.');
  };

  const parsedRate = parseFloat(rate || '0');
  const estimateText = !parsedRate
    ? 'Config. tarifa'
    : rateMasked
      ? '••••'
      : `$${(selectedHours * parsedRate).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const docRows = Math.max(sortedShifts.length, 14);

  return (
    <section className="inbriefing-view" aria-label="inBriefing y Turnos KAB">
      <div className="inb-inner">
        <header className="inb-card inb-header inb-no-print">
          <div className="inb-brand">
            <BrandLogo variant="mark" height={26} />
            <div>
              <div className="inb-brand-title">inBriefing</div>
              <div className="inb-brand-sub">
                <span className="inb-pill inb-pill-sage">{syncLabel}</span>
                <span>L–V 6:00 AM · S–D 8:00 AM</span>
              </div>
            </div>
          </div>

          <div className="inb-tabs" role="tablist" aria-label="Secciones de inBriefing">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'briefing'}
              className={`inb-tab ${subTab === 'briefing' ? 'is-active' : ''}`}
              onClick={() => setSubTab('briefing')}
            >
              ☀️ Briefing Diario
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'kab'}
              className={`inb-tab ${subTab === 'kab' ? 'is-active' : ''}`}
              onClick={() => setSubTab('kab')}
            >
              🕒 Turnos KAB
            </button>
          </div>

          <div className="inb-actions">
            <a className="inb-btn inb-btn-sm" href={DRIVE_HUB_URL} target="_blank" rel="noopener noreferrer">
              ☁️ Drive Hub ↗
            </a>
            <button type="button" className="inb-btn inb-btn-sm" onClick={onClose}>
              Volver al Lienzo
            </button>
          </div>
        </header>

        {subTab === 'briefing' ? (
          <div className="inb-bento inb-no-print">
            <section className="inb-card inb-span-8">
              <div className="inb-hero-top">
                <div>
                  <div className="inb-eyebrow">{briefing.date} · Modo CEO &amp; Builder</div>
                  <h2>{briefing.greeting || 'Buenos días, Tomás'}</h2>
                  <p>{briefing.summary_line}</p>
                </div>
                <div className="inb-ring-box">
                  <svg className="inb-ring-svg" viewBox="0 0 52 52" aria-hidden="true">
                    <circle cx="26" cy="26" r="22" fill="none" stroke="rgba(138,177,146,0.22)" strokeWidth="5" />
                    <circle
                      cx="26"
                      cy="26"
                      r="22"
                      fill="none"
                      stroke="var(--inb-sage)"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRC.toFixed(2)}
                      strokeDashoffset={ringOffset.toFixed(2)}
                    />
                  </svg>
                  <div>
                    <div className="inb-muted">Top 3 hoy</div>
                    <div className="inb-ring-num">{doneCount}/{top3.length || 3}</div>
                  </div>
                </div>
              </div>

              <div className="inb-top3">
                {top3.map((item) => {
                  const isDone = Boolean(checks[item.id]);
                  const pCls = item.pillar === 'ingresos' ? 'inb-pill-sand' : item.pillar === 'producto' ? 'inb-pill-sage' : 'inb-pill-coral';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`inb-top-card ${isDone ? 'is-done' : ''}`}
                      onClick={() => toggleTopItem(item.id)}
                    >
                      <div className="inb-top-head">
                        <span className={`inb-pill ${pCls}`}>{item.badge}</span>
                        <span className="inb-check">✓</span>
                      </div>
                      <div className="inb-top-title">{item.title}</div>
                      <div className="inb-top-detail">{item.detail}</div>
                    </button>
                  );
                })}
              </div>
            </section>

            <aside className="inb-card inb-kab-mini inb-span-4">
              <div className="inb-panel-head" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <img className="inb-kab-logo" src={kabLogoUrl} alt="KAB Organization" />
                  <div>
                    <strong style={{ fontSize: 13.5 }}>KAB Organization</strong>
                    <div className="inb-muted">{activePeriod?.period_label || '—'}</div>
                  </div>
                </div>
                <span className="inb-pill inb-pill-sand">{activePeriod?.status === 'enviado' ? 'Enviado' : 'Activo'}</span>
              </div>

              <div>
                <div className="inb-big-num">{activeHours} hrs</div>
                <div className="inb-muted">{activePeriod?.shifts?.length || 0} turnos en período actual</div>
              </div>

              <div>
                <div className="inb-track">
                  <div className="inb-fill" style={{ width: `${Math.round((elapsedDays / 14) * 100)}%` }} />
                </div>
                <div className="inb-muted" style={{ marginTop: 6 }}>
                  {daysLeft > 0 ? `Faltan ${daysLeft} días para el cierre` : daysLeft === 0 ? '¡Hoy cierra el período!' : 'Período vencido — recuerda enviarlo'}
                </div>
              </div>

              <div className="inb-mini-stats">
                <div className="inb-stat"><small>Cierre</small><strong>{activePeriod?.end_date || '—'}</strong></div>
                <div className="inb-stat"><small>Pago viernes</small><strong>{activePeriod?.payday || '—'}</strong></div>
              </div>

              <button type="button" className="inb-btn inb-btn-sage" style={{ width: '100%' }} onClick={() => setSubTab('kab')}>
                🕒 Anotar turno de hoy
              </button>
            </aside>

            <section className="inb-card inb-span-7">
              <div className="inb-panel-head">
                <h3>🚨 Urgente hoy (Gmail)</h3>
                <a className="inb-btn inb-btn-sm" href="https://mail.google.com/mail/u/0/#inbox" target="_blank" rel="noopener noreferrer">Gmail ↗</a>
              </div>
              <div className="inb-list">
                {(briefing.gmail_urgent || []).map((m, idx) => (
                  <div key={`${m.subject}-${idx}`} className={`inb-row ${m.urgent ? 'is-urgent' : ''}`}>
                    <div className="inb-row-top">
                      <span className={`inb-pill ${m.urgent ? 'inb-pill-coral' : 'inb-pill-sage'}`}>{m.category}</span>
                      <span className="inb-muted">{m.sender}</span>
                    </div>
                    <strong>{m.subject}</strong>
                    <p>{m.summary}</p>
                    {m.action ? <span className="inb-muted">→ {m.action}</span> : null}
                  </div>
                ))}
              </div>
            </section>

            <section className="inb-card inb-span-5">
              <div className="inb-panel-head">
                <h3>📅 Agenda &amp; Deep Work</h3>
                <a className="inb-btn inb-btn-sm" href="https://calendar.google.com/" target="_blank" rel="noopener noreferrer">Calendar ↗</a>
              </div>
              <div className="inb-list">
                {(briefing.calendar?.events || []).map((ev, idx) => (
                  <div key={`${ev.title}-${idx}`} className="inb-row">
                    <span className="inb-pill inb-pill-sage" style={{ alignSelf: 'flex-start' }}>{ev.time}</span>
                    <strong>{ev.title}</strong>
                    {ev.note ? <p>{ev.note}</p> : null}
                  </div>
                ))}
              </div>
              <div className="inb-dw-grid">
                {(briefing.calendar?.deep_work_blocks || []).map((b) => (
                  <div key={b.range} className="inb-dw">
                    <strong>🧠 {b.range}</strong>
                    <span>{b.suggestion}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="inb-card inb-span-6">
              <div className="inb-panel-head">
                <h3>🎯 Pipeline White Dog &amp; Proyectos</h3>
                <a className="inb-btn inb-btn-sm" href="https://docs.google.com/spreadsheets/d/1UbZeuLq_LTBf0H_HbGfQQ42Ip65zjl2pT-bNeYxotH8/edit" target="_blank" rel="noopener noreferrer">Progreso IA ↗</a>
              </div>
              <div className="inb-list">
                {(briefing.pipeline?.leads_followup || []).map((l) => (
                  <div key={l.name} className="inb-row">
                    <div className="inb-row-top">
                      <strong>{l.name}</strong>
                      <span className="inb-pill inb-pill-sand">{l.status}</span>
                    </div>
                    <p>{l.next_step}</p>
                  </div>
                ))}
                {(briefing.pipeline?.projects || []).map((p) => (
                  <div key={p.name} className="inb-row">
                    <div className="inb-row-top">
                      <strong>{p.name}</strong>
                      <span className="inb-pill inb-pill-sage">{p.status}</span>
                    </div>
                    <p>{p.next_step}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="inb-card inb-span-6">
              <div className="inb-panel-head">
                <h3>🗣️ Micro-Inglés Diario</h3>
                <span className="inb-pill inb-pill-sage">EnglishFlow</span>
              </div>
              <strong style={{ fontSize: 13.5 }}>Trampa común: {briefing.english_micro?.trap_es}</strong>
              <div className="inb-en-cmp">
                <div className="inb-en-box inb-en-wrong">
                  <div className="inb-muted">❌ Evita</div>
                  <strong>{briefing.english_micro?.wrong_en}</strong>
                </div>
                <div className="inb-en-box inb-en-right">
                  <div className="inb-muted">✅ Mejor di</div>
                  <strong>{briefing.english_micro?.right_en}</strong>
                </div>
              </div>
              <p className="inb-muted" style={{ margin: '0 0 12px' }}>{briefing.english_micro?.why}</p>
              <div className="inb-en-phrase">
                <div style={{ flex: '1 1 200px' }}>
                  <div className="inb-muted">Frase profesional</div>
                  <strong style={{ display: 'block', fontSize: 14, marginTop: 2 }}>{briefing.english_micro?.phrase_en}</strong>
                  <span className="inb-muted">{briefing.english_micro?.phrase_es}</span>
                </div>
                <button type="button" className="inb-btn inb-btn-sage inb-btn-sm" onClick={() => speakPhrase(briefing.english_micro?.phrase_en)}>
                  🔊 Escuchar
                </button>
              </div>
            </section>

            <div className={`inb-span-12 inb-health ${briefing.tech_health?.all_green === false ? 'is-alert' : ''}`}>
              <strong>{briefing.tech_health?.all_green === false ? '⚠️ Revisión técnica requerida' : '✅ '}{briefing.tech_health?.headline}</strong>
              <span className="inb-muted">Railway · kefai-app + GitHub · ixnds</span>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="inb-card inb-no-print">
              <div className="inb-panel-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <img className="inb-kab-logo" src={kabLogoUrl} alt="KAB Organization" />
                  <div>
                    <h3 style={{ fontSize: 18 }}>KAB Organization — Turnos &amp; Timesheets</h3>
                    <div className="inb-muted">Envío cada período a <strong>kaborganization1@gmail.com</strong> · Pago el viernes siguiente</div>
                  </div>
                </div>
                <div className="inb-actions">
                  <select className="inb-select" style={{ width: 'auto', minWidth: 210 }} value={selectedPeriod?.id || ''} onChange={(e) => setSelectedPeriodId(e.target.value)} aria-label="Período KAB">
                    {kab.periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.period_label} · {periodTotal(p)}h ({p.status})
                      </option>
                    ))}
                  </select>
                  <button type="button" className="inb-btn inb-btn-sand inb-btn-sm" onClick={handleToggleStatus}>
                    {selectedPeriod?.status === 'enviado' ? 'Reabrir' : 'Marcar Enviado'}
                  </button>
                  <button type="button" className="inb-btn inb-btn-sage inb-btn-sm" onClick={handleNewPeriod}>
                    + Nuevo período
                  </button>
                </div>
              </div>

              <div className="inb-kpis">
                <div className="inb-kpi"><small>Total Horas</small><strong style={{ color: 'var(--inb-sand)' }}>{selectedHours} hrs</strong></div>
                <div className="inb-kpi"><small>Turnos</small><strong>{sortedShifts.length}</strong></div>
                <div className="inb-kpi"><small>Pago Viernes</small><strong style={{ fontSize: 16 }}>{selectedPeriod?.payday || '—'}</strong></div>
                <div className="inb-kpi">
                  <small style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    Estimado CAD
                    <button
                      type="button"
                      className="inb-btn inb-btn-sm"
                      style={{ minHeight: 20, padding: '0 6px', fontSize: 10 }}
                      onClick={() => {
                        const next = !rateMasked;
                        setRateMasked(next);
                        window.localStorage.setItem(RATE_MASK_KEY, next ? '1' : '0');
                      }}
                    >
                      {rateMasked ? 'Ver' : 'Ocultar'}
                    </button>
                  </small>
                  <strong style={{ fontSize: 16, color: 'var(--inb-sage)' }}>{estimateText}</strong>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end', marginBottom: 14 }}>
                <div className="inb-field" style={{ flex: '1 1 200px' }}>
                  <label htmlFor="kab-period-label">Etiqueta oficial del período (PDF)</label>
                  <input id="kab-period-label" value={selectedPeriod?.period_label || ''} onChange={(e) => handlePeriodLabel(e.target.value)} />
                </div>
                <div className="inb-field" style={{ width: 140 }}>
                  <label htmlFor="kab-rate-input">Tarifa/hr (local)</label>
                  <input
                    id="kab-rate-input"
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="Opcional"
                    value={rate}
                    onChange={(e) => {
                      setRate(e.target.value);
                      window.localStorage.setItem(RATE_KEY, e.target.value);
                    }}
                  />
                </div>
              </div>

              <div className="inb-actions">
                <button type="button" className="inb-btn inb-btn-sage" onClick={() => window.print()}>🖨️ Exportar PDF oficial KAB</button>
                <button type="button" className="inb-btn inb-btn-sand" onClick={handlePrepareEmail}>✉️ Preparar correo a KAB</button>
                <button type="button" className="inb-btn" onClick={handleExportJson}>💾 Exportar JSON</button>
                <a className="inb-btn" href={KAB_DRIVE_URL} target="_blank" rel="noopener noreferrer">☁️ Carpeta KAB en Drive ↗</a>
              </div>
            </section>

            <section className="inb-card inb-no-print">
              <div className="inb-panel-head">
                <h3>➕ Registrar turno</h3>
                <span className="inb-pill inb-pill-sage">{previewHours} hrs netas</span>
              </div>
              <form onSubmit={handleAddShift}>
                <div className="inb-form-grid">
                  <div className="inb-field">
                    <label htmlFor="inb-sh-date">Fecha</label>
                    <input id="inb-sh-date" type="date" value={shiftDate} onChange={(e) => setShiftDate(e.target.value)} />
                  </div>
                  <div className="inb-field" style={{ gridColumn: 'span 2' }}>
                    <label htmlFor="inb-sh-project">Proyecto / Sitio</label>
                    <input id="inb-sh-project" type="text" value={shiftProject} onChange={(e) => setShiftProject(e.target.value)} placeholder="Southgate HBC" />
                  </div>
                  <div className="inb-field">
                    <label htmlFor="inb-sh-in">Entrada</label>
                    <input id="inb-sh-in" type="time" value={shiftIn} onChange={(e) => setShiftIn(e.target.value)} />
                  </div>
                  <div className="inb-field">
                    <label htmlFor="inb-sh-out">Salida</label>
                    <input id="inb-sh-out" type="time" value={shiftOut} onChange={(e) => setShiftOut(e.target.value)} />
                  </div>
                  <div className="inb-field">
                    <label htmlFor="inb-sh-brk">Colación (min)</label>
                    <input id="inb-sh-brk" type="number" min="0" step="15" value={shiftBreak} onChange={(e) => setShiftBreak(e.target.value)} />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
                  <div className="inb-chips">
                    {(kab.recent_projects || ['Southgate HBC', 'Sherwood Park']).map((name) => (
                      <button key={name} type="button" className="inb-chip" onClick={() => setShiftProject(name)}>{name}</button>
                    ))}
                  </div>
                  <div className="inb-actions">
                    <input className="inb-select" style={{ width: 155 }} value={shiftSig} onChange={(e) => setShiftSig(e.target.value)} aria-label="Firma" />
                    <button type="submit" className="inb-btn inb-btn-sage">+ Agregar turno</button>
                  </div>
                </div>
              </form>
            </section>

            <section className="inb-card inb-no-print">
              <div className="inb-panel-head">
                <h3>📋 Turnos del período</h3>
                <span className="inb-pill inb-pill-sand">{sortedShifts.length} filas</span>
              </div>
              <div className="inb-table-wrap">
                <table className="inb-table">
                  <thead>
                    <tr>
                      <th>Date</th><th>Project</th><th>Signature</th><th>In</th><th>Out</th><th>Break</th><th>Total</th><th style={{ textAlign: 'right' }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!sortedShifts.length ? (
                      <tr><td colSpan={8} className="inb-muted" style={{ textAlign: 'center', padding: 18 }}>Sin turnos anotados aún en este período.</td></tr>
                    ) : sortedShifts.map((s) => (
                      <tr key={s.id}>
                        <td>{toUSDate(s.date)}</td>
                        <td>{s.project}</td>
                        <td>{s.signature || kab.worker_name}</td>
                        <td>{to12h(s.in)}</td>
                        <td>{to12h(s.out)}</td>
                        <td>{s.break_min ?? 30}m</td>
                        <td>{fmtHrs(s.hours)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <button type="button" className="inb-btn inb-btn-coral inb-btn-sm" onClick={() => handleDeleteShift(s.id)}>Eliminar</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="inb-card">
              <div className="inb-panel-head inb-no-print">
                <h3>📄 Vista previa oficial KAB (Letter)</h3>
                <span className="inb-pill inb-pill-sage">Lista para exportar PDF</span>
              </div>
              <article className="kab-doc">
                <img className="kab-doc-wm" src={kabLogoUrl} alt="" aria-hidden="true" />
                <div className="kab-doc-inner">
                  <div className="kab-doc-head">
                    <h2>KAB ORGANIZATION</h2>
                    <h3>Worker Timesheet</h3>
                    <img className="kab-doc-logo" src={kabLogoUrl} alt="KAB Organization" />
                  </div>
                  <div className="kab-doc-meta">
                    <div><strong>Worker Name:</strong> <span className="kab-doc-line">{kab.worker_name || 'Tomas Riveros'}</span></div>
                    <div><strong>Period:</strong> <span className="kab-doc-line">{selectedPeriod?.period_label || '—'}</span></div>
                  </div>
                  <div className="inb-table-wrap">
                    <table className="kab-doc-table">
                      <thead>
                        <tr>
                          <th style={{ width: '16%' }}>Date</th>
                          <th style={{ width: '24%' }}>Project Name</th>
                          <th style={{ width: '20%' }}>Signature</th>
                          <th style={{ width: '13%' }}>In</th>
                          <th style={{ width: '13%' }}>Out</th>
                          <th style={{ width: '14%' }}>Total Hours</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Array.from({ length: docRows }).map((_, idx) => {
                          const sh = sortedShifts[idx];
                          return (
                            <tr key={sh ? sh.id : `empty-${idx}`}>
                              <td>{sh ? toUSDate(sh.date) : '\u00A0'}</td>
                              <td>{sh ? sh.project : ''}</td>
                              <td>{sh ? (sh.signature || kab.worker_name) : ''}</td>
                              <td>{sh ? to12h(sh.in) : ''}</td>
                              <td>{sh ? to12h(sh.out) : ''}</td>
                              <td style={{ textAlign: 'right' }}>{sh ? fmtHrs(sh.hours) : ''}</td>
                            </tr>
                          );
                        })}
                        <tr className="total">
                          <td colSpan={5} style={{ textAlign: 'center' }}>Total Hours Reported</td>
                          <td style={{ textAlign: 'right' }}>{fmtHrs(selectedHours)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="kab-doc-note">
                    <p><strong>Nota:</strong> Es responsabilidad del trabajador completar correctamente la TimeSheet correspondiente a cada período laboral y enviarla al mánager o al correo electrónico <strong>kaborganization1@gmail.com</strong>. Si la TimeSheet no se recibe a tiempo, el pago se acumulará para el siguiente período.</p>
                    <p><strong>Note:</strong> It is the employee&apos;s responsibility to accurately complete the timesheet for each work period and send it to the manager or to the email <strong>kaborganization1@gmail.com</strong>. Timesheets not received on time will have their payment carried over to the next period.</p>
                  </div>
                </div>
              </article>
            </section>
          </div>
        )}
      </div>
    </section>
  );
}
