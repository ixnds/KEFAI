import { useMemo } from 'react';

import Icon from '../Icon';
import { Dialog, IconButton, Switch } from '../ui';
import { PHASES, focusStats, formatMinutes } from '../../lib/pomodoro';
import PomodoroRing from './PomodoroRing';

const PARTICLES = Array.from({ length: 14 }, (_, index) => index);

/** Estallido de partículas pastel al terminar una fase (se reinicia con `burstKey`). */
function Burst({ burstKey }) {
  if (!burstKey) return null;
  return (
    <span key={burstKey} className="pomodoro-burst" aria-hidden="true">
      {PARTICLES.map((index) => (
        <i key={index} style={{ '--angle': `${(360 / PARTICLES.length) * index}deg`, '--delay': `${(index % 3) * 40}ms` }} />
      ))}
    </span>
  );
}

function NumberSetting({ label, value, min, max, onChange }) {
  return (
    <label className="pomodoro-number">
      <span>{label}</span>
      <span className="pomodoro-stepper">
        <button type="button" aria-label={`Menos ${label.toLowerCase()}`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>−</button>
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, Math.round(next))));
          }}
        />
        <button type="button" aria-label={`Más ${label.toLowerCase()}`} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>+</button>
      </span>
    </label>
  );
}

function PomodoroPanel({ open, onClose, pomodoro, sections, tasks, history, settings, onPatchSettings }) {
  const stats = useMemo(() => focusStats(history), [history]);
  const maxWeek = Math.max(...stats.week.map((day) => day.minutes), 1);
  const config = pomodoro.config;
  const running = pomodoro.status === 'running';

  const taskOptions = useMemo(() => {
    const titles = new Map(sections.map((section) => [section.id, section.title]));
    return tasks
      .filter((task) => task.status !== 'done' || task.id === pomodoro.taskId)
      .map((task) => ({ id: task.id, label: task.title, group: titles.get(task.sectionId) ?? 'Sin categoría' }));
  }, [pomodoro.taskId, sections, tasks]);
  const groups = useMemo(() => {
    const map = new Map();
    taskOptions.forEach((option) => map.set(option.group, [...(map.get(option.group) ?? []), option]));
    return [...map.entries()];
  }, [taskOptions]);
  const currentTask = tasks.find((task) => task.id === pomodoro.taskId);

  const patch = (values) => onPatchSettings({ ...settings, ...values });
  const rounds = config.roundsBeforeLongBreak;
  const doneInCycle = pomodoro.completedFocus % rounds;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Modo enfoque"
      size="md"
      className="pomodoro-dialog"
      bodyClassName="pomodoro-body"
    >
      <div className="pomodoro-phases" role="radiogroup" aria-label="Fase del temporizador">
        {Object.values(PHASES).map((phase) => (
          <button
            key={phase.id}
            type="button"
            role="radio"
            aria-checked={pomodoro.phase === phase.id}
            className={pomodoro.phase === phase.id ? 'is-active' : undefined}
            onClick={() => pomodoro.selectPhase(phase.id)}
          >
            {phase.label}
          </button>
        ))}
      </div>

      <div className="pomodoro-stage" data-phase={pomodoro.phase} data-status={pomodoro.status}>
        <span className="pomodoro-aura" aria-hidden="true" />
        <PomodoroRing pomodoro={pomodoro} size={248} stroke={14}>
          <span className="pomodoro-phase-label">
            {running ? PHASES[pomodoro.phase].verb : pomodoro.status === 'paused' ? 'En pausa' : PHASES[pomodoro.phase].label}
          </span>
          <span className="pomodoro-rounds" aria-label={`Sesión ${Math.min(doneInCycle + 1, rounds)} de ${rounds}`}>
            {Array.from({ length: rounds }, (_, index) => (
              <i key={index} className={index < doneInCycle ? 'is-done' : index === doneInCycle && pomodoro.phase === 'focus' ? 'is-current' : undefined} />
            ))}
          </span>
        </PomodoroRing>
        <Burst burstKey={pomodoro.celebration?.at} />
      </div>

      {currentTask ? (
        <p className="pomodoro-focus-task" data-phase={pomodoro.phase}>
          <Icon name="target" size={14} /> {currentTask.title}
        </p>
      ) : null}

      <div className="pomodoro-controls" data-phase={pomodoro.phase}>
        <IconButton icon="refresh" label="Reiniciar esta fase" onClick={pomodoro.reset} disabled={pomodoro.status === 'idle'} />
        <button
          type="button"
          className="pomodoro-play"
          data-autofocus
          onClick={pomodoro.toggle}
          aria-label={running ? 'Pausar' : pomodoro.status === 'paused' ? 'Reanudar' : 'Empezar'}
        >
          <Icon name={running ? 'pause' : 'play'} size={28} strokeWidth={2.2} />
        </button>
        <IconButton icon="skip" label="Saltar a la siguiente fase" onClick={pomodoro.skip} />
      </div>

      <label className="pomodoro-task-picker">
        <span>¿En qué te vas a enfocar?</span>
        <select value={pomodoro.taskId ?? ''} onChange={(event) => pomodoro.setTaskId(event.target.value)}>
          <option value="">Sesión libre</option>
          {groups.map(([group, options]) => (
            <optgroup key={group} label={group}>
              {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </optgroup>
          ))}
        </select>
      </label>

      <section className="pomodoro-stats" aria-label="Tu progreso">
        <div className="pomodoro-stat">
          <strong>{stats.today.sessions}</strong>
          <span>{stats.today.sessions === 1 ? 'sesión hoy' : 'sesiones hoy'}</span>
        </div>
        <div className="pomodoro-stat">
          <strong>{formatMinutes(stats.today.minutes)}</strong>
          <span>de enfoque hoy</span>
        </div>
        <div className="pomodoro-stat is-streak">
          <strong>{stats.streak} <Icon name="sparkle" size={14} /></strong>
          <span>{stats.streak === 1 ? 'día de racha' : 'días de racha'}</span>
        </div>
        <div className="pomodoro-week" role="img" aria-label={`Últimos 7 días: ${formatMinutes(stats.weekMinutes)} de enfoque`}>
          {stats.week.map((day) => (
            <span key={day.key} className={day.isToday ? 'is-today' : undefined} title={`${day.minutes} min`}>
              <i style={{ '--h': `${Math.max(day.minutes ? 8 : 3, (day.minutes / maxWeek) * 100)}%` }} />
              <small>{day.label}</small>
            </span>
          ))}
        </div>
      </section>

      <details className="pomodoro-settings">
        <summary><Icon name="settings" size={14} /> Ajustar tiempos</summary>
        <div className="pomodoro-settings-grid">
          <NumberSetting label="Enfoque (min)" value={config.workMinutes} min={1} max={120} onChange={(value) => patch({ workMinutes: value })} />
          <NumberSetting label="Descanso (min)" value={config.breakMinutes} min={1} max={60} onChange={(value) => patch({ breakMinutes: value })} />
          <NumberSetting label="Descanso largo (min)" value={config.longBreakMinutes} min={1} max={90} onChange={(value) => patch({ longBreakMinutes: value })} />
          <NumberSetting label="Sesiones por ciclo" value={config.roundsBeforeLongBreak} min={2} max={8} onChange={(value) => patch({ roundsBeforeLongBreak: value })} />
        </div>
        <Switch
          className="settings-switch"
          label="Empezar los descansos solos"
          description="Al terminar una sesión de enfoque, el descanso arranca automáticamente."
          checked={config.autoStartBreaks}
          onChange={(value) => patch({ autoStartBreaks: value })}
        />
        <Switch
          className="settings-switch"
          label="Sonido al terminar"
          description="Una campanita suave al final de cada fase."
          checked={config.sound}
          onChange={(value) => patch({ sound: value })}
        />
      </details>
    </Dialog>
  );
}

export default PomodoroPanel;
