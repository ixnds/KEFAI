import { useMemo, useState } from 'react';

import { Button } from '../ui';
import {
  connectEmailAccount,
  createConnectedCalendarEvent,
  disconnectConnectedAccount,
  getConnectedCalendar,
  getConnectedInbox,
  sendConnectedEmail,
  startGoogleOAuth,
  testConnectedAccount,
} from '../../lib/api';

const DEFAULT_PRESETS = {
  gmail: {
    label: 'Gmail (Contraseña de aplicación)',
    imap_host: 'imap.gmail.com',
    imap_port: 993,
    smtp_host: 'smtp.gmail.com',
    smtp_port: 587,
    hint: 'Crea una Contraseña de Aplicación de 16 caracteres en myaccount.google.com/apppasswords.',
  },
  outlook: {
    label: 'Outlook / Hotmail / Live',
    imap_host: 'outlook.office365.com',
    imap_port: 993,
    smtp_host: 'smtp.office365.com',
    smtp_port: 587,
    hint: 'Usa tu correo Outlook y contraseña de aplicación o IMAP habilitado.',
  },
  icloud: {
    label: 'iCloud Mail (Apple)',
    imap_host: 'imap.mail.me.com',
    imap_port: 993,
    smtp_host: 'smtp.mail.me.com',
    smtp_port: 587,
    hint: 'Genera una contraseña específica de app en appleid.apple.com.',
  },
  yahoo: {
    label: 'Yahoo Mail',
    imap_host: 'imap.mail.yahoo.com',
    imap_port: 993,
    smtp_host: 'smtp.mail.yahoo.com',
    smtp_port: 587,
    hint: 'Genera una contraseña de aplicación en Seguridad de tu cuenta Yahoo.',
  },
  custom: {
    label: 'Servidor IMAP / SMTP personalizado',
    imap_host: '',
    imap_port: 993,
    smtp_host: '',
    smtp_port: 587,
    hint: 'Ingresa los servidores IMAP SSL (993) y SMTP STARTTLS (587) de tu dominio.',
  },
};

function defaultStartLocal() {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Multi-User Self-Service Connectors Hub inside KEFAI Jarvis:
 * - Every KEFAI user can connect 1+ Google accounts (1-click OAuth 2.0) and/or IMAP/SMTP email accounts.
 * - Manage Inbox (read & send emails) and Google Calendar (read & create events) directly from KEFAI.
 */
function ConnectorsHub({ account, connectors, onRefresh, onStatus, onToggleVoice, notify }) {
  const [busyAction, setBusyAction] = useState('');
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [showCompose, setShowCompose] = useState(false);
  const [showEventForm, setShowEventForm] = useState(false);

  const [emailForm, setEmailForm] = useState({
    preset: 'gmail',
    email: account?.email || '',
    password: '',
    imap_host: '',
    imap_port: 993,
    smtp_host: '',
    smtp_port: 587,
  });

  const [inboxItems, setInboxItems] = useState(null);
  const [inboxMeta, setInboxMeta] = useState('');
  const [composeForm, setComposeForm] = useState({ to: '', subject: '', body: '' });

  const [calendarEvents, setCalendarEvents] = useState(null);
  const [calendarMeta, setCalendarMeta] = useState('');
  const [eventForm, setEventForm] = useState({
    summary: '',
    startIso: defaultStartLocal(),
    durationMinutes: 60,
    location: '',
    description: '',
  });

  const presets = connectors?.email_presets || DEFAULT_PRESETS;
  const connectedAccounts = useMemo(() => connectors?.accounts || [], [connectors]);
  const hasMailAccount = Boolean(connectors?.gmail?.configured);
  const hasCalendarAccount = Boolean(connectors?.google_calendar?.configured);
  const googleOAuthReady = Boolean(connectors?.google_oauth_app_configured);
  const currentPreset = presets[emailForm.preset] || DEFAULT_PRESETS.gmail;

  const handleGoogleConnect = async () => {
    if (!account) {
      onStatus?.({ tone: 'warning', text: 'Inicia sesión con tu cuenta KEFAI para conectar Google.' });
      return;
    }
    setBusyAction('google-start');
    try {
      const res = await startGoogleOAuth();
      if (res?.authUrl) {
        window.location.assign(res.authUrl);
      } else {
        onStatus?.({ tone: 'warning', text: res?.error || 'Google OAuth no está disponible todavía.' });
      }
    } catch (error) {
      onStatus?.({ tone: 'warning', text: error.message || 'No se pudo iniciar la conexión con Google.' });
    } finally {
      setBusyAction('');
    }
  };

  const handleConnectEmail = async (event) => {
    event.preventDefault();
    if (!account) return;
    setBusyAction('connect-email');
    onStatus?.({ tone: 'info', text: 'Verificando conexión IMAP y cifrando credenciales…' });
    try {
      const res = await connectEmailAccount(emailForm);
      setEmailForm((prev) => ({ ...prev, password: '' }));
      setShowEmailForm(false);
      await onRefresh?.();
      const msg = res.message || 'Correo conectado correctamente.';
      onStatus?.({ tone: 'success', text: msg });
      notify?.(msg);
    } catch (error) {
      onStatus?.({ tone: 'error', text: error.message || 'No se pudo verificar el correo.' });
    } finally {
      setBusyAction('');
    }
  };

  const handleTestAccount = async (acc) => {
    setBusyAction(`test:${acc.id}`);
    try {
      const res = await testConnectedAccount(acc.id);
      await onRefresh?.();
      onStatus?.({ tone: 'success', text: res.message || `Cuenta ${acc.account_email} operativa.` });
    } catch (error) {
      await onRefresh?.();
      onStatus?.({ tone: 'error', text: error.message || `Error probando ${acc.account_email}.` });
    } finally {
      setBusyAction('');
    }
  };

  const handleDisconnect = async (acc) => {
    setBusyAction(`del:${acc.id}`);
    try {
      await disconnectConnectedAccount(acc.id);
      await onRefresh?.();
      const msg = `Cuenta ${acc.account_email} desconectada de tu KEFAI.`;
      onStatus?.({ tone: 'success', text: msg });
      notify?.(msg);
    } catch (error) {
      onStatus?.({ tone: 'error', text: error.message || 'No se pudo desconectar la cuenta.' });
    } finally {
      setBusyAction('');
    }
  };

  const handleLoadInbox = async (unreadOnly = true) => {
    if (!account) return;
    setBusyAction('inbox');
    try {
      const res = await getConnectedInbox({ unread: unreadOnly, limit: 8 });
      setInboxItems(res.items || []);
      setInboxMeta(res.summary || '');
      onStatus?.({ tone: res.connected ? 'success' : 'warning', text: res.summary || 'Bandeja actualizada.' });
    } catch (error) {
      onStatus?.({ tone: 'error', text: error.message || 'No se pudo leer la bandeja.' });
    } finally {
      setBusyAction('');
    }
  };

  const handleSendEmail = async (event) => {
    event.preventDefault();
    if (!account) return;
    setBusyAction('send-email');
    try {
      const res = await sendConnectedEmail(composeForm);
      setComposeForm({ to: '', subject: '', body: '' });
      setShowCompose(false);
      onStatus?.({ tone: 'success', text: res.summary || 'Correo enviado.' });
      notify?.(res.summary || 'Correo enviado.');
    } catch (error) {
      onStatus?.({ tone: 'error', text: error.message || 'No se pudo enviar el correo.' });
    } finally {
      setBusyAction('');
    }
  };

  const handleLoadCalendar = async () => {
    if (!account) return;
    setBusyAction('calendar');
    try {
      const res = await getConnectedCalendar({ days: 7 });
      setCalendarEvents(res.events || []);
      setCalendarMeta(res.summary || '');
      onStatus?.({ tone: res.connected ? 'success' : 'warning', text: res.summary || 'Agenda actualizada.' });
    } catch (error) {
      onStatus?.({ tone: 'error', text: error.message || 'No se pudo leer Google Calendar.' });
    } finally {
      setBusyAction('');
    }
  };

  const handleCreateEvent = async (event) => {
    event.preventDefault();
    if (!account) return;
    setBusyAction('create-event');
    try {
      const res = await createConnectedCalendarEvent(eventForm);
      setEventForm({
        summary: '',
        startIso: defaultStartLocal(),
        durationMinutes: 60,
        location: '',
        description: '',
      });
      setShowEventForm(false);
      onStatus?.({ tone: 'success', text: res.summary || 'Evento creado en Google Calendar.' });
      notify?.(res.summary || 'Evento agendado.');
      await handleLoadCalendar();
    } catch (error) {
      onStatus?.({ tone: 'error', text: error.message || 'No se pudo crear el evento.' });
    } finally {
      setBusyAction('');
    }
  };

  return (
    <div className="kefai-connectors-hub">
      {/* 1. User's Connected Accounts List */}
      <section className="kefai-conn-section">
        <div className="kefai-conn-section-head">
          <p className="kefai-cmd-subhead">Tus cuentas conectadas ({connectedAccounts.length})</p>
          <span className="kefai-conn-lock-note">Cifrado privado por usuario</span>
        </div>

        {connectedAccounts.length > 0 ? (
          <div className="kefai-connected-list">
            {connectedAccounts.map((acc) => (
              <div key={acc.id} className="kefai-connected-row">
                <div className="kefai-connected-info">
                  <strong>{acc.account_email}</strong>
                  <span>
                    {acc.provider === 'google' ? 'Google (Calendar + Gmail)' : `Correo ${(acc.config?.preset || 'IMAP').toUpperCase()}`}
                    {acc.last_error ? ` · ⚠️ ${acc.last_error}` : ' · Activa'}
                  </span>
                </div>
                <div className="kefai-connected-actions">
                  <button
                    type="button"
                    className="kefai-module-mini-btn"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleTestAccount(acc)}
                  >
                    {busyAction === `test:${acc.id}` ? 'Probando…' : 'Probar'}
                  </button>
                  <button
                    type="button"
                    className="kefai-module-mini-btn is-danger"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleDisconnect(acc)}
                  >
                    Desconectar
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="kefai-module-empty-widgets">
            Aún no has vinculado tu cuenta Google ni tu correo. Cada usuario de KEFAI puede conectar sus propias cuentas abajo de forma privada.
          </p>
        )}
      </section>

      {/* 2. Connect New Account Actions (Google 1-Click OAuth + Self-Service Email IMAP/SMTP) */}
      <div className="kefai-connectors-grid">
        <div className="kefai-connector-card">
          <div className="kefai-connector-head">
            <strong>Google (Calendar + Gmail)</strong>
            <span className={`kefai-pill ${hasCalendarAccount ? 'is-ok' : googleOAuthReady ? 'is-neutral' : 'is-warn'}`}>
              {hasCalendarAccount ? 'Conectado' : googleOAuthReady ? 'Listo 1 clic' : 'Falta OAuth App'}
            </span>
          </div>
          <p>
            Vincula tu cuenta de Google con 1 clic para leer/crear eventos en Google Calendar y gestionar tu Gmail.
          </p>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={busyAction === 'google-start'}
            disabled={!account || Boolean(busyAction)}
            onClick={handleGoogleConnect}
          >
            Conectar con Google
          </Button>
          {!googleOAuthReady && connectors?.google_redirect_uri ? (
            <details className="kefai-oauth-help">
              <summary>Activar 1 clic para todos (Admin)</summary>
              <p>
                Crea un OAuth Client Web en Google Cloud Console con este Redirect URI y agrega{' '}
                <code>GOOGLE_CLIENT_ID</code> y <code>GOOGLE_CLIENT_SECRET</code> en Railway:
              </p>
              <code className="kefai-oauth-uri">{connectors.google_redirect_uri}</code>
            </details>
          ) : null}
        </div>

        <div className="kefai-connector-card">
          <div className="kefai-connector-head">
            <strong>Correo (Gmail / Outlook / iCloud)</strong>
            <span className={`kefai-pill ${hasMailAccount ? 'is-ok' : 'is-neutral'}`}>
              {hasMailAccount ? 'Conectado' : 'Disponible ya'}
            </span>
          </div>
          <p>
            Conecta cualquier correo con Contraseña de Aplicación (IMAP/SMTP cifrado) para leer y enviar correos desde KEFAI hoy mismo.
          </p>
          <Button
            type="button"
            variant={showEmailForm ? 'secondary' : 'primary'}
            size="sm"
            disabled={!account || Boolean(busyAction)}
            onClick={() => setShowEmailForm((v) => !v)}
          >
            {showEmailForm ? 'Ocultar formulario' : '+ Conectar correo'}
          </Button>
        </div>

        <div className="kefai-connector-card">
          <div className="kefai-connector-head">
            <strong>Gemini 4 Live Voice</strong>
            <span className={`kefai-pill ${connectors?.gemini_live_voice?.configured ? 'is-ok' : 'is-neutral'}`}>
              {connectors?.gemini_live_voice?.configured ? 'Live + Duplex' : 'Browser Duplex'}
            </span>
          </div>
          <p>Conversación manos libres: dicta órdenes sobre tu agenda, correo o tareas y escucha a Jarvis.</p>
          <button type="button" className="kefai-cmd-chip" onClick={onToggleVoice}>
            Iniciar Voz Live
          </button>
        </div>
      </div>

      {/* Self-service Email Connection Form */}
      {showEmailForm ? (
        <form className="kefai-conn-form" onSubmit={handleConnectEmail}>
          <div className="kefai-conn-form-head">
            <strong>Conectar cuenta de correo (cifrada en tu perfil)</strong>
          </div>
          <div className="kefai-conn-form-grid">
            <label>
              <span>Proveedor</span>
              <select
                value={emailForm.preset}
                onChange={(e) => setEmailForm((f) => ({ ...f, preset: e.target.value }))}
              >
                {Object.entries(presets).map(([key, item]) => (
                  <option key={key} value={key}>{item.label}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Tu correo electrónico</span>
              <input
                type="email"
                required
                value={emailForm.email}
                onChange={(e) => setEmailForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="tu-correo@gmail.com"
              />
            </label>
            <label className="kefai-conn-full">
              <span>Contraseña de aplicación</span>
              <input
                type="password"
                required
                autoComplete="new-password"
                value={emailForm.password}
                onChange={(e) => setEmailForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Ej. xxxx xxxx xxxx xxxx"
              />
              <small>{currentPreset.hint}</small>
            </label>

            {emailForm.preset === 'custom' ? (
              <>
                <label>
                  <span>Servidor IMAP (SSL)</span>
                  <input
                    type="text"
                    required
                    value={emailForm.imap_host}
                    onChange={(e) => setEmailForm((f) => ({ ...f, imap_host: e.target.value }))}
                    placeholder="imap.tudominio.com"
                  />
                </label>
                <label>
                  <span>Servidor SMTP (TLS)</span>
                  <input
                    type="text"
                    required
                    value={emailForm.smtp_host}
                    onChange={(e) => setEmailForm((f) => ({ ...f, smtp_host: e.target.value }))}
                    placeholder="smtp.tudominio.com"
                  />
                </label>
              </>
            ) : null}
          </div>
          <div className="kefai-conn-form-actions">
            <Button type="submit" variant="primary" size="sm" loading={busyAction === 'connect-email'}>
              Verificar y guardar correo
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setShowEmailForm(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}

      {/* 3. Live Inbox & Calendar Management Controls */}
      {account ? (
        <section className="kefai-conn-section">
          <p className="kefai-cmd-subhead">Gestión directa de Correo y Agenda</p>
          <div className="kefai-cmd-quick-grid">
            <button
              type="button"
              className="kefai-cmd-chip"
              disabled={Boolean(busyAction)}
              onClick={() => handleLoadInbox(true)}
            >
              {busyAction === 'inbox' ? 'Leyendo…' : '📥 Leer correos sin leer'}
            </button>
            <button
              type="button"
              className="kefai-cmd-chip"
              disabled={Boolean(busyAction)}
              onClick={() => handleLoadInbox(false)}
            >
              📬 Últimos correos
            </button>
            <button
              type="button"
              className="kefai-cmd-chip"
              disabled={Boolean(busyAction) || !hasMailAccount}
              onClick={() => setShowCompose((v) => !v)}
            >
              ✉️ {showCompose ? 'Cerrar redacción' : 'Redactar correo'}
            </button>
            <button
              type="button"
              className="kefai-cmd-chip"
              disabled={Boolean(busyAction)}
              onClick={handleLoadCalendar}
            >
              {busyAction === 'calendar' ? 'Cargando…' : '📅 Agenda (7 días)'}
            </button>
            <button
              type="button"
              className="kefai-cmd-chip"
              disabled={Boolean(busyAction) || !hasCalendarAccount}
              onClick={() => setShowEventForm((v) => !v)}
            >
              ➕ {showEventForm ? 'Cerrar evento' : 'Nuevo evento Google'}
            </button>
          </div>

          {showCompose ? (
            <form className="kefai-conn-form" onSubmit={handleSendEmail}>
              <div className="kefai-conn-form-head">
                <strong>Enviar correo desde tu cuenta conectada</strong>
              </div>
              <div className="kefai-conn-form-grid">
                <label>
                  <span>Para</span>
                  <input
                    type="email"
                    required
                    value={composeForm.to}
                    onChange={(e) => setComposeForm((f) => ({ ...f, to: e.target.value }))}
                    placeholder="destinatario@correo.com"
                  />
                </label>
                <label>
                  <span>Asunto</span>
                  <input
                    type="text"
                    required
                    value={composeForm.subject}
                    onChange={(e) => setComposeForm((f) => ({ ...f, subject: e.target.value }))}
                    placeholder="Seguimiento de proyecto…"
                  />
                </label>
                <label className="kefai-conn-full">
                  <span>Mensaje</span>
                  <textarea
                    rows={3}
                    required
                    value={composeForm.body}
                    onChange={(e) => setComposeForm((f) => ({ ...f, body: e.target.value }))}
                    placeholder="Escribe tu mensaje aquí…"
                  />
                </label>
              </div>
              <div className="kefai-conn-form-actions">
                <Button type="submit" variant="primary" size="sm" loading={busyAction === 'send-email'}>
                  Enviar correo
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowCompose(false)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : null}

          {showEventForm ? (
            <form className="kefai-conn-form" onSubmit={handleCreateEvent}>
              <div className="kefai-conn-form-head">
                <strong>Agendar evento en tu Google Calendar</strong>
              </div>
              <div className="kefai-conn-form-grid">
                <label className="kefai-conn-full">
                  <span>Título del evento</span>
                  <input
                    type="text"
                    required
                    value={eventForm.summary}
                    onChange={(e) => setEventForm((f) => ({ ...f, summary: e.target.value }))}
                    placeholder="Reunión de avance KEFAI"
                  />
                </label>
                <label>
                  <span>Fecha y hora de inicio</span>
                  <input
                    type="datetime-local"
                    required
                    value={eventForm.startIso}
                    onChange={(e) => setEventForm((f) => ({ ...f, startIso: e.target.value }))}
                  />
                </label>
                <label>
                  <span>Duración (min)</span>
                  <input
                    type="number"
                    min={15}
                    max={480}
                    step={15}
                    value={eventForm.durationMinutes}
                    onChange={(e) => setEventForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))}
                  />
                </label>
                <label className="kefai-conn-full">
                  <span>Ubicación o enlace (opcional)</span>
                  <input
                    type="text"
                    value={eventForm.location}
                    onChange={(e) => setEventForm((f) => ({ ...f, location: e.target.value }))}
                    placeholder="Google Meet, oficina…"
                  />
                </label>
              </div>
              <div className="kefai-conn-form-actions">
                <Button type="submit" variant="primary" size="sm" loading={busyAction === 'create-event'}>
                  Crear en Google Calendar
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowEventForm(false)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : null}

          {inboxItems !== null ? (
            <div className="kefai-live-feed">
              <p className="kefai-live-feed-meta">{inboxMeta}</p>
              {inboxItems.length > 0 ? (
                <ul className="kefai-live-feed-list">
                  {inboxItems.map((item, idx) => (
                    <li key={item.id || idx} className="kefai-live-feed-item">
                      <div>
                        <strong>{item.subject}</strong>
                        <small>{item.from} · {item.date}</small>
                      </div>
                      {item.priority === 'high' ? <span className="kefai-pill is-warn">Prioritario</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {calendarEvents !== null ? (
            <div className="kefai-live-feed">
              <p className="kefai-live-feed-meta">{calendarMeta}</p>
              {calendarEvents.length > 0 ? (
                <ul className="kefai-live-feed-list">
                  {calendarEvents.map((ev, idx) => (
                    <li key={ev.id || idx} className="kefai-live-feed-item">
                      <div>
                        <strong>{ev.summary}</strong>
                        <small>{ev.start}{ev.location ? ` · ${ev.location}` : ''}</small>
                      </div>
                      {ev.html_link ? (
                        <a href={ev.html_link} target="_blank" rel="noreferrer" className="kefai-module-mini-btn">
                          Abrir
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

export default ConnectorsHub;
