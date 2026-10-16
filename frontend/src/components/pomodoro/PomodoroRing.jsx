import { useEffect, useId, useRef } from 'react';

import { formatClock } from '../../lib/pomodoro';
import { remainingNow } from '../../state/usePomodoro';

/**
 * Anillo de progreso del Pomodoro. Mientras corre, un requestAnimationFrame
 * actualiza directamente el SVG (arco, punto luminoso y cifra): la animación
 * es continua sin volver a renderizar React en cada fotograma.
 */
function PomodoroRing({ pomodoro, size = 240, stroke = 14, children, showTime = true, className = '' }) {
  const gradientId = useId().replace(/:/g, '');
  const arcRef = useRef(null);
  const dotRef = useRef(null);
  const timeRef = useRef(null);
  const radius = (size - stroke) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;

  useEffect(() => {
    let frame = null;
    let timer = null;
    let lastText = '';
    // El anillo grande se anima a 60 fps; el mini (cápsula) basta con 1 vez por segundo.
    const smooth = size >= 80;

    const paint = () => {
      const remaining = remainingNow(pomodoro);
      const fraction = pomodoro.totalMs ? Math.min(1, Math.max(0, remaining / pomodoro.totalMs)) : 0;
      if (arcRef.current) {
        arcRef.current.style.strokeDashoffset = String(circumference * (1 - fraction));
      }
      if (dotRef.current) {
        // El arco empieza arriba (−90°) y avanza en sentido horario.
        const angle = -Math.PI / 2 + fraction * Math.PI * 2;
        dotRef.current.setAttribute('cx', String(center + radius * Math.cos(angle)));
        dotRef.current.setAttribute('cy', String(center + radius * Math.sin(angle)));
        dotRef.current.style.opacity = fraction > 0.002 ? '1' : '0';
      }
      const text = formatClock(remaining);
      if (timeRef.current && text !== lastText) {
        timeRef.current.textContent = text;
        lastText = text;
      }
      if (pomodoro.status !== 'running') return;
      if (smooth) frame = requestAnimationFrame(paint);
      else timer = window.setTimeout(paint, 1000);
    };

    paint();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      if (timer) window.clearTimeout(timer);
    };
  }, [center, circumference, pomodoro, radius, size]);

  return (
    <div
      className={`pomodoro-ring ${className}`.trim()}
      data-phase={pomodoro.phase}
      data-status={pomodoro.status}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={`ring-${gradientId}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="pomodoro-stop-a" />
            <stop offset=".55" className="pomodoro-stop-b" />
            <stop offset="1" className="pomodoro-stop-c" />
          </linearGradient>
        </defs>
        <circle className="pomodoro-track" cx={center} cy={center} r={radius} strokeWidth={stroke} fill="none" />
        <circle
          ref={arcRef}
          className="pomodoro-arc"
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          stroke={`url(#ring-${gradientId})`}
          strokeLinecap="round"
          strokeDasharray={circumference}
          transform={`rotate(-90 ${center} ${center})`}
        />
        <circle ref={dotRef} className="pomodoro-dot" r={stroke * 0.42} cx={center} cy={stroke / 2} />
      </svg>
      <div className="pomodoro-ring-center">
        {showTime ? (
          <span ref={timeRef} className="pomodoro-time" role="timer" aria-live="off">
            {formatClock(remainingNow(pomodoro))}
          </span>
        ) : null}
        {children}
      </div>
    </div>
  );
}

export default PomodoroRing;
