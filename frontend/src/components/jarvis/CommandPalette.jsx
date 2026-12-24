import { useCallback, useEffect, useRef, useState } from 'react';

import BrandLogo from '../BrandLogo';
import { Button, IconButton } from '../ui';
import {
  getSystemHealth,
  getWorkspaceDocument,
  listAutomations,
  listDynamicSections,
  runAutomation,
  runSystemAudit,
  sendAssistantCommand,
} from '../../lib/api';

const QUICK_COMMANDS = [
  { label: 'Estado del sistema', input: 'estado del proyecto' },
  { label: 'Crear sección Finanzas', input: 'crea sección Finanzas' },
  { label: 'Guardar foco del día', input: 'recuerda que mi prioridad hoy es avanzar KEFAI OS' },
];

/**
 * KEFAI Command (One-Button Jarvis UX)
 * Accessible from any view via floating button or Ctrl+K / Cmd+K.
 * Supports natural language commands, voice dictation (Web Speech API),
 * one-tap automations, destructive action confirmation, and live dynamic sections.
 */
function CommandPalette({ account, onWorkspaceRefreshed, notify }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState(null); // { tone, text, latencyMs, engine, pendingConfirmInput }
  const [sections, setSections] = useState([]);
  const [automations, setAutomations] = useState([]);
  const [health, setHealth] = useState(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);

  const loadPanelData = useCallback(async () => {
    try {
      const h = await getSystemHealth();
      setHealth(h);
    } catch {
      // Non-fatal: health badge degrades cleanly
    }
    if (!account) return;
    try {
      const [secList, autoList] = await Promise.all([listDynamicSections(), listAutomations()]);
      setSections(secList);
      setAutomations(autoList);
    } catch {
      // Keep previous list if offline
    }
  }, [account]);

  useEffect(() => {
    if (open) {
      loadPanelData();
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open, loadPanelData]);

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
        // Auto-sync will catch up within 12s
      }
    },
    [account, onWorkspaceRefreshed],
  );

  const executeCommand = async (rawCommand, { confirm = false } = {}) => {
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
        context: { surface: 'pwa-command-palette' },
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
        setStatus({
          tone: 'success',
          text: res.reply || 'Comando ejecutado.',
          latencyMs: res.latencyMs,
          engine: res.engine,
        });
        setInput('');
        await Promise.all([loadPanelData(), refreshWorkspaceIfNeeded(res.workspaceUpdated)]);
        notify?.(res.reply || 'KEFAI Command ejecutado.');
      }
    } catch (error) {
      setStatus({
        tone: 'error',
        text: error.message || 'No se pudo ejecutar el comando. Puedes reintentar.',
      });
    } finally {
      setBusy(false);
    }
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
      const summary = `Salud ${audit.score}/100 · DB: ${audit.database?.engine} · Secciones dinámicas: ${audit.metrics?.dynamic_sections ?? 0} · Hallazgos: ${audit.findings?.length ?? 0}.`;
      setStatus({
        tone: audit.score >= 85 ? 'success' : 'warning',
        text: summary,
      });
    } catch (error) {
      setStatus({ tone: 'error', text: error.message || 'No se pudo completar la auditoría.' });
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatus({ tone: 'warning', text: 'Tu navegador no soporta dictado por voz; escribe tu comando.' });
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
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
      if (transcript) {
        setInput(transcript);
        executeCommand(transcript);
      }
    };
    recognitionRef.current = recognition;
    recognition.start();
  };

  return (
    <>
      <button
        type="button"
        className="kefai-command-fab"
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
                <h2 id="kefai-cmd-title">KEFAI Command</h2>
                <span className="kefai-cmd-badge">
                  {health?.gemini?.configured ? `Gemini · ${health.gemini.model}` : 'Jarvis Local'}
                </span>
              </div>
              <IconButton icon="close" label="Cerrar KEFAI Command" onClick={() => setOpen(false)} />
            </header>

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
                placeholder="Ej: Crea sección Finanzas, recuerda..., añade tarea para mañana…"
                disabled={busy}
              />
              <button
                type="button"
                className={`kefai-cmd-voice ${listening ? 'is-listening' : ''}`}
                onClick={toggleVoice}
                disabled={busy}
                aria-label="Dictar comando por voz"
              >
                {listening ? 'Escuchando…' : 'Voz'}
              </button>
              <Button type="submit" variant="primary" loading={busy}>
                Enviar
              </Button>
            </form>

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

            {status ? (
              <div className={`kefai-cmd-status is-${status.tone}`} role="status" aria-live="polite">
                <div>{status.text}</div>
                {status.latencyMs !== undefined ? (
                  <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>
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
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => setStatus(null)}
                    >
                      Cancelar
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {sections.length > 0 ? (
              <div>
                <p className="kefai-cmd-subhead">Secciones dinámicas activas ({sections.length})</p>
                <div className="kefai-cmd-sections">
                  {sections.map((sec) => (
                    <div key={sec.id} className="kefai-cmd-section-card">
                      <strong>{sec.title}</strong>
                      <span>
                        /{sec.slug} · {sec.widgets?.length ?? 0} widget(s)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </>
  );
}

export default CommandPalette;
