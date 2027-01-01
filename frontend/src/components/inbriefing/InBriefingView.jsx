/**
 * Brief Diario & Registro de Horas (con modo KAB Organization exclusivo para el propietario).
 * Lazy-loaded via React.lazy so entry bundle stays lean.
 * Persists to PostgreSQL via GET/PUT /api/inbriefing when signed in,
 * or cleanly offline in scoped localStorage when using local mode.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import BrandLogo from '../BrandLogo';
import { getConnectorsStatus, getInBriefing, saveInBriefing } from '../../lib/api';
import {
  ensureBriefingShape,
  getUserDisplayName,
  isOwnerAccount,
  loadInBriefingLocal,
  saveInBriefingLocal,
} from '../../lib/inbriefingData';
import '../../styles/inbriefing.css';

const DRIVE_HUB_URL = 'https://drive.google.com/drive/folders/1bMoEpnhbuHoFr996dENd3Vlg02KqgOO7';
const KAB_DRIVE_URL = 'https://drive.google.com/drive/folders/1phOHoKP29sN9dSjvQSsAnEKis_gEPPiK';
const RING_CIRC = 2 * Math.PI * 22;

function rateStorageKey(account, suffix) {
  return account?.id ? `kefai:inbriefing:${suffix}:user:${account.id}` : `kefai:inbriefing:${suffix}:local`;
}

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

export default function InBriefingView({
  account,
  workspaceStats = { sections: 0, pending: 0, done: 0, total: 0, progress: 0 },
  onClose,
  onSyncKeison,
  onOpenConnectors,
  onLoadStarterTemplate,
  notify,
}) {
  const owner = isOwnerAccount(account);
  const displayName = getUserDisplayName(account);
  const initialShaped = useMemo(() => ensureBriefingShape(loadInBriefingLocal(account), account), [account]);

  const [subTab, setSubTab] = useState('briefing');
  const [briefing, setBriefing] = useState(() => initialShaped.briefing);
  const [kab, setKab] = useState(() => initialShaped.kab);
  const [syncLabel, setSyncLabel] = useState(account ? 'Cargando nube…' : 'Modo local');
  const [connStatus, setConnStatus] = useState(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState(() => {
    const periods = initialShaped.kab?.periods || [];
    return (periods.find((p) => p.status === 'activo') || periods[0])?.id || '';
  });

  // Inline editors (Top 3 + personal projects)
  const [editingTop3, setEditingTop3] = useState(false);
  const [top3Draft, setTop3Draft] = useState([]);
  const [addingProject, setAddingProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjNext, setNewProjNext] = useState('');

  // Shift form state
  const [shiftDate, setShiftDate] = useState(() => toISO(new Date()));
  const [shiftProject, setShiftProject] = useState(() => (owner ? 'Southgate HBC' : (initialShaped.kab?.recent_projects?.[0] || '')));
  const [shiftIn, setShiftIn] = useState(owner ? '07:00' : '09:00');
  const [shiftOut, setShiftOut] = useState(owner ? '17:30' : '17:30');
  const [shiftBreak, setShiftBreak] = useState(30);
  const [shiftSig, setShiftSig] = useState(() => initialShaped.kab?.worker_name || (owner ? 'Tomas Riveros' : displayName));
  const [rate, setRate] = useState(() => {
    try {
      return window.localStorage.getItem(rateStorageKey(account, 'rate')) || '';
    } catch {
      return '';
    }
  });
  const [rateMasked, setRateMasked] = useState(() => {
    try {
      return window.localStorage.getItem(rateStorageKey(account, 'rate_masked')) !== '0';
    } catch {
      return true;
    }
  });

  const saveTimerRef = useRef(null);
  const kabLogoUrl = `${import.meta.env.BASE_URL}brand/kab-logo.jpg`;

  // Sync scoped state whenever the signed-in account changes
  useEffect(() => {
    const base = ensureBriefingShape(loadInBriefingLocal(account), account);
    setBriefing(base.briefing);
    setKab(base.kab);
    setSelectedPeriodId((base.kab.periods.find((p) => p.status === 'activo') || base.kab.periods[0])?.id || '');
    setShiftSig(base.kab.worker_name || (owner ? 'Tomas Riveros' : displayName));
    if (!owner) {
      setShiftProject(base.kab.recent_projects?.[0] || '');
    }
    try {
      setRate(window.localStorage.getItem(rateStorageKey(account, 'rate')) || '');
      setRateMasked(window.localStorage.getItem(rateStorageKey(account, 'rate_masked')) !== '0');
    } catch {
      // ignore
    }

    if (!account) {
      setSyncLabel('Modo local');
      setConnStatus(null);
      return undefined;
    }

    let alive = true;
    setSyncLabel('Cargando nube…');
    Promise.all([
      getInBriefing(),
      getConnectorsStatus().catch(() => null),
    ])
      .then(([res, conn]) => {
        if (!alive) return;
        const shaped = ensureBriefingShape(res, account);
        setBriefing(shaped.briefing);
        setKab(shaped.kab);
        const nextPeriodId = (shaped.kab.periods.find((p) => p.status === 'activo') || shaped.kab.periods[0])?.id || '';
        setSelectedPeriodId((prev) => (shaped.kab.periods.some((p) => p.id === prev) ? prev : nextPeriodId));
        if (shaped.kab.worker_name) setShiftSig(shaped.kab.worker_name);
        saveInBriefingLocal(shaped.briefing, shaped.kab, account);
        setConnStatus(conn);
        setSyncLabel('Sincronizado en nube');
      })
      .catch(() => {
        if (alive) setSyncLabel('Copia local (sin conexión)');
      });
    return () => { alive = false; };
  }, [account, displayName, owner]);

  // Persist changes locally always + debounced PUT to PostgreSQL when signed in
  const persistState = (nextBriefing, nextKab) => {
    saveInBriefingLocal(nextBriefing, nextKab, account);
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

  const periodsList = Array.isArray(kab?.periods) ? kab.periods : [];
  const activePeriod = useMemo(
    () => periodsList.find((p) => p.status === 'activo') || periodsList[0] || null,
    [periodsList],
  );
  const selectedPeriod = useMemo(
    () => periodsList.find((p) => p.id === selectedPeriodId) || activePeriod,
    [periodsList, selectedPeriodId, activePeriod],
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

  const startEditingTop3 = () => {
    setTop3Draft(top3.map((item) => ({ ...item })));
    setEditingTop3(true);
  };

  const saveTop3Draft = (event) => {
    event.preventDefault();
    const cleaned = top3Draft.map((item, idx) => ({
      ...item,
      id: item.id || `top-${idx + 1}`,
      badge: (item.badge || `Prioridad #${idx + 1}`).trim(),
      title: (item.title || '').trim() || `Prioridad #${idx + 1}`,
      detail: (item.detail || '').trim(),
    }));
    const next = { ...briefing, date: todayIso, top3: cleaned };
    setBriefing(next);
    setEditingTop3(false);
    persistState(next, kab);
    notify?.('Prioridades de hoy guardadas.');
  };

  const handleAddPersonalProject = (event) => {
    event.preventDefault();
    const name = newProjName.trim();
    if (!name) return;
    const nextStep = newProjNext.trim() || 'Definir siguiente acción.';
    const created = {
      id: `prj-${Date.now().toString(36)}`,
      name,
      status: 'ACTIVO',
      updatedAt: todayIso,
      lastStep: 'Creado en tu Brief diario.',
      nextStep,
      repo: '',
    };
    const nextProjects = [created, ...(briefing.antigravity_projects || [])];
    const nextBriefing = {
      ...briefing,
      antigravity_projects: nextProjects,
      pipeline: {
        ...(briefing.pipeline || { leads_followup: [], projects: [] }),
        projects: [{ name, status: 'ACTIVO', next_step: nextStep }, ...(briefing.pipeline?.projects || [])],
      },
    };
    setBriefing(nextBriefing);
    setNewProjName('');
    setNewProjNext('');
    setAddingProject(false);
    persistState(nextBriefing, kab);
    notify?.(`Proyecto «${name}» agregado.`);
  };

  const handleRemovePersonalProject = (projId) => {
    const target = (briefing.antigravity_projects || []).find((p) => p.id === projId);
    const nextProjects = (briefing.antigravity_projects || []).filter((p) => p.id !== projId);
    const nextPipelineProjects = (briefing.pipeline?.projects || []).filter((p) => p.name !== target?.name);
    const nextBriefing = {
      ...briefing,
      antigravity_projects: nextProjects,
      pipeline: {
        ...(briefing.pipeline || { leads_followup: [], projects: [] }),
        projects: nextPipelineProjects,
      },
    };
    setBriefing(nextBriefing);
    persistState(nextBriefing, kab);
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

  const handleTimesheetMeta = (patch) => {
    const nextKab = { ...kab, ...patch };
    setKab(nextKab);
    if (patch.worker_name !== undefined) setShiftSig(patch.worker_name);
    persistState(briefing, nextKab);
  };

  const handleAddShift = (e) => {
    e.preventDefault();
    if (!selectedPeriod || !shiftDate || !shiftProject.trim() || previewHours <= 0) {
      notify?.('Completa fecha, proyecto/sitio y horas válidas para agregar el turno.');
      return;
    }
    const newShift = {
      id: `sh-${Date.now()}`,
      date: shiftDate,
      project: shiftProject.trim(),
      signature: shiftSig.trim() || kab.worker_name || displayName || '—',
      in: shiftIn,
      out: shiftOut,
      break_min: Number(shiftBreak) || 0,
      hours: previewHours,
    };
    const nextPeriods = periodsList.map((p) => (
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
    const nextPeriods = periodsList.map((p) => (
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
    const nextPeriods = periodsList.map((p) => (
      p.id === selectedPeriod.id ? { ...p, status: nextStatus } : p
    ));
    const nextKab = { ...kab, periods: nextPeriods };
    setKab(nextKab);
    persistState(briefing, nextKab);
    notify?.(`Período marcado como ${nextStatus}.`);
  };

  const handleNewPeriod = () => {
    const latest = periodsList[0];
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
    const nextKab = { ...kab, periods: [created, ...periodsList] };
    setKab(nextKab);
    setSelectedPeriodId(id);
    persistState(briefing, nextKab);
    notify?.(`Nuevo período creado: ${created.period_label}.`);
  };

  const handlePeriodLabel = (val) => {
    if (!selectedPeriod) return;
    const nextPeriods = periodsList.map((p) => (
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
    a.download = owner ? 'kab_timesheets.json' : 'kefai_horas.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify?.(`Respaldo ${a.download} descargado.`);
  };

  const handlePrepareEmail = () => {
    if (!selectedPeriod) return;
    const label = selectedPeriod.period_label || `${toUSDate(selectedPeriod.start_date)}/${toUSDate(selectedPeriod.end_date)}`;
    const workerLabel = kab.worker_name || (owner ? 'Tomas Riveros' : displayName || 'Trabajador');
    const companyLabel = kab.company || (owner ? 'KAB Organization' : 'Equipo');
    const recipient = kab.recipient_email || (owner ? 'kaborganization1@gmail.com' : '');
    const subject = `Timesheet - ${workerLabel} - Period ${label}`;
    const body = [
      `Hola ${companyLabel},`,
      '',
      `Adjunto el registro de horas correspondiente al período ${label}.`,
      `Total de horas reportadas: ${fmtHrs(selectedHours)}`,
      '',
      'Saludos,',
      workerLabel,
    ].join('\n');
    try {
      navigator.clipboard?.writeText(body);
    } catch {
      // ignore
    }
    window.location.href = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    notify?.('Correo preparado y copiado al portapapeles.');
  };

  const parsedRate = parseFloat(rate || '0');
  const estimateText = !parsedRate
    ? 'Config. tarifa'
    : rateMasked
      ? '••••'
      : `$${(selectedHours * parsedRate).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const docRows = Math.max(sortedShifts.length, 14);
  const personalProjects = Array.isArray(briefing.antigravity_projects) ? briefing.antigravity_projects : [];
  const connectedAccounts = Array.isArray(connStatus?.accounts) ? connStatus.accounts : [];
  const companyTitle = kab.company || (owner ? 'KAB ORGANIZATION' : 'REGISTRO DE HORAS');

  return (
    <section className="inbriefing-view" aria-label={owner ? 'inBriefing y Turnos KAB' : 'Brief Diario y Registro de Horas'}>
      <div className="inb-inner">
        <header className="inb-card inb-header inb-no-print">
          <div className="inb-brand">
            <BrandLogo variant="mark" height={26} />
            <div>
              <div className="inb-brand-title">{owner ? 'inBriefing' : 'Mi Brief Diario'}</div>
              <div className="inb-brand-sub">
                <span className="inb-pill inb-pill-sage">{syncLabel}</span>
                <span>{owner ? 'L–V 6:00 AM · S–D 8:00 AM' : `${briefing.date || todayIso} · Espacio privado`}</span>
              </div>
            </div>
          </div>

          <div className="inb-tabs" role="tablist" aria-label="Secciones del Brief">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'briefing'}
              className={`inb-tab ${subTab === 'briefing' ? 'is-active' : ''}`}
              onClick={() => setSubTab('briefing')}
            >
              {owner ? '☀️ Briefing Diario' : '☀️ Mi Día'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'kab'}
              className={`inb-tab ${subTab === 'kab' ? 'is-active' : ''}`}
              onClick={() => setSubTab('kab')}
            >
              {owner ? '🕒 Turnos KAB' : '⏱️ Mis Horas'}
            </button>
          </div>

          <div className="inb-actions">
            {onSyncKeison ? (
              <button
                type="button"
                className="inb-btn inb-btn-sage inb-btn-sm"
                onClick={() => onSyncKeison({ briefing, kab, mode: 'all' })}
              >
                ✨ Sincronizar a KEISON
              </button>
            ) : null}
            {owner ? (
              <a className="inb-btn inb-btn-sm" href={DRIVE_HUB_URL} target="_blank" rel="noopener noreferrer">
                ☁️ Drive Hub ↗
              </a>
            ) : null}
            <button type="button" className="inb-btn inb-btn-sm" onClick={onClose}>
              Ir al Tablero
            </button>
          </div>
        </header>

        {subTab === 'briefing' ? (
          <div className="inb-bento inb-no-print">
            <section className="inb-card inb-span-8">
              <div className="inb-hero-top">
                <div>
                  <div className="inb-eyebrow">
                    {briefing.date || todayIso} · {owner ? 'Modo CEO & Builder' : 'Panel Personal KEFAI'}
                  </div>
                  <h2>{briefing.greeting || (displayName ? `Hola, ${displayName}` : 'Tu Brief Diario')}</h2>
                  <p>{briefing.summary_line}</p>
                </div>
                <div className="inb-hero-right">
                  <div className="inb-ring-box">
                    <svg className="inb-ring-svg" viewBox="0 0 52 52" aria-hidden="true">
                      <circle cx="26" cy="26" r="22" fill="none" stroke="rgba(230,57,80,0.22)" strokeWidth="5" />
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
                  <button
                    type="button"
                    className="inb-btn inb-btn-sm"
                    onClick={() => (editingTop3 ? setEditingTop3(false) : startEditingTop3())}
                  >
                    {editingTop3 ? 'Cancelar' : '✏️ Editar Top 3'}
                  </button>
                </div>
              </div>

              {editingTop3 ? (
                <form className="inb-top3-editor" onSubmit={saveTop3Draft}>
                  {top3Draft.map((item, idx) => (
                    <div key={item.id || idx} className="inb-top3-edit-row">
                      <div className="inb-field">
                        <label htmlFor={`top3-badge-${idx}`}>Etiqueta #{idx + 1}</label>
                        <input
                          id={`top3-badge-${idx}`}
                          value={item.badge || ''}
                          onChange={(e) => setTop3Draft((prev) => prev.map((r, i) => (i === idx ? { ...r, badge: e.target.value } : r)))}
                          placeholder={`Prioridad #${idx + 1}`}
                        />
                      </div>
                      <div className="inb-field">
                        <label htmlFor={`top3-title-${idx}`}>Objetivo principal</label>
                        <input
                          id={`top3-title-${idx}`}
                          required
                          value={item.title || ''}
                          onChange={(e) => setTop3Draft((prev) => prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))}
                          placeholder="¿Qué quieres lograr hoy?"
                        />
                      </div>
                      <div className="inb-field">
                        <label htmlFor={`top3-detail-${idx}`}>Detalle (opcional)</label>
                        <input
                          id={`top3-detail-${idx}`}
                          value={item.detail || ''}
                          onChange={(e) => setTop3Draft((prev) => prev.map((r, i) => (i === idx ? { ...r, detail: e.target.value } : r)))}
                          placeholder="Notas rápidas o siguiente paso"
                        />
                      </div>
                    </div>
                  ))}
                  <div className="inb-actions" style={{ justifyContent: 'flex-end' }}>
                    <button type="button" className="inb-btn inb-btn-sm" onClick={() => setEditingTop3(false)}>Cancelar</button>
                    <button type="submit" className="inb-btn inb-btn-sage inb-btn-sm">Guardar Top 3</button>
                  </div>
                </form>
              ) : (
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
              )}
            </section>

            {owner ? (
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
            ) : (
              <aside className="inb-card inb-kab-mini inb-span-4">
                <div className="inb-panel-head" style={{ marginBottom: 0 }}>
                  <div>
                    <strong style={{ fontSize: 14.5 }}>Tu Espacio Hoy</strong>
                    <div className="inb-muted">{account?.email || account?.username || 'Dispositivo local'}</div>
                  </div>
                  <span className="inb-pill inb-pill-sage">{workspaceStats.progress}%</span>
                </div>

                <div>
                  <div className="inb-big-num">{workspaceStats.pending}</div>
                  <div className="inb-muted">
                    {workspaceStats.sections === 0
                      ? 'Aún no tienes categorías en tu Tablero'
                      : `tarea(s) pendiente(s) en ${workspaceStats.sections} categoría(s)`}
                  </div>
                </div>

                <div className="inb-mini-stats">
                  <div className="inb-stat"><small>Completadas</small><strong>{workspaceStats.done}</strong></div>
                  <div className="inb-stat"><small>Horas período</small><strong>{activeHours} hrs</strong></div>
                </div>

                {workspaceStats.sections === 0 && onLoadStarterTemplate ? (
                  <button
                    type="button"
                    className="inb-btn inb-btn-sage"
                    style={{ width: '100%' }}
                    onClick={onLoadStarterTemplate}
                  >
                    🚀 Crear tablero inicial (1 toque)
                  </button>
                ) : (
                  <button type="button" className="inb-btn inb-btn-sage" style={{ width: '100%' }} onClick={onClose}>
                    📋 Abrir mi Tablero
                  </button>
                )}
                <button type="button" className="inb-btn" style={{ width: '100%' }} onClick={() => setSubTab('kab')}>
                  ⏱️ Registrar horas de trabajo
                </button>
              </aside>
            )}

            <section className="inb-card inb-span-7">
              <div className="inb-panel-head">
                <h3>{owner ? '🚨 Urgente hoy (Gmail)' : '📬 Tu Correo (Conectores)'}</h3>
                {owner ? (
                  <a className="inb-btn inb-btn-sm" href="https://mail.google.com/mail/u/0/#inbox" target="_blank" rel="noopener noreferrer">Gmail ↗</a>
                ) : onOpenConnectors ? (
                  <button type="button" className="inb-btn inb-btn-sage inb-btn-sm" onClick={onOpenConnectors}>
                    🔗 Gestionar conectores
                  </button>
                ) : null}
              </div>
              <div className="inb-list">
                {(briefing.gmail_urgent || []).length ? (
                  (briefing.gmail_urgent || []).map((m, idx) => (
                    <div key={`${m.subject}-${idx}`} className={`inb-row ${m.urgent ? 'is-urgent' : ''}`}>
                      <div className="inb-row-top">
                        <span className={`inb-pill ${m.urgent ? 'inb-pill-coral' : 'inb-pill-sage'}`}>{m.category}</span>
                        <span className="inb-muted">{m.sender}</span>
                      </div>
                      <strong>{m.subject}</strong>
                      <p>{m.summary}</p>
                      {m.action ? <span className="inb-muted">→ {m.action}</span> : null}
                    </div>
                  ))
                ) : connectedAccounts.length ? (
                  <div className="inb-row">
                    <div className="inb-row-top">
                      <span className="inb-pill inb-pill-sage">Conectado</span>
                      <span className="inb-muted">{connectedAccounts[0].account_email}</span>
                    </div>
                    <strong>Tu cuenta de correo está vinculada a KEFAI</strong>
                    <p>Abre KEISON → Conectores para leer tu bandeja, responder correos o crear eventos en tu calendario.</p>
                  </div>
                ) : (
                  <div className="inb-row">
                    <div className="inb-row-top">
                      <span className="inb-pill inb-pill-sand">Privado por usuario</span>
                      <span className="inb-muted">Sin vincular</span>
                    </div>
                    <strong>Conecta tu propio Gmail, Outlook o Google Calendar</strong>
                    <p>Tus correos y eventos son 100% privados en tu cuenta cifrada. Ningún otro usuario puede verlos.</p>
                    {onOpenConnectors ? (
                      <div style={{ marginTop: 6 }}>
                        <button type="button" className="inb-btn inb-btn-sm" onClick={onOpenConnectors}>
                          + Conectar mi correo o Google
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </section>

            <section className="inb-card inb-span-5">
              <div className="inb-panel-head">
                <h3>📅 Agenda &amp; Deep Work</h3>
                <a className="inb-btn inb-btn-sm" href="https://calendar.google.com/" target="_blank" rel="noopener noreferrer">Calendar ↗</a>
              </div>
              {(briefing.calendar?.events || []).length ? (
                <div className="inb-list">
                  {(briefing.calendar?.events || []).map((ev, idx) => (
                    <div key={`${ev.title}-${idx}`} className="inb-row">
                      <span className="inb-pill inb-pill-sage" style={{ alignSelf: 'flex-start' }}>{ev.time}</span>
                      <strong>{ev.title}</strong>
                      {ev.note ? <p>{ev.note}</p> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="inb-row">
                  <strong>Bloques recomendados de enfoque</strong>
                  <p>Usa el temporizador <strong>Enfoque</strong> (Pomodoro) en la barra para proteger tus bloques de trabajo.</p>
                </div>
              )}
              <div className="inb-dw-grid">
                {(briefing.calendar?.deep_work_blocks || []).map((b) => (
                  <div key={b.range} className="inb-dw">
                    <strong>🧠 {b.range}</strong>
                    <span>{b.suggestion}</span>
                  </div>
                ))}
              </div>
            </section>

            {owner ? (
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
            ) : (
              <section className="inb-card inb-span-6">
                <div className="inb-panel-head">
                  <h3>🎯 Mis Proyectos &amp; Metas</h3>
                  <button
                    type="button"
                    className="inb-btn inb-btn-sage inb-btn-sm"
                    onClick={() => setAddingProject((v) => !v)}
                  >
                    {addingProject ? 'Cancelar' : '+ Agregar'}
                  </button>
                </div>
                {addingProject ? (
                  <form className="inb-mini-form" onSubmit={handleAddPersonalProject}>
                    <div className="inb-field">
                      <label htmlFor="inb-new-proj">Nombre del proyecto o meta</label>
                      <input
                        id="inb-new-proj"
                        required
                        value={newProjName}
                        onChange={(e) => setNewProjName(e.target.value)}
                        placeholder="Ej. Mudanza, Gimnasio, Curso de inglés…"
                      />
                    </div>
                    <div className="inb-field">
                      <label htmlFor="inb-new-proj-next">Siguiente paso</label>
                      <input
                        id="inb-new-proj-next"
                        value={newProjNext}
                        onChange={(e) => setNewProjNext(e.target.value)}
                        placeholder="Ej. Definir presupuesto y fechas"
                      />
                    </div>
                    <div className="inb-actions" style={{ justifyContent: 'flex-end' }}>
                      <button type="submit" className="inb-btn inb-btn-sage inb-btn-sm">Guardar proyecto</button>
                    </div>
                  </form>
                ) : null}
                <div className="inb-list">
                  {personalProjects.length ? personalProjects.map((p) => (
                    <div key={p.id || p.name} className="inb-row">
                      <div className="inb-row-top">
                        <strong>{p.name}</strong>
                        <div className="inb-actions" style={{ gap: 6 }}>
                          <span className="inb-pill inb-pill-sage">{p.status || 'ACTIVO'}</span>
                          <button
                            type="button"
                            className="inb-btn inb-btn-coral inb-btn-sm"
                            onClick={() => handleRemovePersonalProject(p.id)}
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                      <p>{p.nextStep || p.next_step}</p>
                    </div>
                  )) : (
                    <div className="inb-row">
                      <strong>Aún no agregas proyectos aquí</strong>
                      <p>Pulsa «+ Agregar» para llevar el seguimiento de tus metas personales, estudios o trabajo.</p>
                    </div>
                  )}
                </div>
              </section>
            )}

            <section className="inb-card inb-span-6">
              <div className="inb-panel-head">
                <h3>🗣️ Micro-Inglés Diario</h3>
                <span className="inb-pill inb-pill-sage">English Tip</span>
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
              <span className="inb-muted">{owner ? 'Railway · kefai-app + GitHub · ixnds' : 'KEFAI · Datos aislados y privados en tu cuenta'}</span>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="inb-card inb-no-print">
              <div className="inb-panel-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {owner ? <img className="inb-kab-logo" src={kabLogoUrl} alt="KAB Organization" /> : null}
                  <div>
                    <h3 style={{ fontSize: 18 }}>
                      {owner ? 'KAB Organization — Turnos & Timesheets' : 'Registro de Horas & Timesheet'}
                    </h3>
                    <div className="inb-muted">
                      {owner ? (
                        <>Envío cada período a <strong>kaborganization1@gmail.com</strong> · Pago el viernes siguiente</>
                      ) : (
                        <>Controla tus turnos, horas trabajadas y exporta tu planilla en PDF cuando la necesites.</>
                      )}
                    </div>
                  </div>
                </div>
                <div className="inb-actions">
                  <select className="inb-select" style={{ width: 'auto', minWidth: 210 }} value={selectedPeriod?.id || ''} onChange={(e) => setSelectedPeriodId(e.target.value)} aria-label="Período de horas">
                    {periodsList.map((p) => (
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
                <div className="inb-kpi"><small>{owner ? 'Pago Viernes' : 'Cierre'}</small><strong style={{ fontSize: 16 }}>{owner ? (selectedPeriod?.payday || '—') : (selectedPeriod?.end_date || '—')}</strong></div>
                <div className="inb-kpi">
                  <small style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    {owner ? 'Estimado CAD' : 'Estimado'}
                    <button
                      type="button"
                      className="inb-btn inb-btn-sm"
                      style={{ minHeight: 20, padding: '0 6px', fontSize: 10 }}
                      onClick={() => {
                        const next = !rateMasked;
                        setRateMasked(next);
                        try {
                          window.localStorage.setItem(rateStorageKey(account, 'rate_masked'), next ? '1' : '0');
                        } catch {
                          // ignore
                        }
                      }}
                    >
                      {rateMasked ? 'Ver' : 'Ocultar'}
                    </button>
                  </small>
                  <strong style={{ fontSize: 16, color: 'var(--inb-sage)' }}>{estimateText}</strong>
                </div>
              </div>

              {!owner ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 12 }}>
                  <div className="inb-field">
                    <label htmlFor="ts-worker-name">Tu nombre (para el PDF)</label>
                    <input
                      id="ts-worker-name"
                      value={kab.worker_name || ''}
                      onChange={(e) => handleTimesheetMeta({ worker_name: e.target.value })}
                      placeholder={displayName || 'Tu nombre'}
                    />
                  </div>
                  <div className="inb-field">
                    <label htmlFor="ts-company">Empresa o cliente (opcional)</label>
                    <input
                      id="ts-company"
                      value={kab.company || ''}
                      onChange={(e) => handleTimesheetMeta({ company: e.target.value })}
                      placeholder="Ej. Mi Trabajo"
                    />
                  </div>
                  <div className="inb-field">
                    <label htmlFor="ts-email">Correo destinatario (opcional)</label>
                    <input
                      id="ts-email"
                      type="email"
                      value={kab.recipient_email || ''}
                      onChange={(e) => handleTimesheetMeta({ recipient_email: e.target.value })}
                      placeholder="rrhh@empresa.com"
                    />
                  </div>
                </div>
              ) : null}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end', marginBottom: 14 }}>
                <div className="inb-field" style={{ flex: '1 1 200px' }}>
                  <label htmlFor="kab-period-label">Etiqueta del período (PDF)</label>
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
                      try {
                        window.localStorage.setItem(rateStorageKey(account, 'rate'), e.target.value);
                      } catch {
                        // ignore
                      }
                    }}
                  />
                </div>
              </div>

              <div className="inb-actions">
                <button type="button" className="inb-btn inb-btn-sage" onClick={() => window.print()}>
                  {owner ? '🖨️ Exportar PDF oficial KAB' : '🖨️ Exportar Timesheet PDF'}
                </button>
                <button type="button" className="inb-btn inb-btn-sand" onClick={handlePrepareEmail}>
                  {owner ? '✉️ Preparar correo a KAB' : '✉️ Preparar correo'}
                </button>
                <button type="button" className="inb-btn" onClick={handleExportJson}>💾 Exportar JSON</button>
                {owner ? (
                  <a className="inb-btn" href={KAB_DRIVE_URL} target="_blank" rel="noopener noreferrer">☁️ Carpeta KAB en Drive ↗</a>
                ) : null}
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
                    <input
                      id="inb-sh-project"
                      type="text"
                      value={shiftProject}
                      onChange={(e) => setShiftProject(e.target.value)}
                      placeholder={owner ? 'Southgate HBC' : 'Ej. Obra Centro / Turno Día'}
                    />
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
                    {(kab.recent_projects || []).map((name) => (
                      <button key={name} type="button" className="inb-chip" onClick={() => setShiftProject(name)}>{name}</button>
                    ))}
                  </div>
                  <div className="inb-actions">
                    <input
                      className="inb-select"
                      style={{ width: 155 }}
                      value={shiftSig}
                      onChange={(e) => setShiftSig(e.target.value)}
                      placeholder="Tu firma"
                      aria-label="Firma"
                    />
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
                      <th>Fecha</th><th>Proyecto</th><th>Firma</th><th>Entrada</th><th>Salida</th><th>Colación</th><th>Total</th><th style={{ textAlign: 'right' }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!sortedShifts.length ? (
                      <tr><td colSpan={8} className="inb-muted" style={{ textAlign: 'center', padding: 18 }}>Sin turnos anotados aún en este período.</td></tr>
                    ) : sortedShifts.map((s) => (
                      <tr key={s.id}>
                        <td>{toUSDate(s.date)}</td>
                        <td>{s.project}</td>
                        <td>{s.signature || kab.worker_name || '—'}</td>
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
                <h3>{owner ? '📄 Vista previa oficial KAB (Letter)' : '📄 Vista previa Timesheet (PDF)'}</h3>
                <span className="inb-pill inb-pill-sage">Lista para exportar PDF</span>
              </div>
              <article className="kab-doc">
                {owner ? <img className="kab-doc-wm" src={kabLogoUrl} alt="" aria-hidden="true" /> : null}
                <div className="kab-doc-inner">
                  <div className="kab-doc-head">
                    <h2>{companyTitle}</h2>
                    <h3>Worker Timesheet</h3>
                    {owner ? <img className="kab-doc-logo" src={kabLogoUrl} alt="KAB Organization" /> : null}
                  </div>
                  <div className="kab-doc-meta">
                    <div><strong>Worker Name:</strong> <span className="kab-doc-line">{kab.worker_name || (owner ? 'Tomas Riveros' : displayName || '—')}</span></div>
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
                              <td>{sh ? (sh.signature || kab.worker_name || '') : ''}</td>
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
                  {owner ? (
                    <div className="kab-doc-note">
                      <p><strong>Nota:</strong> Es responsabilidad del trabajador completar correctamente la TimeSheet correspondiente a cada período laboral y enviarla al mánager o al correo electrónico <strong>kaborganization1@gmail.com</strong>. Si la TimeSheet no se recibe a tiempo, el pago se acumulará para el siguiente período.</p>
                      <p><strong>Note:</strong> It is the employee&apos;s responsibility to accurately complete the timesheet for each work period and send it to the manager or to the email <strong>kaborganization1@gmail.com</strong>. Timesheets not received on time will have their payment carried over to the next period.</p>
                    </div>
                  ) : null}
                </div>
              </article>
            </section>
          </div>
        )}
      </div>
    </section>
  );
}
