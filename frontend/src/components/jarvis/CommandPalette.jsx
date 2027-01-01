import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import BrandLogo from '../BrandLogo';
import { Button, IconButton } from '../ui';
import ConnectorsHub from './ConnectorsHub';
import DynamicWidgetCard from './DynamicWidgetCard';
import {
  createDynamicSection,
  deleteDynamicSection,
  getConnectorsStatus,
  getInBriefing,
  getSystemHealth,
  getWorkspaceDocument,
  listAssistantLogs,
  listAutomations,
  listDynamicSections,
  runAutomation,
  runSystemAudit,
  saveInBriefing,
  sendAssistantCommand,
  upsertDynamicWidget,
} from '../../lib/api';
import {
  ensureBriefingShape,
  isOwnerAccount,
  loadInBriefingLocal,
  saveInBriefingLocal,
} from '../../lib/inbriefingData';

const QUICK_COMMANDS = [
  { label: 'Estado del sistema', input: 'estado del proyecto', allowLocal: true },
  { label: 'Agenda hoy', input: 'revisa mi agenda de hoy' },
  { label: 'Resumen Gmail', input: 'resume mis correos en gmail' },
  { label: 'Crear sección Finanzas', input: 'crea sección Finanzas' },
];

const WIDGET_TYPES = [
  { value: 'checklist', label: 'Checklist' },
  { value: 'kpi', label: 'KPI / Métrica' },
  { value: 'notes', label: 'Notas' },
  { value: 'status', label: 'Estado' },
  { value: 'quick_actions', label: 'Acciones' },
];

function summarizeAutomationSteps(flowName, steps = []) {
  const parts = [];
  for (const step of steps) {
    const res = step?.result || {};
    if (step?.tool === 'get_project_status' && res.workspace) {
      parts.push(
        `Tareas: ${res.workspace.tasks_pending} pendientes / ${res.workspace.tasks_done} completadas · ${res.dynamic_sections_count ?? 0} módulo(s)`,
      );
    } else if (step?.tool === 'read_calendar_today' && res.summary) {
      parts.push(`Agenda: ${res.summary}`);
    } else if (step?.tool === 'summarize_inbox' && res.summary) {
      parts.push(`Gmail: ${res.summary}`);
    } else if (step?.tool === 'create_section' && res.section?.title) {
      parts.push(`Sección «${res.section.title}» lista`);
    }
  }
  if (parts.length) return `«${flowName}»: ${parts.join(' · ')}`;
  return `Automatización «${flowName}» completada (${steps.length} paso/s).`;
}

/**
 * KEISON — Centro de Control, Radar Antigravity y Sincronización del Lienzo.
 * Montado via Portal en document.body (cero impacto en el layout principal).
 * Sin tareas de voz: enfocado en triage, cuadros automáticos separados y proyectos.
 */
function CommandPalette({
  open,
  initialTab = 'command',
  onClose,
  account,
  doc,
  onSyncKeison,
  onArrangeCanvas,
  onWorkspaceRefreshed,
  notify,
}) {
  const [activeTab, setActiveTab] = useState(initialTab); // 'command' | 'projects' | 'modules' | 'connectors'
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [sections, setSections] = useState([]);
  const [automations, setAutomations] = useState([]);
  const [recentLogs, setRecentLogs] = useState([]);
  const [connectors, setConnectors] = useState(null);
  const [health, setHealth] = useState(null);
  const [newSectionName, setNewSectionName] = useState('');
  const [addingWidgetFor, setAddingWidgetFor] = useState(null);
  const [widgetDraft, setWidgetDraft] = useState({ type: 'checklist', title: '', content: '' });
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState(null);

  const owner = isOwnerAccount(account);

  // Estado compartido de Brief / Horas / Proyectos aislado por usuario
  const [briefingState, setBriefingState] = useState(() => ensureBriefingShape(loadInBriefingLocal(account), account));
  const [showAddProject, setShowAddProject] = useState(false);
  const [projectDraft, setProjectDraft] = useState({
    name: '',
    status: 'ACTIVO',
    lastStep: '',
    nextStep: '',
    repo: '',
  });

  const inputRef = useRef(null);

  const loadPanelData = useCallback(async () => {
    try {
      const h = await getSystemHealth();
      setHealth(h);
    } catch {
      // Non-fatal
    }
    const localInb = ensureBriefingShape(loadInBriefingLocal(account), account);
    setBriefingState(localInb);

    if (!account) return;
    try {
      const [secList, autoList, connData, logsList, inbRes] = await Promise.all([
        listDynamicSections(),
        listAutomations(),
        getConnectorsStatus().catch(() => null),
        listAssistantLogs().catch(() => []),
        getInBriefing().catch(() => null),
      ]);
      setSections(secList);
      setAutomations(autoList);
      if (connData) setConnectors(connData);
      setRecentLogs(Array.isArray(logsList) ? logsList.slice(0, 5) : []);
      if (inbRes) {
        const shaped = ensureBriefingShape(inbRes, account);
        setBriefingState(shaped);
        saveInBriefingLocal(shaped.briefing, shaped.kab, account);
      }
    } catch {
      // Keep last known state when offline
    }
  }, [account]);

  useEffect(() => {
    if (open && initialTab) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (open) {
      loadPanelData();
      if (activeTab === 'command') window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, activeTab, loadPanelData]);

  const refreshWorkspaceIfNeeded = useCallback(
    async (workspaceUpdated) => {
      if (!workspaceUpdated || !account || !onWorkspaceRefreshed) return;
      try {
        const latest = await getWorkspaceDocument();
        if (latest?.document) onWorkspaceRefreshed(latest);
      } catch {
        // Auto-sync catches up
      }
    },
    [account, onWorkspaceRefreshed],
  );

  // Estadísticas rápidas de triage sobre cuadros manuales (100% local, instantáneo)
  const triageStats = useMemo(() => {
    const manualIds = new Set((doc?.sections || []).filter((s) => s.origin !== 'keison').map((s) => s.id));
    const today = new Date().toISOString().slice(0, 10);
    let overdue = 0;
    let urgent = 0;
    let high = 0;
    let pending = 0;
    for (const t of doc?.tasks || []) {
      if (!manualIds.has(t.sectionId) || t.parentId || t.status === 'done') continue;
      pending += 1;
      if (t.due && t.due < today) overdue += 1;
      if (t.urgent) urgent += 1;
      if (t.priority === 'high') high += 1;
    }
    return { overdue, urgent, high, pending };
  }, [doc]);

  const antigravityProjects = briefingState.briefing?.antigravity_projects || [];

  const handleSyncAllToCanvas = useCallback(() => {
    if (!onSyncKeison) return;
    onSyncKeison({
      briefing: briefingState.briefing,
      kab: briefingState.kab,
      mode: 'all',
    });
    setStatus({
      tone: 'success',
      text: 'Cuadros automáticos de KEISON sincronizados al carril derecho (sin mezclar con tus cuadros).',
    });
    onClose?.();
  }, [briefingState, onClose, onSyncKeison]);

  const handleSyncProjectToCanvas = useCallback((project) => {
    if (!onSyncKeison) return;
    onSyncKeison({
      briefing: briefingState.briefing,
      kab: briefingState.kab,
      mode: 'single-project',
      project,
    });
    setStatus({
      tone: 'success',
      text: `Proyecto «${project.name}» enviado al carril derecho de KEISON.`,
    });
    onClose?.();
  }, [briefingState, onClose, onSyncKeison]);

  const handleRunTriage = useCallback(() => {
    if (!onSyncKeison) return;
    onSyncKeison({ mode: 'triage' });
    setStatus({
      tone: 'success',
      text: `Triage listo: ${triageStats.overdue} vencida(s), ${triageStats.urgent} urgente(s), ${triageStats.high} prioridad alta (${triageStats.pending} pendientes en tus cuadros).`,
    });
    onClose?.();
  }, [onClose, onSyncKeison, triageStats]);

  const handleArrangeSeparated = useCallback(() => {
    onArrangeCanvas?.('columns');
    setStatus({ tone: 'success', text: 'Lienzo ordenado separando tus cuadros (izquierda) de KEISON (derecha).' });
    onClose?.();
  }, [onArrangeCanvas, onClose]);

  const handleAddProject = async (event) => {
    event.preventDefault();
    const name = projectDraft.name.trim();
    if (!name) return;
    const today = new Date().toISOString().slice(0, 10);
    const created = {
      id: `prj-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}-${Date.now().toString(36).slice(-3)}`,
      name,
      status: projectDraft.status.trim() || 'ACTIVO',
      updatedAt: today,
      lastStep: projectDraft.lastStep.trim() || 'Registrado desde KEISON.',
      nextStep: projectDraft.nextStep.trim() || 'Definir siguiente hito.',
      repo: projectDraft.repo.trim() || 'Antigravity',
    };
    const nextBriefing = {
      ...briefingState.briefing,
      antigravity_projects: [created, ...antigravityProjects],
    };
    const nextState = { briefing: nextBriefing, kab: briefingState.kab };
    setBriefingState(nextState);
    saveInBriefingLocal(nextBriefing, briefingState.kab, account);
    setProjectDraft({ name: '', status: 'ACTIVO', lastStep: '', nextStep: '', repo: '' });
    setShowAddProject(false);
    setStatus({ tone: 'success', text: `Proyecto «${name}» agregado a tu radar.` });
    notify?.(`Proyecto «${name}» agregado a KEISON.`);
    if (account) {
      try {
        await saveInBriefing(nextState);
      } catch {
        // local copy preserved
      }
    }
  };

  const executeCommand = useCallback(
    async (rawCommand, { confirm = false } = {}) => {
      const text = (rawCommand ?? input).trim();
      if (!text) return;

      if (!account) {
        if (/estado|status|salud|health/i.test(text)) {
          setBusy(true);
          try {
            const h = await getSystemHealth();
            setHealth(h);
            setStatus({
              tone: h.status === 'ok' ? 'success' : 'warning',
              text: `KEFAI ${h.version} operativo (${h.database?.engine || 'db'}). Gemini: ${h.gemini?.configured ? h.gemini.model : 'fallback local'}. Inicia sesión para guardar comandos y módulos.`,
            });
          } catch (err) {
            setStatus({ tone: 'error', text: err.message || 'No se pudo consultar el estado.' });
          } finally {
            setBusy(false);
          }
          return;
        }
        if (/sincroniza|cuadro|triage|proyecto/i.test(text) && onSyncKeison) {
          handleSyncAllToCanvas();
          return;
        }
        setStatus({
          tone: 'warning',
          text: 'Inicia sesión con tu cuenta de KEFAI para ejecutar comandos IA y guardar módulos en la nube. (Sincronizar cuadros, Triage y Proyectos funcionan también en modo local.)',
        });
        return;
      }

      setBusy(true);
      setStatus({ tone: 'info', text: 'Procesando orden en KEISON…' });
      try {
        const res = await sendAssistantCommand({
          input: text,
          confirm,
          context: { surface: 'keison-command-center' },
        });
        if (res.confirmationRequired) {
          setStatus({
            tone: 'warning',
            text: res.reply || 'Acción destructiva: confirma para ejecutar.',
            pendingConfirmInput: text,
            latencyMs: res.latencyMs,
            engine: res.engine,
          });
        } else {
          const replyText = res.reply || 'Comando ejecutado.';
          setStatus({
            tone: 'success',
            text: replyText,
            latencyMs: res.latencyMs,
            engine: res.engine,
          });
          setInput('');
          await Promise.all([loadPanelData(), refreshWorkspaceIfNeeded(res.workspaceUpdated)]);
          notify?.(replyText);
        }
      } catch (error) {
        setStatus({
          tone: 'error',
          text: error.message || 'No se pudo ejecutar el comando. Puedes reintentar.',
        });
      } finally {
        setBusy(false);
      }
    },
    [account, handleSyncAllToCanvas, input, loadPanelData, notify, onSyncKeison, refreshWorkspaceIfNeeded],
  );

  const triggerOneTapFlow = async (flow) => {
    if (!account) {
      setStatus({ tone: 'warning', text: 'Conecta tu cuenta para ejecutar automatizaciones.' });
      return;
    }
    setBusy(true);
    setStatus({ tone: 'info', text: `Ejecutando «${flow.name}»…` });
    try {
      const res = await runAutomation(flow.slug);
      const summary = summarizeAutomationSteps(flow.name, res.steps);
      setStatus({ tone: 'success', text: summary });
      await Promise.all([loadPanelData(), refreshWorkspaceIfNeeded(res.workspace_updated)]);
      notify?.(`Rutina «${flow.name}» completada.`);
    } catch (error) {
      setStatus({ tone: 'error', text: error.message || 'Error al ejecutar la automatización.' });
    } finally {
      setBusy(false);
    }
  };

  const triggerAudit = async () => {
    if (!account) {
      setStatus({ tone: 'warning', text: 'Conecta tu cuenta para ejecutar la auditoría del sistema.' });
      return;
    }
    setBusy(true);
    setStatus({ tone: 'info', text: 'Auditando base de datos, esquemas y salud de KEFAI…' });
    try {
      const audit = await runSystemAudit();
      const findingsSummary =
        audit.findings?.length
          ? ` — ${audit.findings.map((f) => f.message).join(' | ')}`
          : ' · Sin hallazgos críticos.';
      setStatus({
        tone: audit.score >= 85 ? 'success' : 'warning',
        text: `Salud ${audit.score}/100 · DB: ${audit.database?.engine} · Secciones: ${audit.metrics?.dynamic_sections ?? 0}${findingsSummary}`,
      });
    } catch (error) {
      setStatus({ tone: 'error', text: error.message || 'No se pudo completar la auditoría.' });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickCreateModule = async (event) => {
    event.preventDefault();
    const title = newSectionName.trim();
    if (!title || !account) return;
    setBusy(true);
    try {
      const secRes = await createDynamicSection({
        title,
        icon: 'sparkles',
        layout_json: { columns: 2, color: '#e63950' },
        sync_to_canvas: true,
      });
      const slug = secRes?.section?.slug;
      if (slug) {
        await upsertDynamicWidget(slug, {
          type: 'checklist',
          title: `Checklist · ${title}`,
          config_json: { items: ['Definir meta semanal', 'Revisar avances con KEISON'], completed: [] },
          refresh_policy: 'on_open',
        });
      }
      setNewSectionName('');
      await Promise.all([loadPanelData(), refreshWorkspaceIfNeeded(secRes?.workspace_updated)]);
      setStatus({ tone: 'success', text: `Módulo «${title}» creado con checklist persistente.` });
      notify?.(`Módulo «${title}» creado.`);
    } catch (error) {
      setStatus({ tone: 'error', text: error.message || 'No se pudo crear el módulo.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePersistChecklist = async (sectionSlug, widget, completedList) => {
    const nextConfig = { ...(widget.config_json || {}), completed: completedList };
    await upsertDynamicWidget(sectionSlug, {
      widget_id: widget.id,
      type: widget.type,
      title: widget.title,
      config_json: nextConfig,
      data_source_config: widget.data_source_config || {},
      refresh_policy: widget.refresh_policy || 'on_open',
      sort_order: widget.sort_order ?? 0,
    });
    setSections((prev) =>
      prev.map((sec) =>
        sec.slug !== sectionSlug
          ? sec
          : {
              ...sec,
              widgets: (sec.widgets || []).map((w) => (w.id === widget.id ? { ...w, config_json: nextConfig } : w)),
            },
      ),
    );
  };

  const handleAddWidget = async (event, sectionSlug) => {
    event.preventDefault();
    const title = widgetDraft.title.trim();
    if (!title || !account) return;
    let configJson = {};
    const raw = widgetDraft.content.trim();
    if (widgetDraft.type === 'checklist') {
      const items = raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : ['Primera acción', 'Segunda acción'];
      configJson = { items, completed: [] };
    } else if (widgetDraft.type === 'kpi') {
      configJson = { value: raw || '0', subtitle: 'Métrica personalizada' };
    } else if (widgetDraft.type === 'notes') {
      configJson = { text: raw || 'Notas del módulo.' };
    } else if (widgetDraft.type === 'quick_actions') {
      configJson = { actions: [{ label: raw || 'Estado del sistema', command: raw || 'estado del proyecto' }] };
    } else if (widgetDraft.type === 'status') {
      configJson = { showGemini: true, showDb: true };
    }

    setBusy(true);
    try {
      await upsertDynamicWidget(sectionSlug, {
        type: widgetDraft.type,
        title,
        config_json: configJson,
        refresh_policy: 'on_open',
      });
      setAddingWidgetFor(null);
      setWidgetDraft({ type: 'checklist', title: '', content: '' });
      await loadPanelData();
      setStatus({ tone: 'success', text: `Widget «${title}» añadido al módulo.` });
    } catch (error) {
      setStatus({ tone: 'error', text: error.message || 'No se pudo añadir el widget.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteModule = async (sec) => {
    if (!account) return;
    setBusy(true);
    try {
      await deleteDynamicSection(sec.slug, { confirm: true });
      setConfirmDeleteSlug(null);
      await loadPanelData();
      setStatus({ tone: 'success', text: `Módulo «${sec.title}» eliminado.` });
      notify?.(`Módulo «${sec.title}» eliminado.`);
    } catch (error) {
      setStatus({ tone: 'error', text: error.message || 'No se pudo eliminar el módulo.' });
    } finally {
      setBusy(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="kefai-cmd-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="kefai-cmd-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="kefai-cmd-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="kefai-cmd-header">
          <div className="kefai-cmd-title-group">
            <BrandLogo variant="mark" height={20} />
            <h2 id="kefai-cmd-title">KEISON</h2>
            <span className="kefai-cmd-badge">
              {health?.gemini?.configured ? `Gemini · ${health.gemini.model}` : 'KEISON OS v3.0'}
            </span>
          </div>
          <IconButton icon="close" label="Cerrar KEISON" onClick={onClose} />
        </header>

        {!account ? (
          <div className="kefai-cmd-local-banner" role="note">
            <span>
              Modo local activo: Sincronizar cuadros, Triage y Proyectos funcionan ya mismo en este dispositivo. Inicia sesión para sincronizar módulos y correos en la nube.
            </span>
          </div>
        ) : null}

        <nav className="kefai-cmd-tabs" role="tablist" aria-label="Vistas de KEISON">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'command'}
            className={`kefai-cmd-tab ${activeTab === 'command' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('command')}
          >
            Centro
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'projects'}
            className={`kefai-cmd-tab ${activeTab === 'projects' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('projects')}
          >
            Proyectos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'modules'}
            className={`kefai-cmd-tab ${activeTab === 'modules' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('modules')}
          >
            Módulos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'connectors'}
            className={`kefai-cmd-tab ${activeTab === 'connectors' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('connectors')}
          >
            Conectores
          </button>
        </nav>

        {activeTab === 'command' ? (
          <>
            <form
              className="kefai-cmd-form"
              onSubmit={(event) => {
                event.preventDefault();
                executeCommand(input);
              }}
            >
              <input
                ref={inputRef}
                type="text"
                className="kefai-cmd-input"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Ordena a KEISON: agenda hoy, correos, crea sección, añade tarea…"
                disabled={busy}
              />
              <Button type="submit" variant="primary" loading={busy} disabled={!input.trim()}>
                Enviar
              </Button>
            </form>

            <div>
              <p className="kefai-cmd-subhead">Acciones inteligentes de lienzo</p>
              <div className="keison-studio-grid">
                <button
                  type="button"
                  className="keison-studio-btn is-primary"
                  disabled={busy || !onSyncKeison}
                  onClick={handleSyncAllToCanvas}
                >
                  <strong>✨ Sincronizar cuadros KEISON</strong>
                  <span>
                    {owner
                      ? 'Crea tus 3 cuadros automáticos (Hoy, Proyectos, KAB & Leads) en el carril derecho.'
                      : 'Sincroniza tus prioridades de Hoy y tus Proyectos en el carril derecho.'}
                  </span>
                </button>
                <button
                  type="button"
                  className="keison-studio-btn"
                  disabled={busy || !onSyncKeison}
                  onClick={handleRunTriage}
                >
                  <strong>⚡ Triage inteligente hoy</strong>
                  <span>
                    {triageStats.overdue} venc. · {triageStats.urgent} urg. · {triageStats.high} alta ({triageStats.pending} pend.)
                  </span>
                </button>
                <button
                  type="button"
                  className="keison-studio-btn"
                  disabled={busy || !onArrangeCanvas}
                  onClick={handleArrangeSeparated}
                >
                  <strong>🧹 Separar y ordenar lienzo</strong>
                  <span>Tus cuadros a la izquierda; la zona automática de KEISON a la derecha.</span>
                </button>
              </div>
            </div>

            <div>
              <p className="kefai-cmd-subhead">Acciones de un toque</p>
              <div className="kefai-cmd-quick-grid">
                {automations.map((flow) => (
                  <button
                    key={flow.id}
                    type="button"
                    className="kefai-cmd-chip"
                    disabled={busy}
                    onClick={() => triggerOneTapFlow(flow)}
                  >
                    ⚡ {flow.name}
                  </button>
                ))}
                {QUICK_COMMANDS.map((cmd) => (
                  <button
                    key={cmd.label}
                    type="button"
                    className="kefai-cmd-chip"
                    disabled={busy || (!account && !cmd.allowLocal)}
                    onClick={() => executeCommand(cmd.input)}
                  >
                    {cmd.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="kefai-cmd-chip"
                  disabled={busy || !account}
                  onClick={triggerAudit}
                >
                  🛡️ Auditar sistema
                </button>
              </div>
            </div>

            {recentLogs.length > 0 ? (
              <div className="kefai-cmd-history">
                <p className="kefai-cmd-subhead">Comandos recientes</p>
                <div className="kefai-cmd-history-list">
                  {recentLogs.map((log) => (
                    <button
                      key={log.id}
                      type="button"
                      className="kefai-cmd-history-item"
                      disabled={busy}
                      onClick={() => executeCommand(log.rawInput)}
                      title="Volver a ejecutar este comando"
                    >
                      <span>{log.rawInput}</span>
                      <small>{log.latencyMs} ms</small>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {activeTab === 'projects' ? (
          <div className="kefai-modules-panel">
            <div className="keison-projects-toolbar">
              <div>
                <p className="kefai-cmd-subhead" style={{ margin: 0 }}>
                  {owner ? 'Radar Antigravity' : 'Mis Proyectos'} ({antigravityProjects.length})
                </p>
                <small className="keison-projects-hint">Último paso completado y siguiente acción en cada proyecto.</small>
              </div>
              <div className="kefai-module-header-actions">
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowAddProject((v) => !v)}>
                  {showAddProject ? 'Cancelar' : '+ Proyecto'}
                </Button>
                <Button type="button" variant="primary" size="sm" disabled={!onSyncKeison} onClick={handleSyncAllToCanvas}>
                  ✨ Todos al lienzo
                </Button>
              </div>
            </div>

            {showAddProject ? (
              <form className="kefai-conn-form" onSubmit={handleAddProject}>
                <div className="kefai-conn-form-grid">
                  <label>
                    <span>Proyecto</span>
                    <input
                      type="text"
                      required
                      value={projectDraft.name}
                      onChange={(e) => setProjectDraft((d) => ({ ...d, name: e.target.value }))}
                      placeholder="Ej. DepFlow"
                    />
                  </label>
                  <label>
                    <span>Estado</span>
                    <input
                      type="text"
                      value={projectDraft.status}
                      onChange={(e) => setProjectDraft((d) => ({ ...d, status: e.target.value }))}
                      placeholder="ACTIVO / LIVE / READY"
                    />
                  </label>
                  <label className="kefai-conn-full">
                    <span>Último paso completado</span>
                    <input
                      type="text"
                      required
                      value={projectDraft.lastStep}
                      onChange={(e) => setProjectDraft((d) => ({ ...d, lastStep: e.target.value }))}
                      placeholder="Qué quedó listo en la última sesión…"
                    />
                  </label>
                  <label className="kefai-conn-full">
                    <span>Siguiente paso inmediato</span>
                    <input
                      type="text"
                      required
                      value={projectDraft.nextStep}
                      onChange={(e) => setProjectDraft((d) => ({ ...d, nextStep: e.target.value }))}
                      placeholder="Qué toca hacer ahora…"
                    />
                  </label>
                  <label className="kefai-conn-full">
                    <span>Repositorio o carpeta Drive</span>
                    <input
                      type="text"
                      value={projectDraft.repo}
                      onChange={(e) => setProjectDraft((d) => ({ ...d, repo: e.target.value }))}
                      placeholder="ixnds/proyecto"
                    />
                  </label>
                </div>
                <div className="kefai-conn-form-actions">
                  <Button type="submit" variant="primary" size="sm">Guardar proyecto</Button>
                </div>
              </form>
            ) : null}

            <div className="keison-projects-list">
              {antigravityProjects.map((project) => (
                <article key={project.id} className="keison-project-card">
                  <header className="keison-project-head">
                    <div>
                      <strong>{project.name}</strong>
                      <span className="keison-project-meta">{project.repo || 'Antigravity'} · {project.updatedAt}</span>
                    </div>
                    <span className={`kefai-pill ${/LIVE|READY/i.test(project.status || '') ? 'is-ok' : 'is-neutral'}`}>
                      {project.status}
                    </span>
                  </header>
                  <p className="keison-project-step">
                    <b>Último paso:</b> {project.lastStep}
                  </p>
                  <p className="keison-project-step is-next">
                    <b>Siguiente:</b> {project.nextStep}
                  </p>
                  <div className="keison-project-actions">
                    <button
                      type="button"
                      className="kefai-module-mini-btn"
                      disabled={!onSyncKeison}
                      onClick={() => handleSyncProjectToCanvas(project)}
                    >
                      + Al lienzo (KEISON)
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : null}

        {activeTab === 'modules' ? (
          <div className="kefai-modules-panel">
            <form className="kefai-cmd-form" onSubmit={handleQuickCreateModule}>
              <input
                type="text"
                className="kefai-cmd-input"
                value={newSectionName}
                onChange={(event) => setNewSectionName(event.target.value)}
                placeholder="Nombre del nuevo módulo dinámico (ej. Finanzas, Gimnasio)…"
                disabled={busy || !account}
              />
              <Button type="submit" variant="primary" loading={busy} disabled={!account || !newSectionName.trim()}>
                + Crear módulo
              </Button>
            </form>

            {sections.length === 0 ? (
              <div className="kefai-empty-modules">
                <p>Aún no hay módulos dinámicos creados. Crea uno arriba o usa una acción rápida desde «Centro».</p>
              </div>
            ) : (
              <div className="kefai-modules-list">
                {sections.map((sec) => (
                  <section key={sec.id} className="kefai-module-block">
                    <header className="kefai-module-header">
                      <div>
                        <h3>{sec.title}</h3>
                        <span>/{sec.slug}</span>
                      </div>
                      <div className="kefai-module-header-actions">
                        <span className="kefai-cmd-badge">{sec.widgets?.length ?? 0} widget(s)</span>
                        <button
                          type="button"
                          className="kefai-module-mini-btn"
                          disabled={busy || !account}
                          onClick={() => setAddingWidgetFor(addingWidgetFor === sec.slug ? null : sec.slug)}
                        >
                          {addingWidgetFor === sec.slug ? 'Cancelar' : '+ Widget'}
                        </button>
                        {confirmDeleteSlug === sec.slug ? (
                          <>
                            <button
                              type="button"
                              className="kefai-module-mini-btn is-danger"
                              disabled={busy}
                              onClick={() => handleDeleteModule(sec)}
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              className="kefai-module-mini-btn"
                              disabled={busy}
                              onClick={() => setConfirmDeleteSlug(null)}
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="kefai-module-mini-btn is-danger"
                            disabled={busy || !account}
                            onClick={() => setConfirmDeleteSlug(sec.slug)}
                          >
                            Eliminar
                          </button>
                        )}
                      </div>
                    </header>

                    {addingWidgetFor === sec.slug ? (
                      <form className="kefai-widget-add-form" onSubmit={(e) => handleAddWidget(e, sec.slug)}>
                        <select
                          aria-label="Tipo de widget"
                          value={widgetDraft.type}
                          onChange={(e) => setWidgetDraft((d) => ({ ...d, type: e.target.value }))}
                        >
                          {WIDGET_TYPES.map((t) => (
                            <option key={t.value} value={t.value}>{t.label}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={widgetDraft.title}
                          onChange={(e) => setWidgetDraft((d) => ({ ...d, title: e.target.value }))}
                          placeholder="Título del widget…"
                          required
                        />
                        <Button type="submit" variant="primary" size="sm" loading={busy} disabled={!widgetDraft.title.trim()}>
                          Guardar
                        </Button>
                        <input
                          type="text"
                          style={{ gridColumn: '1 / -1' }}
                          value={widgetDraft.content}
                          onChange={(e) => setWidgetDraft((d) => ({ ...d, content: e.target.value }))}
                          placeholder={
                            widgetDraft.type === 'checklist'
                              ? 'Ítems separados por coma (ej. Pagar luz, Revisar banco)'
                              : widgetDraft.type === 'kpi'
                                ? 'Valor inicial (ej. $450.000 o 85%)'
                                : 'Contenido o comando inicial (opcional)'
                          }
                        />
                      </form>
                    ) : null}

                    {sec.widgets?.length ? (
                      <div className="kefai-widgets-grid">
                        {sec.widgets.map((widget) => (
                          <DynamicWidgetCard
                            key={widget.id}
                            widget={widget}
                            health={health}
                            onToggleChecklist={(w, completed) => handlePersistChecklist(sec.slug, w, completed)}
                            onRunCommand={(cmd) => {
                              setActiveTab('command');
                              executeCommand(cmd);
                            }}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="kefai-module-empty-widgets">
                        Sin widgets todavía — pulsa «+ Widget» arriba o pídele a KEISON agregar un KPI o checklist.
                      </p>
                    )}
                  </section>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {activeTab === 'connectors' ? (
          <ConnectorsHub
            account={account}
            connectors={connectors}
            onRefresh={loadPanelData}
            onStatus={setStatus}
            notify={notify}
          />
        ) : null}

        {status ? (
          <div className={`kefai-cmd-status is-${status.tone}`} role="status" aria-live="polite">
            <div>{status.text}</div>
            {status.latencyMs !== undefined ? (
              <div className="kefai-cmd-status-meta">
                Motor: {status.engine || 'keison'} · {status.latencyMs} ms
              </div>
            ) : null}
            {status.pendingConfirmInput ? (
              <div className="kefai-cmd-confirm-bar">
                <Button
                  variant="danger"
                  size="sm"
                  loading={busy}
                  onClick={() => executeCommand(status.pendingConfirmInput, { confirm: true })}
                >
                  Confirmar eliminación
                </Button>
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => setStatus(null)}>
                  Cancelar
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>,
    document.body,
  );
}

export default CommandPalette;
