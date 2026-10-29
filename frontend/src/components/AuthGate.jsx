import { useEffect, useState } from 'react';

import BrandLogo from './BrandLogo';
import SplashScreen from './SplashScreen';
import Icon from './Icon';
import {
  apiRequest,
  getCurrentAccount,
  getWorkspaceDocument,
  saveWorkspaceDocument,
} from '../lib/api';
import { createEmptyDocument } from '../lib/document';
import { hideBootSplash } from '../lib/splash';
import {
  forgetRememberedAccount,
  loadDocument,
  loadRememberedAccount,
  rememberAccount,
  workspaceStorageKey,
} from '../lib/storage';

const hasLocalWork = (doc) => {
  if (!doc) return false;
  const hasHistory = doc.months.some((month) => month.sections.length || month.tasks.length || month.trash.length);
  const hasTemplate = Boolean(doc.monthlyTemplate);
  const hasCustomSettings =
    JSON.stringify(doc.settings) !== JSON.stringify(createEmptyDocument().settings);
  return Boolean(
    doc.sections.length ||
    doc.tasks.length ||
    doc.trash.length ||
    hasHistory ||
    hasTemplate ||
    hasCustomSettings ||
    !['Mi workspace', 'Mi espacio de trabajo'].includes(doc.workspace.name),
  );
};

// Último usuario que entró en este dispositivo (solo el nombre, nunca la contraseña),
// para que volver a entrar sea escribir la contraseña o dejar que el teléfono la rellene.
const LAST_USERNAME_KEY = 'kefai:last-username';

const readLastUsername = () => {
  try {
    return window.localStorage.getItem(LAST_USERNAME_KEY) ?? '';
  } catch {
    return '';
  }
};

const writeLastUsername = (value) => {
  try {
    if (value) window.localStorage.setItem(LAST_USERNAME_KEY, value);
    else window.localStorage.removeItem(LAST_USERNAME_KEY);
  } catch {
    // Almacenamiento bloqueado (modo privado): solo se pierde la comodidad.
  }
};

function AuthForm({ online, error, onSubmit, onLocalMode, onRetry, offlineAccount, busy }) {
  const [registering, setRegistering] = useState(false);
  const [lastUsername, setLastUsername] = useState(readLastUsername);
  const returning = !registering && Boolean(lastUsername);

  const forgetLastUser = () => {
    writeLastUsername('');
    setLastUsername('');
  };

  return (
    <form className="auth-form" onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      onSubmit({
        registering,
        username: String(values.get('username') ?? '').trim(),
        email: String(values.get('email') ?? '').trim(),
        password: String(values.get('password') ?? ''),
        remember: values.get('remember') === 'on',
      });
    }}>
      <div className="auth-form-tabs" role="tablist" aria-label="Acceso a KEFAI">
        <button type="button" className={!registering ? 'is-active' : ''} onClick={() => setRegistering(false)}>
          Entrar
        </button>
        <button type="button" className={registering ? 'is-active' : ''} onClick={() => setRegistering(true)}>
          Crear cuenta
        </button>
      </div>
      {returning ? (
        <div className="auth-returning">
          <span className="auth-returning-avatar" aria-hidden="true">{lastUsername.slice(0, 1).toUpperCase()}</span>
          <span className="auth-returning-text">
            <strong>Hola de nuevo, {lastUsername}</strong>
            <small>Escribe tu contraseña para entrar.</small>
          </span>
          <button type="button" className="auth-returning-switch" onClick={forgetLastUser}>
            Usar otra cuenta
          </button>
        </div>
      ) : null}
      <label className={returning ? 'visually-hidden' : undefined}>
        <span>{registering ? 'Usuario' : 'Usuario o correo'}</span>
        <input
          key={returning ? 'returning' : 'new'}
          name="username"
          required
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          minLength={3}
          maxLength={254}
          defaultValue={returning ? lastUsername : ''}
          tabIndex={returning ? -1 : undefined}
        />
      </label>
      {registering ? (
        <label>
          <span>Correo electrónico</span>
          <input name="email" type="email" required autoComplete="email" maxLength={254} />
        </label>
      ) : null}
      <label>
        <span>Contraseña</span>
        <input
          name="password"
          type="password"
          required
          minLength={registering ? 10 : 1}
          autoComplete={registering ? 'new-password' : 'current-password'}
          autoFocus={returning}
        />
      </label>
      <label className="auth-remember">
        <input type="checkbox" name="remember" defaultChecked />
        <span>
          Mantener la sesión iniciada
          <small>Entrarás directo a tu espacio durante 6 meses. Desactívalo en equipos compartidos.</small>
        </span>
      </label>
      {registering ? <p className="auth-hint">Usa al menos 10 caracteres. El servidor guarda un hash seguro, no la contraseña original.</p> : null}
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      <button className="auth-submit" type="submit" disabled={busy || !online}>
        {busy ? 'Conectando…' : registering ? 'Crear cuenta segura' : 'Entrar a mi espacio'}
        <Icon name="arrowRight" size={16} />
      </button>
      {!online ? (
        <div className="auth-offline" role="status">
          <p>No se pudo alcanzar el servidor. Puedes reintentar o trabajar solo en este dispositivo.</p>
          <button className="auth-retry" type="button" onClick={onRetry}>
            <Icon name="refresh" size={14} /> Reintentar
          </button>
        </div>
      ) : null}
      {!online && offlineAccount ? (
        <button className="auth-local-button" type="button" onClick={() => onLocalMode(offlineAccount)}>
          Abrir copia local de {offlineAccount.email || offlineAccount.username}
        </button>
      ) : null}
      <button className="auth-local-button" type="button" onClick={() => onLocalMode()}>
        Continuar solo en este dispositivo
      </button>
    </form>
  );
}

function AuthGate({ children }) {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [online, setOnline] = useState(false);
  const [offlineAccount, setOfflineAccount] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [migration, setMigration] = useState(null);
  const [waking, setWaking] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setChecking(true);
    setWaking(false);
    getCurrentAccount({ onWaking: () => active && setWaking(true) })
      .then(({ user }) => {
        if (!active) return;
        setOnline(true);
        setError('');
        if (user) {
          rememberAccount(user);
          setOfflineAccount(null);
          return getWorkspaceDocument().then((remote) => {
            if (active) setSession({ user, remote, localOnly: false });
          });
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
          setOnline(false);
          const remembered = loadRememberedAccount();
          if (remembered && loadDocument(workspaceStorageKey(remembered.id))) {
            setOfflineAccount(remembered);
          }
        }
      })
      .finally(() => {
        if (active) {
          setChecking(false);
          setWaking(false);
        }
      });
    return () => { active = false; };
  }, [attempt]);

  // La carga inicial se retira al terminar la comprobación; si el servidor está
  // despertando, deja paso a la de React, idéntica pero con el aviso de espera.
  useEffect(() => {
    if (!checking || waking) hideBootSplash();
  }, [checking, waking]);

  // Vuelve a intentar en cuanto el dispositivo recupera la conexión.
  useEffect(() => {
    if (online || session) return undefined;
    const retry = () => setAttempt((value) => value + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [online, session]);

  const retryConnection = () => setAttempt((value) => value + 1);

  const finishLogin = async ({ registering, username, email, password, remember }) => {
    setBusy(true);
    setError('');
    try {
      const { user } = await apiRequest(
        registering ? '/auth/register/' : '/auth/login/',
        {
          method: 'POST',
          csrf: true,
          body: registering ? { username, email, password } : { username, password, remember },
        },
      );
      rememberAccount(user);
      writeLastUsername(remember === false ? '' : user.username);
      const remote = await getWorkspaceDocument();
      setOfflineAccount(null);
      const accountCopy = loadDocument(workspaceStorageKey(user.id));
      const local = hasLocalWork(accountCopy) ? accountCopy : loadDocument();
      setOnline(true);
      if (!remote.document && hasLocalWork(local)) {
        setMigration({ user, remote, local });
      } else {
        setSession({ user, remote, localOnly: false });
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const importLocal = async () => {
    if (!migration) return;
    setBusy(true);
    setError('');
    try {
      const remote = await saveWorkspaceDocument(migration.local, migration.remote.revision);
      rememberAccount(migration.user);
      setSession({ user: migration.user, remote, localOnly: false });
      setMigration(null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const startCloudEmpty = () => {
    if (!migration) return;
    setSession({ user: migration.user, remote: migration.remote, localOnly: false });
    setMigration(null);
  };

  const leaveAccount = async () => {
    try {
      await apiRequest('/auth/logout/', { method: 'POST', csrf: true, body: {} });
    } catch (requestError) {
      setError(requestError.message);
      throw requestError;
    }
    setSession(null);
    setMigration(null);
    forgetRememberedAccount();
    setOfflineAccount(null);
    setError('');
  };

  const useLocalMode = (remembered = null) => {
    setMigration(null);
    setError('');
    setSession({
      user: null,
      remote: null,
      localOnly: true,
      offlineAccount: remembered,
    });
  };

  if (checking) {
    return (
      <SplashScreen
        message={waking ? 'El servidor está despertando…' : 'Preparando tu espacio…'}
        hint={waking ? 'Puede tardar hasta un minuto la primera vez. Tus datos están a salvo.' : null}
      />
    );
  }

  if (!session) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <div className="auth-brand"><BrandLogo variant="horizontal" height={44} label="KEFAI" /></div>
          <p className="panel-kicker">Tu espacio personal</p>
          <h1>Todo tu progreso,<br />en cualquiera de tus dispositivos.</h1>
          <p className="auth-intro">Entra con tu cuenta para sincronizar tus proyectos entre celular, computadora y tablet. Tus datos quedan privados en tu cuenta.</p>
          {migration ? (
            <div className="auth-migration">
              <h2>Encontramos un espacio de trabajo en este dispositivo</h2>
              <p>¿Quieres copiar sus categorías y tareas a la cuenta <strong>{migration.user.email}</strong>? El respaldo local se conservará.</p>
              {error ? <p className="auth-error" role="alert">{error}</p> : null}
              <button className="auth-submit" type="button" disabled={busy} onClick={importLocal}>
                {busy ? 'Copiando tu espacio…' : 'Copiar mi espacio a la cuenta'}
                <Icon name="arrowRight" size={16} />
              </button>
              <button className="auth-local-button" type="button" disabled={busy} onClick={startCloudEmpty}>
                Empezar con un espacio vacío
              </button>
            </div>
          ) : (
            <AuthForm
              online={online}
              error={error}
              offlineAccount={offlineAccount}
              busy={busy}
              onSubmit={finishLogin}
              onLocalMode={useLocalMode}
              onRetry={retryConnection}
            />
          )}
          <div className="auth-security-note"><Icon name="cloudCheck" size={14} /> Sincronización privada con conexión segura</div>
        </section>
      </main>
    );
  }

  return children({
    account: session.user,
    remote: session.remote,
    localOnly: session.localOnly,
    offlineAccount: session.offlineAccount ?? null,
    onLogout: leaveAccount,
    onConnect: () => {
      setSession(null);
      setChecking(false);
      setOnline(true);
    },
  });
}

export default AuthGate;
