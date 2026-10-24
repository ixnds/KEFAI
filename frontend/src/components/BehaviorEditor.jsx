/**
 * Editor del comportamiento de una categoría (inspector).
 *
 * Dos caminos al mismo resultado: escribirlo con tus palabras («que se
 * reinicien todos los domingos después de las 12») o elegirlo con opciones
 * visuales. Debajo, un resumen vivo: próximo reinicio, avance, racha e
 * historial de los últimos periodos.
 */

import { useEffect, useMemo, useState } from 'react';

import Icon from './Icon';
import {
  BEHAVIOR_EXAMPLES,
  BEHAVIOR_MAP,
  BEHAVIOR_MODES,
  WEEKDAYS,
  behaviorSummary,
  describeBehavior,
  formatTime,
  isPeriodic,
  isResettable,
  normalizeBehavior,
  parseBehavior,
  periodNoun,
  thisPeriodLabel,
} from '../lib/behavior';
import { aisleEmoji, missingAisles } from '../lib/shopping';

const FIRST_PERIOD = {
  daily: 'tu primer día',
  weekly: 'tu primera semana',
  monthly: 'tu primer mes',
  checklist: 'tu primera ronda',
};

const goalText = (behavior) => (behavior.goal ? ` Meta: al menos ${behavior.goal}.` : '');

function TimeField({ behavior, onChange }) {
  return (
    <label className="behavior-field">
      <span>Hora</span>
      <input
        type="time"
        value={formatTime(behavior)}
        onChange={(event) => {
          const [hour, minute] = event.target.value.split(':').map(Number);
          if (Number.isFinite(hour) && Number.isFinite(minute)) onChange({ hour, minute });
        }}
      />
    </label>
  );
}

function BehaviorEditor({ section, tasks, aisles = [], onChange, onResetNow, onAddAisle, onOpenShopping }) {
  const behavior = normalizeBehavior(section.behavior);
  const summary = useMemo(() => behaviorSummary(section, tasks, new Date()), [section, tasks]);
  const [text, setText] = useState(behavior.note);
  useEffect(() => setText(normalizeBehavior(section.behavior).note), [section.id, section.behavior]);

  const typed = text.trim();
  const parsed = useMemo(
    () => (typed && typed !== behavior.note ? parseBehavior(typed, behavior) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [typed, section.behavior],
  );
  const set = (patch) => onChange({ ...behavior, ...patch });
  const periodic = isPeriodic(behavior);
  // Meta: «todas» o «al menos N». Subir hasta el total vuelve a «todas».
  const goalValue = behavior.goal ?? summary.total;
  const stepGoal = (delta) => {
    const next = Math.min(99, Math.max(1, goalValue + delta));
    set({ goal: summary.total && next >= summary.total ? null : next });
  };

  return (
    <section className="behavior-editor" data-mode={behavior.mode} id={`behavior-${section.id}`} aria-label="Comportamiento">
      <div className="behavior-heading">
        <span>Comportamiento</span>
        <small>¿Cómo deben vivir estas tareas en el tiempo?</small>
      </div>

      <div className="behavior-ask">
        <label htmlFor={`behavior-text-${section.id}`}>
          <Icon name="sparkle" size={13} /> Descríbelo con tus palabras
        </label>
        <textarea
          id={`behavior-text-${section.id}`}
          rows={2}
          value={text}
          placeholder={`Ej.: ${BEHAVIOR_EXAMPLES[0]}`}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && parsed) {
              event.preventDefault();
              onChange(parsed);
            }
          }}
        />
        {parsed ? (
          <div className="behavior-parsed" role="status">
            <span>
              <strong>{BEHAVIOR_MAP[parsed.mode].label}.</strong> {describeBehavior(parsed)}{goalText(parsed)}
            </span>
            <button type="button" onClick={() => onChange(parsed)}>
              <Icon name="check" size={13} /> Aplicar
            </button>
          </div>
        ) : typed && typed !== behavior.note ? (
          <p className="behavior-hint">
            No lo entendí del todo. Prueba con un día y una hora («cada domingo a las 12») o elige una opción abajo.
          </p>
        ) : !typed ? (
          <div className="behavior-examples" aria-label="Ejemplos">
            {BEHAVIOR_EXAMPLES.slice(1).map((example) => (
              <button key={example} type="button" onClick={() => setText(example)}>{example}</button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="behavior-modes" role="radiogroup" aria-label="Tipo de comportamiento">
        {BEHAVIOR_MODES.map((mode) => (
          <button
            key={mode.id}
            type="button"
            role="radio"
            aria-checked={behavior.mode === mode.id}
            className={behavior.mode === mode.id ? 'is-active' : undefined}
            // Un hábito diario o una meta mensual empiezan, por defecto, a medianoche.
            onClick={() => set({
              mode: mode.id,
              ...((mode.id === 'daily' || mode.id === 'monthly') && behavior.mode !== mode.id ? { hour: 0, minute: 0 } : {}),
            })}
            title={mode.description}
          >
            <span className="behavior-mode-icon"><Icon name={mode.icon} size={14} /></span>
            <strong>{mode.label}</strong>
          </button>
        ))}
      </div>

      {behavior.mode === 'weekly' ? (
        <div className="behavior-options">
          <div className="behavior-field">
            <span>Se reinicia el</span>
            <div className="behavior-days" role="radiogroup" aria-label="Día de reinicio">
              {WEEKDAYS.map((day) => (
                <button
                  key={day.value}
                  type="button"
                  role="radio"
                  aria-checked={behavior.weekday === day.value}
                  aria-label={day.name}
                  title={day.name}
                  className={behavior.weekday === day.value ? 'is-active' : undefined}
                  onClick={() => set({ weekday: day.value })}
                >
                  {day.short}
                </button>
              ))}
            </div>
          </div>
          <TimeField behavior={behavior} onChange={set} />
        </div>
      ) : null}

      {behavior.mode === 'daily' ? (
        <div className="behavior-options">
          <TimeField behavior={behavior} onChange={set} />
        </div>
      ) : null}

      {behavior.mode === 'monthly' ? (
        <div className="behavior-options">
          <label className="behavior-field">
            <span>Día del mes</span>
            <select value={behavior.dayOfMonth} onChange={(event) => set({ dayOfMonth: Number(event.target.value) })}>
              {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                <option key={day} value={day}>{day === 31 ? '31 (o el último día)' : day}</option>
              ))}
            </select>
          </label>
          <TimeField behavior={behavior} onChange={set} />
        </div>
      ) : null}

      {periodic || behavior.mode === 'checklist' ? (
        <div className="behavior-field behavior-goal">
          <span>Meta {thisPeriodLabel(behavior.mode) === 'en esta ronda' ? 'por ronda' : `por ${periodNoun(behavior.mode)}`}</span>
          <div className="behavior-goal-row">
            <button
              type="button"
              aria-pressed={!behavior.goal}
              className={!behavior.goal ? 'is-active' : undefined}
              onClick={() => set({ goal: null })}
            >
              Todas
            </button>
            <span className={`behavior-goal-stepper ${behavior.goal ? 'is-active' : ''}`}>
              <button
                type="button"
                aria-label="Bajar la meta"
                onClick={() => stepGoal(-1)}
                disabled={goalValue <= 1}
              >
                −
              </button>
              <span>{behavior.goal ? `Al menos ${behavior.goal}` : 'Al menos…'}</span>
              <button
                type="button"
                aria-label="Subir la meta"
                onClick={() => stepGoal(1)}
                disabled={!behavior.goal}
              >
                +
              </button>
            </span>
          </div>
        </div>
      ) : null}

      <div className="behavior-summary">
        <p>
          <strong>{BEHAVIOR_MAP[behavior.mode].label}.</strong> {describeBehavior(behavior)}{goalText(behavior)}
        </p>
        {periodic && summary.nextReset ? (
          <p className="behavior-next">
            <Icon name="clock" size={13} />
            Próximo reinicio: <strong>{summary.nextResetLabel}</strong> <small>({summary.nextResetRelative})</small>
          </p>
        ) : null}

        {behavior.mode === 'shopping' ? (
          <div className="behavior-shopping">
            {onOpenShopping ? (
              <button type="button" className="behavior-go" onClick={onOpenShopping}>
                <Icon name="cart" size={14} /> Ir al súper
              </button>
            ) : null}
            {missingAisles(aisles).length ? (
              <>
                <span className="behavior-field-label">
                  {aisles.length ? 'Pasillos que podrías añadir' : 'Empieza con pasillos sugeridos'}
                </span>
                <div className="behavior-examples">
                  {missingAisles(aisles).map((title) => (
                    <button key={title} type="button" onClick={() => onAddAisle?.(title)}>
                      {aisleEmoji(title)} {title}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            <p className="behavior-tip">
              Consejo: escribe la cantidad en el nombre («2 kg tomates», «leche x6») y usa «Hoy no» para
              saltarte algo sin borrarlo.
            </p>
            {summary.history.length ? (
              <p className="behavior-tip">
                Última compra: {new Date(`${summary.history[summary.history.length - 1].key}Z`).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}
                {' · '}{summary.history[summary.history.length - 1].done} productos.
              </p>
            ) : null}
          </div>
        ) : null}

        {isResettable(behavior) && behavior.mode !== 'sequence' && behavior.mode !== 'shopping' ? (
          <>
            <div className="behavior-progress">
              <span>
                <strong>{summary.done}/{summary.total}</strong> {thisPeriodLabel(behavior.mode)}
                {summary.met ? <em className="behavior-met"> · ¡meta cumplida!</em> : null}
              </span>
              {summary.streak ? (
                <span className="behavior-streak" title="Periodos seguidos cumpliendo la meta">
                  🔥 {summary.streak} {periodNoun(behavior.mode, summary.streak)}
                </span>
              ) : null}
            </div>
            {summary.history.length ? (
              <div className="behavior-history" role="img" aria-label={`Últimos ${summary.history.length} ${periodNoun(behavior.mode, 2)}`}>
                {summary.history.map((entry) => (
                  <span
                    key={entry.key}
                    className={entry.met ? 'is-met' : undefined}
                    title={`${entry.key.slice(0, 10)}: ${entry.done}/${entry.total}`}
                  >
                    <i style={{ '--h': `${entry.total ? Math.max(8, (entry.done / entry.total) * 100) : 8}%` }} />
                  </span>
                ))}
              </div>
            ) : (
              <p className="behavior-empty">El historial aparece al cerrar {FIRST_PERIOD[behavior.mode]}.</p>
            )}
          </>
        ) : null}

        {isResettable(behavior) ? (
          <button type="button" className="behavior-reset" onClick={onResetNow}>
            <Icon name="restore" size={13} />
            {behavior.mode === 'checklist'
              ? 'Empezar nueva ronda'
              : behavior.mode === 'sequence'
                ? 'Empezar la ruta de nuevo'
                : behavior.mode === 'shopping' ? 'Terminar compra' : 'Reiniciar ahora'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

export default BehaviorEditor;
