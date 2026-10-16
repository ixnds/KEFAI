import { useCallback, useEffect, useState } from 'react';

import Icon from '../Icon';
import { Badge, Button, ConfirmDialog, Field, Input, Spinner } from '../ui';
import {
  changePassword,
  deleteAccount,
  exportAccount,
  listHistory,
  restoreHistory,
} from '../../lib/api';
import { clearDocument, forgetRememberedAccount, workspaceStorageKey } from '../../lib/storage';

const REASON_LABELS = {
  auto: 'Copia automática',
  before_restore: 'Antes de restaurar',
  manual: 'Copia manual',
};

const dateFormatter = new Intl.DateTimeFormat('es', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

const relativeFormatter = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

const relativeTime = (iso) => {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return relativeFormatter.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relativeFormatter.format(hours, 'hour');
  return relativeFormatter.format(Math.round(hours / 24), 'day');
};

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** Versiones anteriores guardadas en el servidor, con opción de restaurarlas. */
export function CloudHistory({ onRestored, notify }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError('');
    listHistory()
      .then(setEntries)
      .catch((requestError) => {
        setEntries([]);
        setError(requestError.message);
      });
  }, []);

  useEffect(load, [load]);

  const confirmRestore = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const payload = await restoreHistory(pending.id);
      onRestored(payload);
      notify?.(`Se restauró la versión del ${dateFormatter.format(new Date(pending.createdAt))}.`);
      setPending(null);
      load();
    } catch (requestError) {
      setError(requestError.message);
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings-section">
      <div className="settings-section-heading">
        <h3>Historial en la nube</h3>
        <Button variant="ghost" size="sm" icon="refresh" onClick={load}>Actualizar</Button>
      </div>
      <p className="settings-section-intro">
        Guardamos copias automáticas de tu espacio de trabajo mientras lo editas (como máximo cada 15 minutos,
        durante 30 días). Si algo sale mal, vuelve a una versión anterior; la versión actual también se guarda antes.
      </p>
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
      {entries === null ? (
        <div className="settings-loading"><Spinner size={16} /> Cargando historial…</div>
      ) : entries.length === 0 ? (
        <p className="settings-empty">Aún no hay versiones anteriores. Aparecerán a medida que edites tu espacio.</p>
      ) : (
        <ul className="history-list">
          {entries.map((entry) => (
            <li key={entry.id} className="history-item">
              <span className="history-icon" aria-hidden="true"><Icon name="clock" size={14} /></span>
              <span className="history-text">
                <strong>{dateFormatter.format(new Date(entry.createdAt))}</strong>
                <small>
                  {relativeTime(entry.createdAt)} · {plural(entry.summary.sections, 'categoría', 'categorías')} ·{' '}
                  {plural(entry.summary.tasks, 'tarea', 'tareas')}
                </small>
              </span>
              <Badge tone={entry.reason === 'auto' ? 'neutral' : 'info'}>{REASON_LABELS[entry.reason] ?? entry.reason}</Badge>
              <Button variant="secondary" size="sm" onClick={() => setPending(entry)}>Restaurar</Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(pending)}
        title="¿Restaurar esta versión?"
        body={pending ? (
          <>
            Tu espacio volverá a como estaba el <strong>{dateFormatter.format(new Date(pending.createdAt))}</strong>.
            Antes guardaremos la versión actual en el historial, así que podrás deshacerlo.
          </>
        ) : null}
        confirmLabel="Restaurar versión"
        busy={busy}
        onConfirm={confirmRestore}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}

/** Contraseña, descarga de datos y eliminación de la cuenta. */
export function AccountSection({ account, onLogout, notify }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const submitPassword = async (event) => {
    event.preventDefault();
    setPasswordError('');
    if (next.length < 10) {
      setPasswordError('La nueva contraseña debe tener al menos 10 caracteres.');
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      notify?.('Contraseña actualizada.');
    } catch (requestError) {
      setPasswordError(requestError.message);
    } finally {
      setSavingPassword(false);
    }
  };

  const download = async () => {
    try {
      await exportAccount();
      notify?.('Descargamos una copia de tus datos.');
    } catch (requestError) {
      notify?.(requestError.message);
    }
  };

  const confirmDelete = async () => {
    setDeleteError('');
    setDeleting(true);
    try {
      await deleteAccount(deletePassword);
      clearDocument(workspaceStorageKey(account.id));
      forgetRememberedAccount();
      try {
        await onLogout?.();
      } catch {
        // La sesión ya se cerró en el servidor al borrar la cuenta.
      }
      window.location.reload();
    } catch (requestError) {
      setDeleteError(requestError.message);
      setDeleting(false);
    }
  };

  return (
    <div className="settings-section">
      <h3>Cuenta</h3>
      <p className="settings-section-intro">
        Sesión iniciada como <strong>{account.email || account.username}</strong>. Tus ajustes y tu espacio se
        sincronizan con esta cuenta.
      </p>

      <form className="settings-password" onSubmit={submitPassword}>
        <Field label="Contraseña actual">
          <Input type="password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} required />
        </Field>
        <Field label="Nueva contraseña" hint="Al menos 10 caracteres." error={passwordError || undefined}>
          <Input type="password" autoComplete="new-password" value={next} onChange={(event) => setNext(event.target.value)} required />
        </Field>
        <Button type="submit" variant="secondary" loading={savingPassword} disabled={!current || !next}>
          Cambiar contraseña
        </Button>
      </form>

      <div className="settings-account-actions">
        <Button variant="secondary" icon="download" onClick={download}>Descargar mis datos</Button>
        <Button variant="danger" icon="trash" onClick={() => setDeleteOpen(true)}>Eliminar cuenta</Button>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Eliminar tu cuenta"
        tone="danger"
        body={(
          <div className="settings-delete-body">
            <p>
              Se borrarán de forma permanente tu cuenta, tu espacio de trabajo y todo su historial. Esta acción no se
              puede deshacer. Te recomendamos descargar tus datos antes.
            </p>
            <Field label="Escribe tu contraseña para confirmar" error={deleteError || undefined}>
              <Input
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
              />
            </Field>
          </div>
        )}
        confirmLabel="Eliminar definitivamente"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => {
          setDeleteOpen(false);
          setDeletePassword('');
          setDeleteError('');
        }}
      />
    </div>
  );
}
