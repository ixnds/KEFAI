const API_ROOT = '/api';
const REQUEST_TIMEOUT_MS = 10000;
// El plan gratuito del hosting apaga la API tras un rato sin uso; despertar tarda hasta ~1 min.
const WAKE_BUDGET_MS = 75000;
const WAKE_ATTEMPT_TIMEOUT_MS = 20000;

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

const networkError = (message, code) => {
  const error = new Error(message);
  error.code = code;
  error.network = true;
  return error;
};

const fetchWithTimeout = async (url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) => {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw networkError('El servidor no respondió a tiempo. Tus cambios locales siguen guardados.', 'timeout');
    }
    throw networkError('No se pudo conectar al servidor. Tus cambios locales siguen guardados.', 'offline');
  } finally {
    window.clearTimeout(timeoutId);
  }
};

const readCookie = (name) => {
  const entry = document.cookie.split('; ').find((item) => item.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
};

const ensureCsrfToken = async () => {
  const existing = readCookie('csrftoken');
  if (existing) return existing;
  const response = await fetchWithTimeout(`${API_ROOT}/auth/csrf/`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('No se pudo iniciar una sesión segura con el servidor.');
  const payload = await response.json();
  return readCookie('csrftoken') ?? payload.csrfToken;
};

// Un proxy (Vercel) devuelve 502/503/504 mientras la API arranca.
const isWakingStatus = (status) => status === 502 || status === 503 || status === 504;

export async function apiRequest(path, { method = 'GET', body, csrf = false, timeout } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRFToken'] = await ensureCsrfToken();

  const response = await fetchWithTimeout(
    `${API_ROOT}${path}`,
    {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    timeout,
  );

  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const fallback =
      response.status === 429
        ? 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'
        : `Error del servidor (${response.status}).`;
    const error = new Error(payload?.error ?? fallback);
    error.status = response.status;
    error.payload = payload;
    if (isWakingStatus(response.status)) {
      error.code = 'waking';
      error.network = true;
    }
    throw error;
  }
  return payload;
}

/**
 * Repite una petición GET mientras el servidor despierta. Llama a `onWaking`
 * la primera vez que la respuesta tarda o falla por red, para que la interfaz
 * muestre "El servidor está despertando…" en lugar de un error.
 */
export async function requestWhileWaking(path, { onWaking, budgetMs = WAKE_BUDGET_MS } = {}) {
  const startedAt = Date.now();
  let attempt = 0;
  let notified = false;
  for (;;) {
    try {
      return await apiRequest(path, { timeout: attempt === 0 ? REQUEST_TIMEOUT_MS : WAKE_ATTEMPT_TIMEOUT_MS });
    } catch (error) {
      if (!error.network) throw error;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw error;
      const elapsed = Date.now() - startedAt;
      if (elapsed >= budgetMs) throw error;
      if (!notified) {
        notified = true;
        onWaking?.();
      }
      attempt += 1;
      await sleep(Math.min(1000 * 2 ** Math.min(attempt, 3), 8000));
    }
  }
}

export const getCurrentAccount = (options) => requestWhileWaking('/auth/me/', options);
export const getWorkspaceDocument = () => apiRequest('/workspace/');
export const saveWorkspaceDocument = (document, expectedRevision) =>
  apiRequest('/workspace/', {
    method: 'PUT',
    csrf: true,
    body: { document, expectedRevision },
  });

// Historial de versiones guardado en el servidor.
export const listHistory = () => apiRequest('/workspace/history/').then((payload) => payload?.history ?? []);
export const getHistoryEntry = (id) => apiRequest(`/workspace/history/${id}/`);
export const restoreHistory = (id) =>
  apiRequest(`/workspace/history/${id}/restore/`, { method: 'POST', csrf: true, body: {} });

// Gestión de la cuenta.
export const changePassword = (currentPassword, newPassword) =>
  apiRequest('/auth/password/', { method: 'POST', csrf: true, body: { currentPassword, newPassword } });
export const requestPasswordReset = (email) =>
  apiRequest('/auth/password-reset/', { method: 'POST', csrf: true, body: { email } });
export const confirmPasswordReset = (uid, token, newPassword) =>
  apiRequest('/auth/password-reset/confirm/', {
    method: 'POST',
    csrf: true,
    body: { uid, token, newPassword },
  });
export const deleteAccount = (password) =>
  apiRequest('/auth/account/', { method: 'DELETE', csrf: true, body: { password } });

export const exportAccount = async () => {
  const response = await fetchWithTimeout(`${API_ROOT}/auth/export/`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('No se pudieron descargar tus datos.');
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `kefai-datos-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Clave del atajo de iPhone (captura rápida de tareas).
export const getQuickToken = () => apiRequest('/auth/quick-token/');
export const createQuickToken = () => apiRequest('/auth/quick-token/', {
  method: 'POST',
  csrf: true,
  // "hoy" y "mañana" del atajo se interpretan en la zona horaria de este dispositivo.
  body: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
});
export const revokeQuickToken = () => apiRequest('/auth/quick-token/', { method: 'DELETE', csrf: true, body: {} });

// KEFAI Jarvis — comandos IA, secciones dinámicas, automatizaciones y auditoría.
export const sendAssistantCommand = ({ input, dryRun = false, confirm = false, context = {} }) =>
  apiRequest('/assistant/command', {
    method: 'POST',
    csrf: true,
    timeout: 25000,
    body: { input, dry_run: dryRun, confirm, context },
  });
export const listAssistantLogs = () =>
  apiRequest('/assistant/command').then((payload) => payload?.logs ?? []);
export const listDynamicSections = () =>
  apiRequest('/sections').then((payload) => payload?.sections ?? []);
export const createDynamicSection = (payload) =>
  apiRequest('/sections', { method: 'POST', csrf: true, body: payload });
export const deleteDynamicSection = (ref, { confirm = false } = {}) =>
  apiRequest(`/sections/${encodeURIComponent(ref)}?confirm=${confirm ? 'true' : 'false'}`, {
    method: 'DELETE',
    csrf: true,
    body: { confirm },
  });
export const listAutomations = () =>
  apiRequest('/automations').then((payload) => payload?.automations ?? []);
export const runAutomation = (slug, { dryRun = false, params = {} } = {}) =>
  apiRequest('/automations/run', { method: 'POST', csrf: true, body: { slug, dry_run: dryRun, params } });
export const getSystemHealth = () => apiRequest('/system/health');
export const runSystemAudit = () => apiRequest('/system/audit', { method: 'POST', csrf: true, body: {} });
export const getConnectorsStatus = () =>
  apiRequest('/connectors/status').then((payload) => payload?.connectors ?? null);
export const startGoogleOAuth = () => apiRequest('/connectors/google/start');
export const connectEmailAccount = (payload) =>
  apiRequest('/connectors/email/connect', { method: 'POST', csrf: true, timeout: 20000, body: payload });
export const testConnectedAccount = (accountId) =>
  apiRequest(`/connectors/accounts/${encodeURIComponent(accountId)}/test`, {
    method: 'POST',
    csrf: true,
    timeout: 20000,
    body: {},
  });
export const disconnectConnectedAccount = (accountId) =>
  apiRequest(`/connectors/accounts/${encodeURIComponent(accountId)}`, {
    method: 'DELETE',
    csrf: true,
    body: {},
  });
export const getConnectedInbox = ({ unread = true, limit = 10, accountId = '' } = {}) => {
  const qs = new URLSearchParams({ unread: unread ? '1' : '0', limit: String(limit) });
  if (accountId) qs.set('account_id', accountId);
  return apiRequest(`/connectors/inbox?${qs.toString()}`, { timeout: 20000 });
};
export const sendConnectedEmail = ({ to, subject, body, accountId = '' }) =>
  apiRequest('/connectors/email/send', {
    method: 'POST',
    csrf: true,
    timeout: 20000,
    body: { to, subject, body, account_id: accountId || undefined },
  });
export const getConnectedCalendar = ({ days = 7, accountId = '' } = {}) => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Santiago';
  const qs = new URLSearchParams({ days: String(days), timezone: tz });
  if (accountId) qs.set('account_id', accountId);
  return apiRequest(`/connectors/calendar?${qs.toString()}`, { timeout: 20000 });
};
export const createConnectedCalendarEvent = ({ summary, startIso, durationMinutes = 60, description = '', location = '', accountId = '' }) =>
  apiRequest('/connectors/calendar/events', {
    method: 'POST',
    csrf: true,
    timeout: 20000,
    body: {
      summary,
      start_iso: startIso,
      duration_minutes: Number(durationMinutes) || 60,
      description,
      location,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Santiago',
      account_id: accountId || undefined,
    },
  });
export const createVoiceSession = () =>
  apiRequest('/assistant/voice-session', { method: 'POST', csrf: true, body: {} });
export const upsertDynamicWidget = (sectionRef, payload) =>
  apiRequest(`/sections/${encodeURIComponent(sectionRef)}/widgets`, {
    method: 'POST',
    csrf: true,
    body: payload,
  });

// inBriefing & Turnos KAB — persistencia por usuario en PostgreSQL.
export const getInBriefing = () => apiRequest('/inbriefing');
export const saveInBriefing = (payload) =>
  apiRequest('/inbriefing', {
    method: 'PUT',
    csrf: true,
    body: payload,
  });
