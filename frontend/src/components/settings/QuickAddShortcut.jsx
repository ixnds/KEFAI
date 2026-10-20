import { useCallback, useEffect, useState } from 'react';

import Icon from '../Icon';
import { Button, ConfirmDialog } from '../ui';
import { createQuickToken, getQuickToken, revokeQuickToken } from '../../lib/api';

const relative = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const sinceLabel = (iso) => {
  if (!iso) return 'Nunca usada';
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return `Último uso ${relative.format(minutes, 'minute')}`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `Último uso ${relative.format(hours, 'hour')}`;
  return `Último uso ${relative.format(Math.round(hours / 24), 'day')}`;
};

function CopyField({ label, value, secret = false }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Sin permiso de portapapeles: el campo se puede seleccionar a mano.
    }
  };
  return (
    <div className="quick-copy">
      <span className="quick-copy-label">{label}</span>
      <div className="quick-copy-row">
        <input
          readOnly
          value={value}
          className={secret ? 'is-secret' : undefined}
          onFocus={(event) => event.target.select()}
          aria-label={label}
        />
        <Button variant="secondary" size="sm" icon={copied ? 'check' : 'copy'} onClick={copy}>
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
    </div>
  );
}

/** Configuración del atajo de iPhone para añadir tareas sin abrir la app. */
function QuickAddShortcut({ notify }) {
  const [info, setInfo] = useState(null);
  const [freshToken, setFreshToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const endpoint = `${window.location.origin}/api/quick/tasks/`;

  const load = useCallback(() => {
    getQuickToken().then(setInfo).catch((requestError) => setError(requestError.message));
  }, []);
  useEffect(load, [load]);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await createQuickToken();
      setFreshToken(result.token);
      load();
      notify?.('Clave del atajo creada. Cópiala ahora: no se volverá a mostrar.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const revoke = async () => {
    setBusy(true);
    try {
      await revokeQuickToken();
      setFreshToken('');
      load();
      notify?.('Clave del atajo revocada. Los atajos que la usaban dejan de funcionar.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <div className="settings-section quick-add">
      <div className="settings-section-heading">
        <h3>Atajo para iPhone</h3>
        <span className="quick-add-badge"><Icon name="bolt" size={12} /> Captura rápida</span>
      </div>
      <p className="settings-section-intro">
        Añade tareas sin abrir KEFAI: desde un widget en la pantalla de inicio, el botón de Acción del iPhone, el
        Centro de control o diciendo <strong>«Oye Siri, tarea KEFAI»</strong>. Usa la app <strong>Atajos</strong> de
        Apple con una clave personal.
      </p>
      {error ? <p className="settings-error" role="alert">{error}</p> : null}

      {freshToken ? (
        <div className="quick-fresh">
          <CopyField label="Tu clave (cópiala ahora, solo se muestra una vez)" value={freshToken} secret />
        </div>
      ) : info?.exists ? (
        <p className="quick-status">
          <Icon name="cloudCheck" size={14} /> Clave activa <code>{info.prefix}…</code> · {sinceLabel(info.lastUsedAt)}
        </p>
      ) : null}

      <div className="settings-account-actions quick-actions">
        {info?.exists ? (
          <>
            <Button variant="secondary" icon="refresh" onClick={() => setConfirm('rotate')} disabled={busy}>
              Crear una clave nueva
            </Button>
            <Button variant="danger" icon="trash" onClick={() => setConfirm('revoke')} disabled={busy}>
              Revocar
            </Button>
          </>
        ) : (
          <Button variant="primary" icon="plus" onClick={create} loading={busy} disabled={info === null}>
            Crear clave del atajo
          </Button>
        )}
      </div>

      <details className="quick-steps" open={Boolean(freshToken)}>
        <summary><Icon name="info" size={14} /> Cómo crear el atajo (2 minutos)</summary>
        <ol>
          <li>Abre la app <strong>Atajos</strong> en el iPhone y toca <strong>+</strong>. Nómbralo <strong>Tarea KEFAI</strong>.</li>
          <li>Añade la acción <strong>Pedir entrada</strong> (tipo Texto) con la pregunta «¿Qué tarea quieres añadir?».</li>
          <li>
            Añade <strong>Obtener contenido de URL</strong> y pega esta dirección:
            <CopyField label="URL" value={endpoint} />
          </li>
          <li>
            En esa acción toca <strong>Mostrar más</strong>: Método <strong>POST</strong>. En <strong>Encabezados</strong> añade
            la clave <code>Authorization</code> con el valor <code>Bearer</code> seguido de un espacio y tu clave.
            {freshToken ? <CopyField label="Valor del encabezado" value={`Bearer ${freshToken}`} secret /> : null}
          </li>
          <li>
            En <strong>Cuerpo de la solicitud</strong> elige <strong>JSON</strong> y añade el campo <code>title</code> con el
            valor <strong>Entrada proporcionada</strong>. Opcional: <code>category</code> (nombre de una categoría) y{' '}
            <code>due</code> (<code>hoy</code>, <code>mañana</code> o AAAA-MM-DD). Sin categoría, la tarea va a
            «Bandeja de entrada».
          </li>
          <li>Añade <strong>Obtener valor del diccionario</strong> con la clave <code>message</code> y después <strong>Mostrar notificación</strong>.</li>
        </ol>
        <p className="quick-where">
          <strong>Dónde usarlo:</strong> mantén pulsada la pantalla de inicio → <strong>Editar → Añadir widget → Atajos</strong>;
          <strong> Configuración → Botón de Acción → Atajo</strong>; o desde el <strong>Centro de control → Añadir un control → Atajos</strong>.
          Las tareas aparecen en KEFAI en unos segundos en todos tus dispositivos.
        </p>
      </details>

      <ConfirmDialog
        open={confirm === 'rotate'}
        title="¿Crear una clave nueva?"
        body="La clave actual dejará de funcionar. Tendrás que pegar la nueva en tu atajo."
        confirmLabel="Crear clave nueva"
        busy={busy}
        onConfirm={create}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'revoke'}
        title="¿Revocar la clave del atajo?"
        body="Los atajos que usen esta clave dejarán de poder añadir tareas."
        confirmLabel="Revocar"
        tone="danger"
        busy={busy}
        onConfirm={revoke}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default QuickAddShortcut;
