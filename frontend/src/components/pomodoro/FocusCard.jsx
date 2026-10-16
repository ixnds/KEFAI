import { useMemo } from 'react';

import Icon from '../Icon';
import { PHASES, focusStats, formatMinutes } from '../../lib/pomodoro';
import { PomodoroClock } from './PomodoroPill';
import PomodoroRing from './PomodoroRing';

/**
 * Acceso secundario pero visible al modo enfoque, en el panel Estructura:
 * anillo pequeño, progreso de hoy y un botón para empezar con un toque.
 */
function FocusCard({ pomodoro, history, onOpen }) {
  const stats = useMemo(() => focusStats(history), [history]);
  const running = pomodoro.status === 'running';
  const active = pomodoro.active;

  const summary = stats.today.sessions
    ? `Hoy: ${stats.today.sessions} ${stats.today.sessions === 1 ? 'sesión' : 'sesiones'} · ${formatMinutes(stats.today.minutes)}`
    : `${pomodoro.config.workMinutes} min de enfoque`;

  return (
    <section className={`focus-card ${active ? 'is-active' : ''}`} data-phase={pomodoro.phase} aria-label="Modo enfoque">
      <button type="button" className="focus-card-main" onClick={onOpen} aria-label="Abrir el modo enfoque">
        <PomodoroRing pomodoro={pomodoro} size={46} stroke={5} showTime={false} className="is-mini" />
        <span className="focus-card-text">
          <span className="focus-card-kicker">
            Modo enfoque
            {stats.streak ? <span className="focus-card-streak"><Icon name="sparkle" size={11} /> {stats.streak}</span> : null}
          </span>
          {active ? (
            <strong>
              <PomodoroClock pomodoro={pomodoro} /> · {running ? PHASES[pomodoro.phase].short : 'En pausa'}
            </strong>
          ) : (
            <strong>Nueva sesión</strong>
          )}
          <small>{summary}</small>
        </span>
      </button>
      <button
        type="button"
        className="focus-card-play"
        onClick={() => {
          if (!active) onOpen();
          pomodoro.toggle();
        }}
        aria-label={running ? 'Pausar' : active ? 'Reanudar' : 'Empezar una sesión de enfoque'}
      >
        <Icon name={running ? 'pause' : 'play'} size={18} strokeWidth={2.2} />
      </button>
    </section>
  );
}

export default FocusCard;
