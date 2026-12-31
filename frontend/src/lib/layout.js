/**
 * Distribución automática y guías magnéticas del lienzo.
 *
 * Trabaja con las tarjetas principales ya medidas ({ id, x, y, width, height }
 * en coordenadas del mundo). Es puro: el lienzo mide, aquí se calcula y el
 * reductor aplica las posiciones (una sola entrada de deshacer).
 */

/** Separación estándar entre tarjetas: la distribución y el imán usan la misma. */
export const LAYOUT_GAP = 32;

/** Distancia (en píxeles de pantalla) a la que una guía «atrae» a la tarjeta. */
export const SNAP_DISTANCE = 9;

export const ARRANGE_MODES = [
  {
    id: 'columns',
    label: 'Columnas equilibradas',
    description: 'Cada tarjeta va a la columna más baja: alturas parejas.',
    icon: 'grid',
  },
  {
    id: 'rows',
    label: 'Cuadrícula alineada',
    description: 'Filas con el mismo borde superior, como una tabla.',
    icon: 'list',
  },
  {
    id: 'stack',
    label: 'Una columna',
    description: 'Todas una debajo de otra, en el orden de la barra lateral.',
    icon: 'layers',
  },
];

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

/** Columnas tipo «masonry»: cada tarjeta en la columna con menos altura. */
const packColumns = (cards, columns, width) => {
  const heights = Array(columns).fill(0);
  const positions = cards.map((card) => {
    let column = 0;
    for (let index = 1; index < columns; index += 1) {
      if (heights[index] < heights[column] - 0.5) column = index;
    }
    const position = { id: card.id, x: column * (width + LAYOUT_GAP), y: heights[column] };
    heights[column] += card.height + LAYOUT_GAP;
    return position;
  });
  return { positions, width: columns * width + (columns - 1) * LAYOUT_GAP, height: Math.max(...heights) - LAYOUT_GAP };
};

/** Filas alineadas: cada fila empieza bajo la tarjeta más alta de la anterior. */
const packRows = (cards, columns, width) => {
  const positions = [];
  let y = 0;
  for (let start = 0; start < cards.length; start += columns) {
    const row = cards.slice(start, start + columns);
    row.forEach((card, index) => positions.push({ id: card.id, x: index * (width + LAYOUT_GAP), y }));
    y += Math.max(...row.map((card) => card.height)) + LAYOUT_GAP;
  }
  const used = Math.min(columns, cards.length);
  return { positions, width: used * width + (used - 1) * LAYOUT_GAP, height: y - LAYOUT_GAP };
};

/**
 * Calcula la distribución separando estrictamente cuadros manuales (izquierda)
 * y cuadros automáticos de KEISON (carril dedicado a la derecha).
 */
export const computeArrangement = (cards, { mode = 'columns', aspect = 16 / 10 } = {}) => {
  if (!cards.length) return [];
  const width = Math.round(median(cards.map((card) => card.width)));
  const manual = cards.filter((card) => !card.isKeison);
  const keison = cards.filter((card) => card.isKeison);

  const arrangeGroup = (group) => {
    if (!group.length) return [];
    if (mode === 'stack') {
      return packColumns(group, 1, width).positions.map((position) => ({ ...position, width }));
    }
    const pack = mode === 'rows' ? packRows : packColumns;
    let best = null;
    const maxColumns = Math.min(group.length, 8);
    for (let columns = 1; columns <= maxColumns; columns += 1) {
      const result = pack(group, columns, width);
      const score = Math.abs(Math.log(result.width / Math.max(result.height, 1) / aspect));
      if (!best || score < best.score - 0.02) best = { ...result, score };
    }
    return best.positions.map((position) => ({ ...position, width }));
  };

  const manualPos = arrangeGroup(manual);
  if (!keison.length) return manualPos;

  const keisonX = manualPos.length
    ? Math.max(...manualPos.map((p) => p.x + p.width)) + 112
    : 0;
  let keisonY = 0;
  const keisonPos = keison.map((card) => {
    const pos = { id: card.id, x: keisonX, y: keisonY, width };
    keisonY += (card.height || 180) + LAYOUT_GAP;
    return pos;
  });

  return [...manualPos, ...keisonPos];
};

/* ------------------------------------------------------- guías magnéticas */

/**
 * Ajusta la posición de la tarjeta que se arrastra a la guía más cercana:
 *  - alinear bordes o centros con otra tarjeta,
 *  - o quedar justo a LAYOUT_GAP de ella (espacio magnético).
 * Devuelve la posición ajustada y las guías que se deben dibujar.
 */
export const snapPosition = (moving, others, { threshold = SNAP_DISTANCE } = {}) => {
  const result = { x: moving.x, y: moving.y, guides: [] };
  const { width: w, height: h } = moving;

  const best = (candidates) => candidates.reduce(
    (winner, candidate) => (Math.abs(candidate.delta) <= threshold && (!winner || Math.abs(candidate.delta) < Math.abs(winner.delta))
      ? candidate
      : winner),
    null,
  );

  const xCandidates = [];
  const yCandidates = [];
  for (const other of others) {
    // El espacio magnético solo vale entre tarjetas que quedan una frente a otra.
    const overlapsY = moving.y < other.y + other.height && moving.y + h > other.y;
    const overlapsX = moving.x < other.x + other.width && moving.x + w > other.x;

    // Alineación horizontal: izquierda, centro y derecha.
    [
      [moving.x, other.x, 'left'],
      [moving.x + w / 2, other.x + other.width / 2, 'center'],
      [moving.x + w, other.x + other.width, 'right'],
      [moving.x, other.x + other.width, 'edge'],
      [moving.x + w, other.x, 'edge'],
    ].forEach(([from, to, kind]) => xCandidates.push({ delta: to - from, line: to, other, kind }));
    // Espacio magnético a la izquierda o derecha (solo con tarjetas a la misma altura).
    if (overlapsY) {
      xCandidates.push({ delta: other.x + other.width + LAYOUT_GAP - moving.x, gap: 'right', other });
      xCandidates.push({ delta: other.x - LAYOUT_GAP - (moving.x + w), gap: 'left', other });
    }

    [
      [moving.y, other.y, 'top'],
      [moving.y + h / 2, other.y + other.height / 2, 'middle'],
      [moving.y + h, other.y + other.height, 'bottom'],
    ].forEach(([from, to, kind]) => yCandidates.push({ delta: to - from, line: to, other, kind }));
    if (overlapsX) {
      yCandidates.push({ delta: other.y + other.height + LAYOUT_GAP - moving.y, gap: 'below', other });
      yCandidates.push({ delta: other.y - LAYOUT_GAP - (moving.y + h), gap: 'above', other });
    }
  }

  const snapX = best(xCandidates);
  const snapY = best(yCandidates);
  if (snapX) result.x = Math.round(moving.x + snapX.delta);
  if (snapY) result.y = Math.round(moving.y + snapY.delta);

  const box = { x: result.x, y: result.y, width: w, height: h };
  if (snapX) {
    const { other } = snapX;
    if (snapX.gap) {
      const left = snapX.gap === 'right' ? other.x + other.width : box.x + box.width;
      const top = Math.max(box.y, other.y);
      const bottom = Math.min(box.y + h, other.y + other.height);
      result.guides.push({ type: 'gap', axis: 'x', x: left, y: (top + Math.max(top, bottom)) / 2, length: LAYOUT_GAP });
    } else {
      result.guides.push({
        type: 'line',
        axis: 'x',
        x: snapX.line,
        y: Math.min(box.y, other.y) - 12,
        length: Math.max(box.y + h, other.y + other.height) - Math.min(box.y, other.y) + 24,
      });
    }
  }
  if (snapY) {
    const { other } = snapY;
    if (snapY.gap) {
      const top = snapY.gap === 'below' ? other.y + other.height : box.y + box.height;
      const left = Math.max(box.x, other.x);
      const right = Math.min(box.x + w, other.x + other.width);
      result.guides.push({ type: 'gap', axis: 'y', x: (left + Math.max(left, right)) / 2, y: top, length: LAYOUT_GAP });
    } else {
      result.guides.push({
        type: 'line',
        axis: 'y',
        y: snapY.line,
        x: Math.min(box.x, other.x) - 12,
        length: Math.max(box.x + w, other.x + other.width) - Math.min(box.x, other.x) + 24,
      });
    }
  }
  return result;
};
