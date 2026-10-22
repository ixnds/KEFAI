/**
 * Temporizador Pomodoro basado en la hora de fin (`endsAt`), así sigue siendo
 * exacto con la pestaña en segundo plano o tras recargar. El estado vive en
 * este dispositivo; el historial de sesiones se guarda en el documento.
 *
 * El hook solo cambia de estado en las transiciones (iniciar, pausar, fin de
 * fase): la cuenta atrás visible la animan los componentes con su propio
 * requestAnimationFrame, sin volver a pintar toda la app.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { PHASES, nextPhase, phaseDurationMs, pomodoroConfig } from '../lib/pomodoro';

const STORAGE_KEY = 'kefai:pomodoro';

const readStored = () => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!raw || !PHASES[raw.phase]) return null;
    return raw;
  } catch {
    return null;
  }
};

const writeStored = (state) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Sin almacenamiento el temporizador sigue funcionando en esta sesión.
  }
};

/* ---------------------------------------------------------------- sonido */

let audioContext = null;

/** Debe llamarse dentro de un gesto del usuario (iOS solo permite audio así). */
const unlockAudio = () => {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    audioContext = audioContext ?? new Context();
    if (audioContext.state === 'suspended') audioContext.resume();
  } catch {
    audioContext = null;
  }
};

/** Campanita suave de tres notas generada al vuelo (sin archivos de audio). */
const playChime = (phase) => {
  if (!audioContext) return;
  const notes = phase === 'focus' ? [523.25, 659.25, 783.99] : [783.99, 659.25, 523.25];
  const start = audioContext.currentTime + 0.02;
  notes.forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    const at = start + index * 0.16;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.18, at + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(at);
    oscillator.stop(at + 1);
  });
};

const notify = async (title, body) => {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
    const registration = await navigator.serviceWorker?.getRegistration?.();
    if (registration?.showNotification) {
      registration.showNotification(title, { body, icon: '/pwa-192x192.png', tag: 'kefai-pomodoro' });
    } else {
      new Notification(title, { body, icon: '/pwa-192x192.png', tag: 'kefai-pomodoro' });
    }
  } catch {
    // Las notificaciones son opcionales.
  }
};

const askNotificationPermission = () => {
  try {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  } catch {
    // Algunos navegadores (iOS fuera de la app instalada) no lo permiten.
  }
};

/* ------------------------------------------------------------------ hook */

// `durationMs` es la duración de la fase en curso: se fija al prepararla y solo
// cambia al añadir tiempo, así el progreso no salta si se editan los ajustes.
const idleState = (phase, config, completedFocus = 0, taskId = null) => ({
  phase,
  status: 'idle',
  endsAt: null,
  remainingMs: phaseDurationMs(phase, config),
  durationMs: phaseDurationMs(phase, config),
  completedFocus,
  taskId,
});

/** Máximo que puede durar una fase sumando tiempo extra: 8 horas. */
const MAX_DURATION_MS = 8 * 60 * 60 * 1000;

export function usePomodoro({ settings, onFocusComplete }) {
  const config = useMemo(() => pomodoroConfig(settings), [settings]);
  const [state, setState] = useState(() => readStored() ?? idleState('focus', config));
  const [celebration, setCelebration] = useState(null);
  const configRef = useRef(config);
  configRef.current = config;
  const onFocusCompleteRef = useRef(onFocusComplete);
  onFocusCompleteRef.current = onFocusComplete;

  useEffect(() => writeStored(state), [state]);

  // Si cambian las duraciones con el temporizador detenido, la fase actual se ajusta.
  useEffect(() => {
    setState((current) => (current.status === 'idle'
      ? { ...current, remainingMs: phaseDurationMs(current.phase, config), durationMs: phaseDurationMs(current.phase, config) }
      : current));
  }, [config]);

  const stateRef = useRef(state);
  stateRef.current = state;

  // Los efectos (historial, sonido, aviso) se ejecutan aquí una sola vez, nunca
  // dentro de un actualizador de setState (React puede repetirlos).
  // `early`: el usuario termina antes de tiempo y se guarda lo ya hecho.
  const complete = useCallback((early = false) => {
    const current = stateRef.current;
    if (current.status !== 'running' && !early) return;
    const totalMs = current.durationMs ?? phaseDurationMs(current.phase, configRef.current);
    const doneMs = early ? totalMs - remainingNow(current) : totalMs;
    const cfg = configRef.current;
    const finished = current.phase;
    const completedFocus = finished === 'focus' ? current.completedFocus + 1 : current.completedFocus;
    const phase = nextPhase(finished, completedFocus, cfg);
    // Tras un enfoque el descanso puede empezar solo; tras un descanso se espera al usuario.
    const autoStart = finished === 'focus' && cfg.autoStartBreaks && !early;
    const duration = phaseDurationMs(phase, cfg);
    const next = {
      ...current,
      phase,
      completedFocus: phase === 'focus' && finished === 'long' ? 0 : completedFocus,
      status: autoStart ? 'running' : 'idle',
      endsAt: autoStart ? Date.now() + duration : null,
      remainingMs: duration,
      durationMs: duration,
    };
    stateRef.current = next;
    setState(next);

    if (finished === 'focus') {
      onFocusCompleteRef.current?.({ minutes: Math.max(1, Math.round(doneMs / 60000)), taskId: current.taskId });
    }
    if (cfg.sound && !early) playChime(finished);
    notify(
      finished === 'focus' ? '¡Sesión completada!' : 'Descanso terminado',
      finished === 'focus' ? `Tómate un ${PHASES[phase].label.toLowerCase()}.` : 'Vuelve a tu sesión de enfoque.',
    );
    setCelebration({ phase: finished, at: Date.now() });
  }, []);

  // Un único temporizador hasta el final de la fase; al volver a la pestaña se revisa.
  useEffect(() => {
    if (state.status !== 'running' || !state.endsAt) return undefined;
    const check = () => {
      if (Date.now() >= state.endsAt) complete();
    };
    const timer = window.setTimeout(check, Math.max(0, state.endsAt - Date.now()) + 30);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [complete, state.endsAt, state.status]);

  const start = useCallback(() => {
    unlockAudio();
    askNotificationPermission();
    setState((current) => {
      if (current.status === 'running') return current;
      return { ...current, status: 'running', endsAt: Date.now() + current.remainingMs };
    });
  }, []);

  const pause = useCallback(() => {
    setState((current) => (current.status === 'running'
      ? { ...current, status: 'paused', endsAt: null, remainingMs: Math.max(0, current.endsAt - Date.now()) }
      : current));
  }, []);

  const toggle = useCallback(() => {
    if (state.status === 'running') pause();
    else start();
  }, [pause, start, state.status]);

  const reset = useCallback(() => {
    setState((current) => idleState(current.phase, configRef.current, current.completedFocus, current.taskId));
  }, []);

  /** Termina el enfoque ahora y guarda el tiempo ya hecho; con menos de 1 minuto solo reinicia. */
  const finish = useCallback(() => {
    const current = stateRef.current;
    if (current.phase !== 'focus' || current.status === 'idle') return;
    const totalMs = current.durationMs ?? phaseDurationMs(current.phase, configRef.current);
    if (totalMs - remainingNow(current) < 60000) {
      setState(idleState(current.phase, configRef.current, current.completedFocus, current.taskId));
      return;
    }
    complete(true);
  }, [complete]);

  /** Suma minutos a la fase en curso (sigue corriendo o en pausa). */
  const addTime = useCallback((minutes) => {
    const extra = minutes * 60000;
    setState((current) => {
      const total = current.durationMs ?? phaseDurationMs(current.phase, configRef.current);
      if (total + extra > MAX_DURATION_MS) return current;
      if (current.status === 'running') return { ...current, endsAt: current.endsAt + extra, durationMs: total + extra };
      return { ...current, remainingMs: current.remainingMs + extra, durationMs: total + extra };
    });
  }, []);

  /** Salta a la siguiente fase sin contarla como completada. */
  const skip = useCallback(() => {
    setState((current) => {
      const cfg = configRef.current;
      const completedFocus = current.phase === 'focus' ? current.completedFocus : current.completedFocus;
      const phase = current.phase === 'focus'
        ? nextPhase('focus', completedFocus + 1, cfg)
        : 'focus';
      return idleState(phase, cfg, phase === 'focus' && current.phase === 'long' ? 0 : completedFocus, current.taskId);
    });
  }, []);

  const selectPhase = useCallback((phase) => {
    if (!PHASES[phase]) return;
    setState((current) => idleState(phase, configRef.current, current.completedFocus, current.taskId));
  }, []);

  const setTaskId = useCallback((taskId) => {
    setState((current) => ({ ...current, taskId: taskId || null }));
  }, []);

  const totalMs = state.durationMs ?? phaseDurationMs(state.phase, config);

  return useMemo(() => ({
    ...state,
    totalMs,
    config,
    celebration,
    active: state.status !== 'idle',
    round: (state.completedFocus % config.roundsBeforeLongBreak) + (state.phase === 'focus' ? 1 : 0),
    start,
    pause,
    toggle,
    reset,
    skip,
    finish,
    addTime,
    selectPhase,
    setTaskId,
  }), [addTime, celebration, config, finish, pause, reset, selectPhase, setTaskId, skip, start, state, toggle, totalMs]);
}

/** Milisegundos restantes en este instante. */
export const remainingNow = (pomodoro) => (pomodoro.status === 'running' && pomodoro.endsAt
  ? Math.max(0, pomodoro.endsAt - Date.now())
  : pomodoro.remainingMs);

export default usePomodoro;
