import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import BrandLogo from '../BrandLogo';
import { Button, IconButton } from '../ui';
import DynamicWidgetCard from './DynamicWidgetCard';
import {
  createDynamicSection,
  createVoiceSession,
  deleteDynamicSection,
  getConnectorsStatus,
  getSystemHealth,
  getWorkspaceDocument,
  listAssistantLogs,
  listAutomations,
  listDynamicSections,
  runAutomation,
  runSystemAudit,
  sendAssistantCommand,
  upsertDynamicWidget,
} from '../../lib/api';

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
 * KEFAI Command (One-Button Jarvis OS Center)
 * Mounted via Portal in document.body when opened from TopBar, compact toolbar, or Ctrl+J / Cmd+J.
 * Zero layout impact on .workspace-app (eliminates bottom floating strip & inspector overlap).
 */
function CommandPalette({ open, onClose, account, onWorkspaceRefreshed, notify }) {
  const [activeTab, setActiveTab] = useState('command'); // 'command' | 'modules' | 'connectors'
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceInfo, setVoiceInfo] = useState(null);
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

  const inputRef = useRef(null);
  const recognitionRef = useRef(null);
  const voiceModeRef = useRef(false);
  voiceModeRef.current = voiceMode;

  const stopVoice = useCallback(() => {
    setVoiceMode(false);
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
    setSpeaking(false);
  }, []);

  const loadPanelData = useCallback(async () => {
    try {
      const h = await getSystemHealth();
      setHealth(h);
    } catch {
      // Non-fatal
    }
    if (!account) return;
    try {
      const [secList, autoList, connData, logsList] = await Promise.all([
        listDynamicSections(),
        listAutomations(),
        getConnectorsStatus().catch(() => null),
        listAssistantLogs().catch(() => []),
      ]);
      setSections(secList);
      setAutomations(autoList);
      if (connData) setConnectors(connData);
      setRecentLogs(Array.isArray(logsList) ? logsList.slice(0, 5) : []);
    } catch {
      // Keep last known state when offline
    }
  }, [account]);

  useEffect(() => {
    if (open) {
      loadPanelData();
      if (activeTab === 'command') window.setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      stopVoice();
    }
  }, [open, activeTab, loadPanelData, stopVoice]);

  useEffect(() => () => stopVoice(), [stopVoice]);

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

  const speakReply = useCallback((text, onDone) => {
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onDone?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-CL';
    utterance.rate = 1.04;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => {
      setSpeaking(false);
      onDone?.();
    };
    utterance.onerror = () => {
      setSpeaking(false);
      onDone?.();
    };
    window.speechSynthesis.speak(utterance);
  }, []);

  const startListeningOnce = useCallback((onTranscript) => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatus({ tone: 'warning', text: 'Tu navegador no soporta dictado por voz; escribe tu comando.' });
      setVoiceMode(false);
      return;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    const recognition = new SpeechRec();
    recognition.lang = 'es-CL';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setStatus({ tone: 'warning', text: 'No se pudo capturar audio. Revisa permiso de micrófono.' });
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) onTranscript(transcript);
    };
    recognitionRef.current = recognition;
    recognition.start();
  }, []);

  const executeCommand = useCallback(
    async (rawCommand, { confirm = false, speakResponse = false } = {}) => {
      const text = (rawCommand ?? input).trim();
      if (!text) return;

      // Public health check works even in local-only mode!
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
        setStatus({
          tone: 'warning',
          text: 'Inicia sesión con tu cuenta de KEFAI para ejecutar comandos y guardar cambios en la nube.',
        });
        return;
      }

      setBusy(true);
      setStatus({ tone: 'info', text: 'Procesando orden en KEFAI Jarvis…' });
      try {
        const res = await sendAssistantCommand({
          input: text,
          confirm,
          context: { surface: speakResponse ? 'bidirectional-voice' : 'pwa-command-palette' },
        });
        if (res.confirmationRequired) {
          const msg = res.reply || 'Acción destructiva: confirma para ejecutar.';
          setStatus({
            tone: 'warning',
            text: msg,
            pendingConfirmInput: text,
            latencyMs: res.latencyMs,
            engine: res.engine,
          });
          if (speakResponse) speakReply(msg);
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
          if (speakResponse) {
            speakReply(replyText, () => {
              if (voiceModeRef.current) {
                startListeningOnce((nextTranscript) => {
                  setInput(nextTranscript);
                  executeCommand(nextTranscript, { speakResponse: true });
                });
              }
            });
          }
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
    [account, input, loadPanelData, notify, refreshWorkspaceIfNeeded, speakReply, startListeningOnce],
  );

  const toggleBidirectionalVoice = async () => {
    if (voiceMode || listening || speaking) {
      stopVoice();
      return;
    }

    setVoiceMode(true);
    setActiveTab('command');
    if (account) {
      try {
        const desc = await createVoiceSession();
        setVoiceInfo(desc);
        setStatus({ tone: 'info', text: desc.message || 'Voz bidireccional activa. Habla ahora…' });
      } catch {
        setStatus({ tone: 'info', text: 'Modo voz bidireccional del navegador activo. Habla ahora…' });
      }
    }
    startListeningOnce((transcript) => {
      setInput(transcript);
      executeCommand(transcript, { speakResponse: true });
    });
  };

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
        layout_json: { columns: 2, color: '#f5865f' },
        sync_to_canvas: true,
      });
      const slug = secRes?.section?.slug;
      if (slug) {
        await upsertDynamicWidget(slug, {
          type: 'checklist',
          title: `Checklist · ${title}`,
          config_json: { items: ['Definir meta semanal', 'Revisar avances con Jarvis'], completed: [] },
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
            <h2 id="kefai-cmd-title">KEFAI Jarvis</h2>
            <span className="kefai-cmd-badge">
              {health?.gemini?.configured ? `Gemini · ${health.gemini.model}` : 'Jarvis OS v2.4'}
            </span>
          </div>
          <IconButton icon="close" label="Cerrar KEFAI Command" onClick={onClose} />
        </header>

        {!account ? (
          <div className="kefai-cmd-local-banner" role="note">
            <span>
              Estás en modo local. Inicia sesión con tu cuenta KEFAI para ejecutar automatizaciones, crear módulos y guardar comandos en la nube.
            </span>
          </div>
        ) : null}

        <nav className="kefai-cmd-tabs" role="tablist" aria-label="Vistas de KEFAI Jarvis">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'command'}
            className={`kefai-cmd-tab ${activeTab === 'command' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('command')}
          >
            Comandos &amp; Voz
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'modules'}
            className={`kefai-cmd-tab ${activeTab === 'modules' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('modules')}
          >
            Módulos ({sections.length})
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
                placeholder="Ordena a Jarvis: agenda hoy, correos, crea sección, añade tarea en Whitedog…"
                disabled={busy}
              />
              <button
                type="button"
                className={`kefai-cmd-voice ${voiceMode || listening || speaking ? 'is-listening' : ''}`}
                onClick={toggleBidirectionalVoice}
                disabled={busy && !voiceMode}
                aria-label="Modo voz bidireccional"
                title="Hablar y escuchar respuesta en vivo"
              >
                {listening || speaking ? (
                  <span className="kefai-voice-wave" aria-hidden="true">
                    <i /><i /><i />
                  </span>
                ) : null}
                <span>{speaking ? 'Hablando…' : listening ? 'Escuchando…' : voiceMode ? 'Detener' : 'Voz Live'}</span>
              </button>
              <Button type="submit" variant="primary" loading={busy} disabled={!input.trim()}>
                Enviar
              </Button>
            </form>

            {voiceInfo ? (
              <p className="kefai-voice-meta">
                Sesión de voz: <strong>{voiceInfo.model}</strong> ({voiceInfo.mode})
              </p>
            ) : null}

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
                <p>Aún no hay módulos dinámicos creados. Crea uno arriba o ejecuta «Asegurar sección Centro Jarvis».</p>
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
                        Sin widgets todavía — pulsa «+ Widget» arriba o pídele a Jarvis agregar un KPI o checklist.
                      </p>
                    )}
                  </section>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {activeTab === 'connectors' ? (
          <div className="kefai-connectors-grid">
            <div className="kefai-connector-card">
              <div className="kefai-connector-head">
                <strong>Google Calendar</strong>
                <span className={`kefai-pill ${connectors?.google_calendar?.configured ? 'is-ok' : 'is-neutral'}`}>
                  {connectors?.google_calendar?.configured ? 'Conectado' : 'Pendiente env'}
                </span>
              </div>
              <p>Lee tu agenda diaria y reuniones desde la rutina de un toque o comandos de voz.</p>
              <button
                type="button"
                className="kefai-cmd-chip"
                disabled={busy || !account}
                onClick={() => {
                  setActiveTab('command');
                  executeCommand('revisa mi agenda de hoy');
                }}
              >
                Probar agenda hoy
              </button>
            </div>

            <div className="kefai-connector-card">
              <div className="kefai-connector-head">
                <strong>Gmail Inbox</strong>
                <span className={`kefai-pill ${connectors?.gmail?.configured ? 'is-ok' : 'is-neutral'}`}>
                  {connectors?.gmail?.configured ? connectors.gmail.mode : 'Pendiente env'}
                </span>
              </div>
              <p>Resume correos no leídos y detecta facturas, reuniones o asuntos urgentes (solo lectura).</p>
              <button
                type="button"
                className="kefai-cmd-chip"
                disabled={busy || !account}
                onClick={() => {
                  setActiveTab('command');
                  executeCommand('resume mis correos en gmail');
                }}
              >
                Resumir correos
              </button>
            </div>

            <div className="kefai-connector-card">
              <div className="kefai-connector-head">
                <strong>Gemini 4 Live Voice</strong>
                <span className={`kefai-pill ${connectors?.gemini_live_voice?.configured ? 'is-ok' : 'is-neutral'}`}>
                  {connectors?.gemini_live_voice?.configured ? 'Live + Duplex' : 'Browser Duplex'}
                </span>
              </div>
              <p>Conversación manos libres: escucha tu orden, ejecuta herramientas Jarvis y responde con voz.</p>
              <button type="button" className="kefai-cmd-chip" onClick={toggleBidirectionalVoice}>
                Iniciar Voz Live
              </button>
            </div>
          </div>
        ) : null}

        {status ? (
          <div className={`kefai-cmd-status is-${status.tone}`} role="status" aria-live="polite">
            <div>{status.text}</div>
            {status.latencyMs !== undefined ? (
              <div className="kefai-cmd-status-meta">
                Motor: {status.engine || 'jarvis'} · {status.latencyMs} ms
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
