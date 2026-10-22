import { useEffect, useId, useRef } from 'react';

import { formatClock, formatMinutes } from '../../lib/pomodoro';
import { remainingNow } from '../../state/usePomodoro';

/**
 * Escenas animadas del modo enfoque: el dibujo avanza con el tiempo consumido
 * de la sesión (0 → 1). Un requestAnimationFrame mueve directamente el SVG; los
 * detalles vivos (llama, nubes, arena cayendo) son animaciones CSS que solo
 * corren mientras el temporizador está en marcha.
 */

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const easeOut = (value) => 1 - (1 - value) ** 3;

/* ------------------------------------------------------------- cohete */

function RocketScene({ uid }) {
  return (
    <>
      <defs>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="scene-sky-top" />
          <stop offset="1" className="scene-sky-bottom" />
        </linearGradient>
        <linearGradient id={`flame-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff4c2" />
          <stop offset=".45" stopColor="#ffb347" />
          <stop offset="1" stopColor="#ff6b3d" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="240" height="200" fill={`url(#sky-${uid})`} />
      <rect data-k="space" className="scene-space" width="240" height="200" opacity="0" />
      <g data-k="stars" className="scene-stars" opacity="0">
        {[[24, 30], [58, 74], [92, 22], [150, 58], [206, 96], [38, 132], [178, 24], [214, 150], [70, 170], [128, 14]].map(([x, y], index) => (
          <circle key={index} cx={x} cy={y} r={index % 3 ? 1.2 : 1.9} style={{ animationDelay: `${index * 0.37}s` }} />
        ))}
      </g>
      <g data-k="moon">
        <circle className="scene-moon" cx="188" cy="-46" r="22" />
        <circle className="scene-moon-crater" cx="180" cy="-52" r="4.5" />
        <circle className="scene-moon-crater" cx="195" cy="-38" r="3" />
      </g>
      <g data-k="clouds">
        <g className="scene-cloud"><ellipse cx="54" cy="70" rx="26" ry="9" /><ellipse cx="66" cy="63" rx="15" ry="10" /></g>
        <g className="scene-cloud"><ellipse cx="186" cy="-30" rx="30" ry="10" /><ellipse cx="174" cy="-38" rx="16" ry="11" /></g>
        <g className="scene-cloud"><ellipse cx="48" cy="-150" rx="24" ry="8" /><ellipse cx="58" cy="-156" rx="13" ry="9" /></g>
        <g className="scene-cloud"><ellipse cx="196" cy="-250" rx="22" ry="8" /></g>
      </g>
      <g className="scene-speed" aria-hidden="true">
        {[[40, 0], [88, 0.5], [170, 0.25], [206, 0.75]].map(([x, delay]) => (
          <line key={x} x1={x} x2={x} y1="-20" y2="10" style={{ animationDelay: `${delay}s` }} />
        ))}
      </g>
      <g data-k="ground">
        <path className="scene-hill" d="M0 174 Q50 158 104 170 T240 164 V200 H0Z" />
        <rect className="scene-pad" x="98" y="164" width="44" height="6" rx="2" />
        <g className="scene-tower">
          <rect x="148" y="104" width="6" height="62" />
          <path d="M148 116h6M148 130h6M148 144h6M148 158h6M138 112h16" />
        </g>
      </g>
      <g data-k="rocket">
        <g className="scene-rocket">
          <path className="scene-flame" d="M112 164 Q120 198 128 164 Z" fill={`url(#flame-${uid})`} />
          <path className="scene-fin" d="M108 140 L96 162 L108 158 Z M132 140 L144 162 L132 158 Z" />
          <path className="scene-rocket-body" d="M120 98 C134 112 136 134 133 160 L107 160 C104 134 106 112 120 98 Z" />
          <path className="scene-fin" d="M120 98 C127 104 131 111 133 118 L107 118 C109 111 113 104 120 98 Z" />
          <circle className="scene-window" cx="120" cy="134" r="6.5" />
          <rect className="scene-nozzle" x="112" y="159" width="16" height="5" rx="1.5" />
        </g>
      </g>
    </>
  );
}

const paintRocket = (nodes, p) => {
  const lift = easeOut(clamp01(p * 4));
  nodes.space?.setAttribute('opacity', String(clamp01((p - 0.15) / 0.85) * 0.92));
  nodes.stars?.setAttribute('opacity', String(clamp01((p - 0.35) * 2.5)));
  nodes.moon?.setAttribute('transform', `translate(0 ${p * 88})`);
  nodes.clouds?.setAttribute('transform', `translate(0 ${p * 330})`);
  nodes.ground?.setAttribute('transform', `translate(0 ${lift * 90})`);
  nodes.rocket?.setAttribute('transform', `translate(0 ${-lift * 52})`);
};

/* -------------------------------------------------------------- avión */

const ROUTE = 'M26 166 L78 166 C112 166 128 150 148 118 C166 88 186 58 222 40';

function PlaneScene({ uid }) {
  return (
    <>
      <defs>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="scene-sky-top" />
          <stop offset="1" className="scene-sky-bottom" />
        </linearGradient>
      </defs>
      <rect width="240" height="200" fill={`url(#sky-${uid})`} />
      <circle className="scene-sun" cx="102" cy="32" r="13" />
      <g className="scene-drift">
        <g className="scene-cloud"><ellipse cx="50" cy="52" rx="24" ry="8" /><ellipse cx="60" cy="46" rx="13" ry="9" /></g>
        <g className="scene-cloud"><ellipse cx="140" cy="84" rx="28" ry="9" /><ellipse cx="128" cy="77" rx="15" ry="10" /></g>
        {/* Copias desplazadas 260 px: el bucle de deriva no tiene saltos. */}
        <g className="scene-cloud"><ellipse cx="310" cy="52" rx="24" ry="8" /><ellipse cx="320" cy="46" rx="13" ry="9" /></g>
        <g className="scene-cloud"><ellipse cx="400" cy="84" rx="28" ry="9" /><ellipse cx="388" cy="77" rx="15" ry="10" /></g>
      </g>
      <path className="scene-hill" d="M0 176 Q70 164 130 172 T240 168 V200 H0Z" />
      <rect className="scene-runway" x="0" y="168" width="140" height="10" rx="2" />
      <path className="scene-runway-line" d="M8 173 H134" />
      <path className="scene-route" d={ROUTE} />
      <path data-k="trail" className="scene-trail" d={ROUTE} pathLength="1" strokeDasharray="1" strokeDashoffset="1" />
      <path data-k="route" d={ROUTE} fill="none" stroke="none" />
      <g className="scene-destination">
        <circle cx="222" cy="40" r="4.5" />
        <circle cx="222" cy="40" r="9" />
      </g>
      <g data-k="plane" transform="translate(26 160)">
        <g className="scene-plane">
          <path className="scene-wing-back" d="M-3 -2 L-10 -14 L-4.5 -14 L6 -2 Z" />
          <path className="scene-plane-tail" d="M-12 -3 L-17.5 -12 L-13 -12 L-7 -3 Z" />
          <path className="scene-plane-body" d="M-17 -1 Q-17 -4.5 -12 -4.5 L10 -4 Q18 -3 19 0 Q18 3 10 3.5 L-12 3.5 Q-17 3.5 -17 -1 Z" />
          <path className="scene-plane-stripe" d="M-13 0.5 H12" />
          <path className="scene-wing-front" d="M-3 1.5 L-11 14 L-5 14 L7 1.5 Z" />
        </g>
      </g>
    </>
  );
}

const paintPlane = (nodes, p, cache) => {
  const path = nodes.route;
  if (!path?.getTotalLength) return;
  cache.length = cache.length ?? path.getTotalLength();
  const at = p * cache.length;
  const point = path.getPointAtLength(at);
  const ahead = path.getPointAtLength(Math.min(cache.length, at + 2));
  const behind = path.getPointAtLength(Math.max(0, at - 2));
  const angle = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI;
  // Rueda por la pista (apoyado en ella) y luego despega siguiendo la ruta.
  nodes.plane?.setAttribute('transform', `translate(${point.x} ${point.y - 6}) rotate(${angle})`);
  nodes.trail?.setAttribute('stroke-dashoffset', String(1 - p));
};

/* ------------------------------------------------------------ manzana */

// Mordiscos en orden: [x, y, radio máximo]. Los dos últimos dejan solo el corazón.
const BITES = [
  [176, 84, 26], [62, 112, 26], [180, 128, 28], [66, 78, 28],
  [170, 162, 28], [70, 156, 30], [190, 112, 61], [50, 112, 61],
];
const APPLE = 'M120 72 C100 58 62 62 62 104 C62 140 88 172 108 170 C114 169 117 166 120 166 C123 166 126 169 132 170 C152 172 178 140 178 104 C178 62 140 58 120 72 Z';

function AppleScene({ uid }) {
  const biteCircles = (prefix) => BITES.map(([x, y], index) => (
    <circle key={index} data-k={`${prefix}${index}`} cx={x} cy={y} r="0" fill="black" />
  ));
  return (
    <>
      <defs>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="scene-sky-top" />
          <stop offset="1" className="scene-sky-bottom" />
        </linearGradient>
        <radialGradient id={`skin-${uid}`} cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#ff8a7a" />
          <stop offset=".55" stopColor="#e2483c" />
          <stop offset="1" stopColor="#b8322b" />
        </radialGradient>
        <mask id={`flesh-${uid}`} maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="200">
          <rect width="240" height="200" fill="white" />
          {biteCircles('f')}
        </mask>
        <mask id={`skin-mask-${uid}`} maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="200">
          <rect width="240" height="200" fill="white" />
          {biteCircles('s')}
        </mask>
      </defs>
      <rect width="240" height="200" fill={`url(#sky-${uid})`} />
      <ellipse className="scene-shadow" cx="120" cy="180" rx="50" ry="6" />
      <g className="scene-apple">
        <path className="scene-stem" d="M120 74 Q121 60 127 50" />
        <path className="scene-leaf" d="M125 60 Q140 44 158 50 Q142 66 125 60 Z" />
        <path className="scene-flesh" d={APPLE} mask={`url(#flesh-${uid})`} />
        <g data-k="seeds" opacity="0">
          <ellipse className="scene-seed" cx="115" cy="116" rx="2.6" ry="4.4" transform="rotate(-14 115 116)" />
          <ellipse className="scene-seed" cx="125" cy="116" rx="2.6" ry="4.4" transform="rotate(14 125 116)" />
        </g>
        <path d={APPLE} fill={`url(#skin-${uid})`} mask={`url(#skin-mask-${uid})`} />
        <path className="scene-apple-shine" d="M84 92 Q88 80 100 76" />
      </g>
      <g data-k="crumbs" className="scene-crumbs">
        {[[-10, -6], [8, -10], [12, 6], [-6, 10], [0, -14]].map(([x, y], index) => (
          <circle key={index} r="2.2" style={{ '--dx': `${x}px`, '--dy': `${y}px` }} />
        ))}
      </g>
    </>
  );
}

const paintApple = (nodes, p, cache, running) => {
  const step = 1 / BITES.length;
  BITES.forEach(([, , max], index) => {
    const r = max * easeOut(clamp01((p - index * step) / step));
    nodes[`f${index}`]?.setAttribute('r', r.toFixed(2));
    // La piel se recorta un poco más: queda un borde de pulpa en cada mordisco.
    nodes[`s${index}`]?.setAttribute('r', r > 0.5 ? (r + 4).toFixed(2) : '0');
  });
  nodes.seeds?.setAttribute('opacity', String(clamp01((p - 0.7) * 4)));
  const bite = Math.min(BITES.length - 1, Math.floor(p * BITES.length));
  if (cache.bite !== undefined && bite > cache.bite && running && nodes.crumbs) {
    const [x, y] = BITES[bite];
    nodes.crumbs.setAttribute('transform', `translate(${x} ${y})`);
    nodes.crumbs.classList.remove('is-crunching');
    void nodes.crumbs.getBBox?.();
    nodes.crumbs.classList.add('is-crunching');
  }
  cache.bite = bite;
};

/* ----------------------------------------------------- reloj de arena */

const GLASS = 'M84 30 H156 C156 68 130 86 124 100 C130 114 156 132 156 170 H84 C84 132 110 114 116 100 C110 86 84 68 84 30 Z';

function HourglassScene({ uid }) {
  return (
    <>
      <defs>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="scene-sky-top" />
          <stop offset="1" className="scene-sky-bottom" />
        </linearGradient>
        <clipPath id={`glass-${uid}`}><path d={GLASS} /></clipPath>
      </defs>
      <rect width="240" height="200" fill={`url(#sky-${uid})`} />
      <path className="scene-glass" d={GLASS} />
      <g clipPath={`url(#glass-${uid})`}>
        <rect data-k="top" className="scene-sand" x="80" y="40" width="80" height="60" />
        <line className="scene-stream" x1="120" x2="120" y1="98" y2="170" />
        <rect data-k="bottom" className="scene-sand" x="80" y="170" width="80" height="0" />
      </g>
      <path className="scene-glass-shine" d="M94 40 C96 62 106 78 112 88" />
      <rect className="scene-frame" x="74" y="20" width="92" height="10" rx="4" />
      <rect className="scene-frame" x="74" y="170" width="92" height="10" rx="4" />
      <path className="scene-frame-post" d="M80 30 V170 M160 30 V170" />
    </>
  );
}

const paintHourglass = (nodes, p) => {
  // La arena de arriba baja hacia el cuello y se acumula abajo.
  nodes.top?.setAttribute('y', String(40 + 60 * p));
  nodes.top?.setAttribute('height', String(60 * (1 - p)));
  nodes.bottom?.setAttribute('y', String(170 - 58 * p));
  nodes.bottom?.setAttribute('height', String(58 * p));
};

/* ------------------------------------------------------------ escena */

const SCENES = {
  rocket: { Art: RocketScene, paint: paintRocket },
  plane: { Art: PlaneScene, paint: paintPlane },
  apple: { Art: AppleScene, paint: paintApple },
  hourglass: { Art: HourglassScene, paint: paintHourglass },
};

function FocusScene({ pomodoro, scene, label, children }) {
  const uid = useId().replace(/:/g, '');
  const svgRef = useRef(null);
  const timeRef = useRef(null);
  const elapsedRef = useRef(null);
  const { Art, paint } = SCENES[scene] ?? SCENES.rocket;

  useEffect(() => {
    const nodes = {};
    svgRef.current?.querySelectorAll('[data-k]').forEach((node) => { nodes[node.dataset.k] = node; });
    const cache = {};
    const running = pomodoro.status === 'running';
    let frame = null;
    let lastP = -1;
    let lastTime = '';
    let lastElapsed = '';

    const tick = () => {
      const remaining = remainingNow(pomodoro);
      const total = pomodoro.totalMs || 1;
      const p = clamp01(1 - remaining / total);
      // Solo se toca el DOM si el cambio es visible.
      if (Math.abs(p - lastP) > 0.0002) {
        paint(nodes, p, cache, running);
        lastP = p;
      }
      const time = formatClock(remaining);
      if (timeRef.current && time !== lastTime) {
        timeRef.current.textContent = time;
        lastTime = time;
      }
      const totalMinutes = Math.round(total / 60000);
      const elapsed = pomodoro.status === 'idle'
        ? `Sesión de ${formatMinutes(totalMinutes)}`
        : `${formatMinutes(Math.floor((total - remaining) / 60000))} de ${formatMinutes(totalMinutes)} · ${Math.floor(p * 100)} %`;
      if (elapsedRef.current && elapsed !== lastElapsed) {
        elapsedRef.current.textContent = elapsed;
        lastElapsed = elapsed;
      }
      if (running) frame = requestAnimationFrame(tick);
    };

    tick();
    return () => {
      if (frame) cancelAnimationFrame(frame);
    };
  }, [paint, pomodoro, scene]);

  return (
    <div className="focus-scene" data-scene={scene} data-phase={pomodoro.phase} data-status={pomodoro.status}>
      <div className="focus-scene-window">
        <svg ref={svgRef} viewBox="0 0 240 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <Art uid={uid} />
        </svg>
        {label ? <span className="focus-scene-label">{label}</span> : null}
      </div>
      <div className="focus-scene-readout">
        <span ref={timeRef} className="pomodoro-time" role="timer" aria-live="off">{formatClock(remainingNow(pomodoro))}</span>
        <span ref={elapsedRef} className="focus-scene-elapsed" />
        {children}
      </div>
    </div>
  );
}

export default FocusScene;
