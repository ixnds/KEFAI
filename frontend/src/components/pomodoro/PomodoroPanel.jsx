import { useEffect, useMemo, useState } from 'react';

import Icon from '../Icon';
import { Dialog, IconButton, Switch } from '../ui';
import {
  DURATION_PRESETS, PHASES, PHASE_LIMITS, SCENES, focusStats, formatMinutes, formatPreset, phaseMinutes,
} from '../../lib/pomodoro';
import FocusScene from './FocusScene';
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

/** Entero con − / +. Se puede escribir libremente; se valida al salir del campo o con Enter. */
function Stepper({ label, value, min, max, step = 1, onChange, format }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = (event) => {
    const text = event.target.value;
    const next = Math.round(Number(text));
    if (text.trim() === '' || !Number.isFinite(next)) setDraft(String(value));
    else if (next !== value) onChange(Math.min(max, Math.max(min, next)));
    else setDraft(String(value));
  };
  return (
    <span className="pomodoro-stepper">
      <button type="button" aria-label={`Menos ${label}`} onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min}>−</button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        value={draft}
        onChange={(event) => setDraft(event.target.value.replace(/D/g, '').slice(0, 3))}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
      />
      {format ? <small aria-hidden="true">{format}</small> : null}
      <button type="button" aria-label={`Más ${label}`} onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max}>+</button>
    </span>
  );
}

function NumberSetting({ label, value, min, max, onChange }) {
  return (
    <label className="pomodoro-number">
      <span>{label}</span>
      <Stepper label={label.toLowerCase()} value={value} min={min} max={max} onChange={onChange} />
    </label>
  );
}

/** Duración de la fase actual: atajos de un toque + horas y minutos a medida. */
function DurationPicker({ phase, minutes, onChange }) {
  const limits = PHASE_LIMITS[phase];
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const set = (value) => onChange(Math.min(limits.max, Math.max(limits.min, value)));
  const withHours = limits.max >= 120;
  return (
    <section className="pomodoro-duration" data-phase={phase} aria-label={`Duración de ${PHASES[phase].label.toLowerCase()}`}>
      <header>
        <span>{phase === 'focus' ? '¿Cuánto quieres enfocarte?' : '¿Cuánto descansas?'}</span>
        <strong>{formatMinutes(minutes)}</strong>
      </header>
      <div className="pomodoro-presets" role="group" aria-label="Duraciones rápidas">
        {DURATION_PRESETS[phase].map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={preset === minutes}
            className={preset === minutes ? 'is-active' : undefined}
            onClick={() => set(preset)}
          >
            {formatPreset(preset)}
          </button>
        ))}
      </div>
      <div className="pomodoro-custom">
        {withHours ? (
          <Stepper
            label="horas"
            format="h"
            value={hours}
            min={0}
            max={Math.floor(limits.max / 60)}
            onChange={(value) => set(value * 60 + rest)}
          />
        ) : null}
        <Stepper
          label="minutos"
          format="min"
          value={withHours ? rest : minutes}
          // Con horas, pasar de 55 a 60 suma una hora y bajar de 0 resta una.
          min={withHours ? (hours > 0 ? -55 : limits.min) : limits.min}
          max={withHours ? 60 : limits.max}
          step={withHours ? 5 : 1}
          onChange={(value) => set(withHours ? hours * 60 + value : value)}
        />
      </div>
    </section>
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
  const idle = pomodoro.status === 'idle';
  const phaseLabel = running ? PHASES[pomodoro.phase].verb : pomodoro.status === 'paused' ? 'En pausa' : PHASES[pomodoro.phase].label;
  const roundDots = (
    <span className="pomodoro-rounds" aria-label={`Sesión ${Math.min(doneInCycle + 1, rounds)} de ${rounds}`}>
      {Array.from({ length: rounds }, (_, index) => (
        <i key={index} className={index < doneInCycle ? 'is-done' : index === doneInCycle && pomodoro.phase === 'focus' ? 'is-current' : undefined} />
      ))}
    </span>
  );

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

      <div className="pomodoro-stage" data-phase={pomodoro.phase} data-status={pomodoro.status} data-scene={config.scene}>
        <span className="pomodoro-aura" aria-hidden="true" />
        {config.scene === 'ring' ? (
          <PomodoroRing pomodoro={pomodoro} size={248} stroke={14}>
            <span className="pomodoro-phase-label">{phaseLabel}</span>
            {roundDots}
          </PomodoroRing>
        ) : (
          <FocusScene key={config.scene} pomodoro={pomodoro} scene={config.scene} label={phaseLabel}>
            {roundDots}
          </FocusScene>
        )}
        <Burst burstKey={pomodoro.celebration?.at} />
      </div>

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

      {idle ? (
        <DurationPicker
          phase={pomodoro.phase}
          minutes={phaseMinutes(pomodoro.phase, config)}
          onChange={(value) => patch({ [PHASE_LIMITS[pomodoro.phase].key]: value })}
        />
      ) : (
        <div className="pomodoro-extend" data-phase={pomodoro.phase}>
          <span>¿Necesitas más tiempo?</span>
          <div role="group" aria-label="Añadir tiempo a esta sesión">
            {[1, 5, 15, 30].map((minutes) => (
              <button key={minutes} type="button" onClick={() => pomodoro.addTime(minutes)}>+{minutes} min</button>
            ))}
          </div>
          {pomodoro.phase === 'focus' ? (
            <button type="button" className="pomodoro-finish" onClick={pomodoro.finish}>
              <Icon name="check" size={14} /> Terminar y guardar lo hecho
            </button>
          ) : null}
        </div>
      )}

      <div className="pomodoro-scenes" role="radiogroup" aria-label="Animación del progreso">
        {SCENES.map((scene) => (
          <button
            key={scene.id}
            type="button"
            role="radio"
            aria-checked={config.scene === scene.id}
            className={config.scene === scene.id ? 'is-active' : undefined}
            onClick={() => patch({ scene: scene.id })}
            title={scene.label}
          >
            <span aria-hidden="true">{scene.emoji}</span>
            <small>{scene.label}</small>
          </button>
        ))}
      </div>

      {currentTask ? (
        <p className="pomodoro-focus-task" data-phase={pomodoro.phase}>
          <Icon name="target" size={14} /> {currentTask.title}
        </p>
      ) : null}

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
        <summary><Icon name="settings" size={14} /> Descansos y ciclo</summary>
        <div className="pomodoro-settings-grid">
          <NumberSetting label="Descanso (min)" value={config.breakMinutes} min={PHASE_LIMITS.short.min} max={PHASE_LIMITS.short.max} onChange={(value) => patch({ breakMinutes: value })} />
          <NumberSetting label="Descanso largo (min)" value={config.longBreakMinutes} min={PHASE_LIMITS.long.min} max={PHASE_LIMITS.long.max} onChange={(value) => patch({ longBreakMinutes: value })} />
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
