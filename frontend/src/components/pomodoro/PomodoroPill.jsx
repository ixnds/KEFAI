import { useEffect, useRef } from 'react';

import Icon from '../Icon';
import { PHASES, formatClock } from '../../lib/pomodoro';
import { remainingNow } from '../../state/usePomodoro';
import PomodoroRing from './PomodoroRing';

const BASE_TITLE = 'KEFAI | Espacio de trabajo visual';

/** Muestra la cuenta atrás en el título de la pestaña mientras el temporizador está activo. */
function useTabTitle(pomodoro) {
  useEffect(() => {
    if (pomodoro.status === 'idle') return undefined;
    const update = () => {
      const prefix = pomodoro.status === 'paused' ? 'En pausa' : formatClock(remainingNow(pomodoro));
      document.title = `${prefix} · ${PHASES[pomodoro.phase].short} | KEFAI`;
    };
    update();
    const timer = pomodoro.status === 'running' ? window.setInterval(update, 1000) : null;
    return () => {
      if (timer) window.clearInterval(timer);
      document.title = BASE_TITLE;
    };
  }, [pomodoro]);
}

/** Cifra mm:ss que se actualiza sola cada segundo sin re-renderizar a su padre. */
export function PomodoroClock({ pomodoro, className }) {
  const ref = useRef(null);
  useEffect(() => {
    const update = () => {
      if (ref.current) ref.current.textContent = formatClock(remainingNow(pomodoro));
    };
    update();
    if (pomodoro.status !== 'running') return undefined;
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [pomodoro]);
  return <span ref={ref} className={className}>{formatClock(remainingNow(pomodoro))}</span>;
}

/** Cápsula flotante con el temporizador cuando el panel está cerrado. */
function PomodoroPill({ pomodoro, onOpen, hidden }) {
  useTabTitle(pomodoro);
  if (!pomodoro.active || hidden) return null;
  const running = pomodoro.status === 'running';

  return (
    <div className="pomodoro-pill" data-phase={pomodoro.phase} data-status={pomodoro.status} role="group" aria-label="Temporizador de enfoque">
      <button type="button" className="pomodoro-pill-main" onClick={onOpen} aria-label="Abrir el modo enfoque">
        <PomodoroRing pomodoro={pomodoro} size={34} stroke={4} showTime={false} className="is-mini" />
        <span className="pomodoro-pill-text">
          <PomodoroClock pomodoro={pomodoro} className="pomodoro-pill-time" />
          <small>{running ? PHASES[pomodoro.phase].short : 'En pausa'}</small>
        </span>
      </button>
      <button
        type="button"
        className="pomodoro-pill-toggle"
        onClick={pomodoro.toggle}
        aria-label={running ? 'Pausar' : 'Reanudar'}
      >
        <Icon name={running ? 'pause' : 'play'} size={16} strokeWidth={2.2} />
      </button>
    </div>
  );
}

export default PomodoroPill;
