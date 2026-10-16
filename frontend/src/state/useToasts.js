/**
 * Avisos efímeros con acción opcional (por ejemplo, deshacer un borrado).
 *
 * notify({ message, tone = 'info' | 'success' | 'warning' | 'error',
 *          action = { label, onClick }, duration })
 *   - duración por defecto: 5 s (8 s para errores); `Infinity`/0 = persistente.
 *   - máximo 4 avisos visibles; devuelve el id.
 * pause(id) / resume(id): detienen y reanudan la cuenta atrás (hover/foco).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { createId } from '../lib/utils';

const DEFAULT_DURATION = 5000;
const ERROR_DURATION = 8000;
const MAX_TOASTS = 4;

export function useToasts() {
  const [toasts, setToasts] = useState([]);
  // id -> { timeout, remaining, startedAt }
  const timersRef = useRef(new Map());

  const clearTimer = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer.timeout);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback((id) => {
    clearTimer(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, [clearTimer]);

  const schedule = useCallback((id, remaining) => {
    if (!Number.isFinite(remaining) || remaining <= 0) return;
    timersRef.current.set(id, {
      remaining,
      startedAt: Date.now(),
      timeout: setTimeout(() => dismiss(id), remaining),
    });
  }, [dismiss]);

  const notify = useCallback(
    ({ message, tone = 'info', action = null, duration }) => {
      const id = createId('toast');
      const ms = duration ?? (tone === 'error' ? ERROR_DURATION : DEFAULT_DURATION);
      setToasts((current) => {
        const kept = current.slice(-(MAX_TOASTS - 1));
        current
          .filter((toast) => !kept.includes(toast))
          .forEach((toast) => clearTimer(toast.id));
        return [...kept, { id, message, tone, action, duration: ms }];
      });
      schedule(id, ms);
      return id;
    },
    [clearTimer, schedule],
  );

  const pause = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (!timer || timer.paused) return;
    clearTimeout(timer.timeout);
    timersRef.current.set(id, {
      ...timer,
      paused: true,
      remaining: Math.max(1000, timer.remaining - (Date.now() - timer.startedAt)),
    });
  }, []);

  const resume = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (!timer || !timer.paused) return;
    schedule(id, timer.remaining);
  }, [schedule]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer.timeout));
      timers.clear();
    };
  }, []);

  return useMemo(
    () => ({ toasts, notify, dismiss, pause, resume }),
    [toasts, notify, dismiss, pause, resume],
  );
}
