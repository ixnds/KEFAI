import { useCallback, useEffect, useRef, useState } from 'react';

import BrandLogo from '../BrandLogo';
import { Button, IconButton } from '../ui';
import DynamicWidgetCard from './DynamicWidgetCard';
import {
  createDynamicSection,
  createVoiceSession,
  getConnectorsStatus,
  getSystemHealth,
  getWorkspaceDocument,
  listAutomations,
  listDynamicSections,
  runAutomation,
  runSystemAudit,
  sendAssistantCommand,
  upsertDynamicWidget,
} from '../../lib/api';

const QUICK_COMMANDS = [
  { label: 'Estado del sistema', input: 'estado del proyecto' },
  { label: 'Agenda hoy', input: 'revisa mi agenda de hoy' },
  { label: 'Resumen Gmail', input: 'resume mis correos en gmail' },
  { label: 'Crear sección Finanzas', input: 'crea sección Finanzas' },
];

/**
 * KEFAI Command (One-Button Jarvis OS Center)
 * Accessible from any view via floating button or Ctrl+J / Cmd+J.
 * Features:
 * - Natural language commands + Bidirectional hands-free Voice mode (STT + TTS + Gemini 4 Live session)
 * - Live DynamicSections & DynamicWidgets schema renderer
 * - Google Calendar, Gmail & Gemini Live connectors panel
 */
function CommandPalette({ account, onWorkspaceRefreshed, notify }) {
  const [open, setOpen] = useState(false);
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
  const [connectors, setConnectors] = useState(null);
  const [health, setHealth] = useState(null);
  const [newSectionName, setNewSectionName] = useState('');

  const inputRef = useRef(null);
  const recognitionRef = useRef(null);
  const voiceModeRef = useRef(false);
  voiceModeRef.current = voiceMode;

  const loadPanelData = useCallback(async () => {
    try {
      const h = await getSystemHealth();
      setHealth(h);
    } catch {
      // Non-fatal
    }
    if (!account) return;
    try {
      const [secList, autoList, connData] = await Promise.all([
        listDynamicSections(),
        listAutomations(),
        getConnectorsStatus().catch(() => null),
      ]);
      setSections(secList);
      setAutomations(autoList);
      if (connData) setConnectors(connData);
    } catch {
      // Keep last known state when offline
    }
  }, [account]);

  useEffect(() => {
    if (open) {
      loadPanelData();
      if (activeTab === 'command') window.setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      window.speechSynthesis?.cancel();
      recognitionRef.current?.stop();
      setListening(false);
      setSpeaking(false);
      setVoiceMode(false);
    }
  }, [open, activeTab, loadPanelData]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setOpen((prev) => !prev);
      } else if (event.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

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
      if (!account) {
        setStatus({
          tone: 'warning',
          text: 'Inicia sesión con tu cuenta de KEFAI para ejecutar comandos persistidos en la nube.',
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
      setVoiceMode(false);
      window.speechSynthesis?.cancel();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      setSpeaking(false);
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
      setStatus({
        tone: 'success',
        text: `Automatización «${flow.name}» completada (${res.steps?.length ?? 0} paso/s).`,
      });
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
      setStatus({
        tone: audit.score >= 85 ? 'success' : 'warning',
        text: `Salud ${audit.score}/100 · DB: ${audit.database?.engine} · Secciones: ${audit.metrics?.dynamic_sections ?? 0} · Hallazgos: ${audit.findings?.length ?? 0}.`,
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
          config_json: { items: ['Definir meta semanal', 'Revisar avances con Jarvis'] },
          refresh_policy: 'on_open',
        });
      }
      setNewSectionName('');
      await Promise.all([loadPanelData(), refreshWorkspaceIfNeeded(secRes?.workspace_updated)]);
      notify?.(`Módulo «${title}» creado con widget en vivo.`);
    } catch (error) {
      setStatus({ tone: 'error', text: error.message || 'No se pudo crear el módulo.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={`kefai-command-fab ${voiceMode ? 'is-voice-active' : ''}`}
        onClick={() => setOpen(true)}
        aria-label="Abrir KEFAI Command"
        title="KEFAI Command (Ctrl+J)"
      >
        <BrandLogo variant="mark" height={16} />
        <span>KEFAI Command</span>
        <span className="kefai-command-fab-kbd">⌘J</span>
      </button>

      {open ? (
        <div className="kefai-cmd-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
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
                  {health?.gemini?.configured ? `Gemini · ${health.gemini.model}` : 'Jarvis OS v2'}
                </span>
              </div>
              <IconButton icon="close" label="Cerrar KEFAI Command" onClick={() => setOpen(false)} />
            </header>

            <nav className="kefai-cmd-tabs" role="tablist" aria-label="Vistas de KEFAI Jarvis">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'command'}
                className={`kefai-cmd-tab ${activeTab === 'command' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('command')}
              >
                Comandos & Voz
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
                    placeholder="Ordena a Jarvis: agenda hoy, correos, crea sección, tarea…"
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
                  <Button type="submit" variant="primary" loading={busy}>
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
                        disabled={busy}
                        onClick={() => executeCommand(cmd.input)}
                      >
                        {cmd.label}
                      </button>
                    ))}
                    <button type="button" className="kefai-cmd-chip" disabled={busy} onClick={triggerAudit}>
                      🛡️ Auditar sistema
                    </button>
                  </div>
                </div>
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
                          <span className="kefai-cmd-badge">{sec.widgets?.length ?? 0} widget(s)</span>
                        </header>
                        {sec.widgets?.length ? (
                          <div className="kefai-widgets-grid">
                            {sec.widgets.map((widget) => (
                              <DynamicWidgetCard
                                key={widget.id}
                                widget={widget}
                                health={health}
                                onRunCommand={(cmd) => {
                                  setActiveTab('command');
                                  executeCommand(cmd);
                                }}
                              />
                            ))}
                          </div>
                        ) : (
                          <p className="kefai-module-empty-widgets">Sin widgets todavía — pídele a Jarvis agregar un KPI o checklist.</p>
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
        </div>
      ) : null}
    </>
  );
}

export default CommandPalette;
