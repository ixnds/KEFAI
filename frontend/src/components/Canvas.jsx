/**
 * Lienzo infinito.
 *
 * Gestos: rueda para desplazar, Ctrl/⌘ + rueda (o pellizco) para hacer zoom
 * sobre el cursor, arrastre del fondo o espacio + arrastre para mover la
 * vista, y doble clic en el vacío para crear una categoría justo ahí.
 *
 * Rendimiento:
 * - La cámara (desplazar/zoom) y el arrastre de tarjetas se aplican
 *   directamente al DOM en cada fotograma y solo se guardan en el estado al
 *   terminar el gesto: moverse por el lienzo no vuelve a renderizar React.
 * - Cada tarjeta se suscribe solo a sus propios datos (un "slice" estable):
 *   crear una tarea o seleccionar algo vuelve a pintar únicamente las
 *   tarjetas afectadas.
 */

import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';

import BrandLogo from './BrandLogo';
import Icon from './Icon';
import SectionCard from './SectionCard';
import { Button } from './ui';
import { CARD_MAX_WIDTH, CARD_MIN_WIDTH, LAYOUT_GAP_Y, ZOOM_MAX, ZOOM_MIN } from '../lib/constants';
import { taskMatches } from '../lib/filtering';
import { buildAccentMap } from '../lib/palette';
import { buildTreeIndex, estimateSubtreeHeight } from '../lib/tree';
import { SNAP_DISTANCE, computeArrangement, snapPosition } from '../lib/layout';
import { shoppingStats } from '../lib/shopping';
import { clamp } from '../lib/utils';

const EMPTY = [];
const DRAG_THRESHOLD = 4;
const CAMERA_COMMIT_DELAY = 140;

/* ------------------------------------------------------------ card store */

function createCardStore() {
  let slices = new Map();
  const listeners = new Set();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: (id) => slices.get(id) ?? null,
    /** Reemplaza los datos sin avisar (durante el render del lienzo). */
    prime(next) {
      slices = next;
    },
    notify() {
      listeners.forEach((listener) => listener());
    },
  };
}

const sameArray = (a, b) => a.length === b.length && a.every((item, index) => item === b[index]);
const sameStats = (a, b) =>
  a.total === b.total && a.done === b.done && a.progress === b.progress && a.children === b.children && a.own === b.own;

/**
 * Listas de compras: la categoría con ese comportamiento es la lista y sus
 * descendientes, pasillos. Devuelve por id una cadena estable («list:3:2:1» con
 * por comprar, en el carro y «hoy no»; o «aisle») para no romper la memoización.
 */
function shoppingRoles(sections, index) {
  const roles = new Map();
  for (const section of sections) {
    if (section.behavior?.mode !== 'shopping') continue;
    const items = [];
    const visit = (id) => {
      items.push(...(index.tasksBySection.get(id) ?? EMPTY));
      for (const child of index.childrenByParent.get(id) ?? EMPTY) {
        if (!roles.has(child.id)) roles.set(child.id, 'aisle');
        visit(child.id);
      }
    };
    visit(section.id);
    const { needed, cart, skip } = shoppingStats(items);
    roles.set(section.id, `list:${needed}:${cart}:${skip}`);
  }
  return roles;
}

/** Reutiliza el slice anterior de cada tarjeta si su contenido no cambió. */
function buildSlices(previous, { sections, index, accents, filters, filtersActive, matchedIds, view, board, pinned }) {
  const next = new Map();
  const shopping = shoppingRoles(sections, index);
  for (const section of sections) {
    const own = index.tasksBySection.get(section.id) ?? EMPTY;
    const visible = filtersActive ? own.filter((task) => taskMatches(task, filters)) : own;
    const childIds = (index.childrenByParent.get(section.id) ?? EMPTY).map((child) => child.id);
    const stats = index.stats.get(section.id);
    const subtasks = {};
    for (const task of visible) {
      const count = index.subtaskCounts.get(task.id);
      if (count) subtasks[task.id] = count;
    }
    const subtasksKey = JSON.stringify(subtasks);
    const old = previous.get(section.id);
    const selectedTaskId = view.selectedTaskId && visible.some((task) => task.id === view.selectedTaskId)
      ? view.selectedTaskId
      : null;

    const slice = {
      section,
      tasks: old && sameArray(old.tasks, visible) ? old.tasks : visible,
      childIds: old && sameArray(old.childIds, childIds) ? old.childIds : childIds,
      stats: old && sameStats(old.stats, stats) ? old.stats : stats,
      subtasks: old && old.subtasksKey === subtasksKey ? old.subtasks : subtasks,
      subtasksKey,
      accent: accents.get(section.id),
      selected: view.selectedSectionId === section.id,
      selectedTaskId,
      dimmed: filtersActive && !matchedIds.has(section.id),
      hiddenCount: own.length - visible.length,
      board,
      pinned,
      shopping: shopping.get(section.id) ?? null,
    };

    const unchanged = old && Object.keys(slice).every((key) => slice[key] === old[key]);
    next.set(section.id, unchanged ? old : slice);
  }
  return next;
}

const CardStoreContext = createContext(null);
const CardHandlersContext = createContext(null);

/** Tarjeta conectada a su propio slice: solo se vuelve a pintar si sus datos cambian. */
const CanvasCard = memo(function CanvasCard({ id, nested = false }) {
  const store = useContext(CardStoreContext);
  const handlers = useContext(CardHandlersContext);
  const slice = useSyncExternalStore(store.subscribe, () => store.get(id));
  if (!slice) return null;

  return (
    <SectionCard
      section={slice.section}
      tasks={slice.tasks}
      nested={nested}
      board={slice.board}
      pinned={slice.pinned}
      accent={slice.accent}
      subtaskCounts={slice.subtasks}
      hiddenCount={slice.hiddenCount}
      stats={slice.stats}
      selected={slice.selected}
      dimmed={slice.dimmed}
      shopping={slice.shopping}
      selectedTaskId={slice.selectedTaskId}
      {...handlers}
    >
      {slice.childIds.length ? (
        <div className="section-children">
          {slice.childIds.map((childId) => <CanvasCard key={childId} id={childId} nested />)}
        </div>
      ) : null}
    </SectionCard>
  );
});

/* ---------------------------------------------------------------- canvas */

function Canvas(props) {
  const {
    stageRef,
    sections,
    tasks,
    view,
    filters,
    filtersActive,
    matchedIds,
    spacePressed,
    onCreateSection,
    onLoadSample,
    onSyncKeison,
    account = null,
    isOwner = false,
    layout = 'canvas',
    arrangeRequest = null,
  } = props;
  // En celular ('board') y escritorio tablero ('pinboard') las tarjetas se fijan
  // con pinchos en una tabla estructurada sin arrastre libre.
  const board = layout === 'board';
  const pinboard = layout === 'pinboard';
  const staticLayout = board || pinboard;
  const latest = useRef(props);
  latest.current = props;

  const surfaceRef = useRef(null);
  const guidesRef = useRef(null);
  const gestureRef = useRef(null);
  const frameRef = useRef(null);
  const commitTimerRef = useRef(null);
  const fitAfterLoadRef = useRef(false);
  const cameraRef = useRef({ pan: view.pan, zoom: view.zoom });
  const storeRef = useRef(null);
  if (!storeRef.current) storeRef.current = createCardStore();
  const store = storeRef.current;

  /* ---- cámara imperativa ---- */

  const applyCamera = useCallback((camera) => {
    cameraRef.current = camera;
    const surface = surfaceRef.current;
    if (surface) {
      surface.style.transform = `translate3d(${camera.pan.x}px, ${camera.pan.y}px, 0) scale(${camera.zoom})`;
    }
  }, []);

  const setInteracting = useCallback((active) => {
    stageRef.current?.classList.toggle('is-moving', active);
    document.documentElement.classList.toggle('is-interacting', active);
  }, [stageRef]);

  const commitCamera = useCallback(() => {
    if (commitTimerRef.current) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    setInteracting(false);
    latest.current.onCamera(cameraRef.current);
  }, [setInteracting]);

  const scheduleCameraCommit = useCallback(() => {
    setInteracting(true);
    if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current = window.setTimeout(commitCamera, CAMERA_COMMIT_DELAY);
  }, [commitCamera, setInteracting]);

  // Cambios de cámara desde fuera (encajar, botones de zoom, deshacer…).
  useLayoutEffect(() => {
    if (gestureRef.current || commitTimerRef.current) return;
    applyCamera({ pan: view.pan, zoom: view.zoom });
  }, [applyCamera, view.pan, view.zoom]);

  useEffect(() => () => {
    if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
    document.documentElement.classList.remove('is-interacting');
  }, []);

  /* ---- datos por tarjeta ---- */

  const accents = useMemo(() => buildAccentMap(sections), [sections]);
  const index = useMemo(() => buildTreeIndex(sections, tasks), [sections, tasks]);
  const previousSlicesRef = useRef(new Map());
  const slices = useMemo(
    () => buildSlices(previousSlicesRef.current, {
      sections, index, accents, filters, filtersActive, matchedIds, view, board, pinned: pinboard,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sections, index, accents, filters, filtersActive, matchedIds, view.selectedSectionId, view.selectedTaskId, board, pinboard],
  );
  // Las tarjetas que se pintan en este mismo render leen ya los datos nuevos;
  // las que no, se enteran por la suscripción tras el commit.
  previousSlicesRef.current = slices;
  store.prime(slices);
  useLayoutEffect(() => store.notify(), [slices, store]);

  const handlers = useMemo(() => ({
    onPointerDownHeader: (event, id) => {
      if (latest.current.layout === 'board' || latest.current.layout === 'pinboard') latest.current.onSelectSection(id);
      else handleCardPointerDown(event, id);
    },
    onResizePointerDown: (event, id) => handleResizePointerDown(event, id),
    onSelectSection: (id) => latest.current.onSelectSection(id),
    onSelectTask: (taskId, sectionId) => latest.current.onSelectTask(taskId, sectionId),
    onToggleTask: (id) => latest.current.onToggleTask(id),
    onDeleteTask: (id) => latest.current.onDeleteTask(id),
    onCreateTask: (sectionId, title) => latest.current.onCreateTask(sectionId, title),
    onAddChild: (parentId) => latest.current.onCreateSection(parentId),
    onToggleCollapse: (id) => latest.current.onToggleCollapse(id),
    onRename: (id, title) => latest.current.onRenameSection(id, title),
    onDeleteSection: (id) => latest.current.onDeleteSection(id),
    onDuplicate: (id) => latest.current.onDuplicateSection?.(id),
    onResetSection: (id) => latest.current.onResetSection?.(id),
    onEditBehavior: (id) => latest.current.onEditBehavior?.(id),
    onSkipTask: (id) => latest.current.onSkipTask?.(id),
    onOpenShopping: (id) => latest.current.onOpenShopping?.(id),
  // Los manejadores leen siempre las props más recientes: su identidad es estable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  /* ---- reubicar tarjetas superpuestas y encaje inicial ----
   * Se mide después de pintar: con la maquetación ya calculada, leer el tamaño
   * de las tarjetas no obliga al navegador a recalcularla antes de mostrar el
   * cambio (antes costaba más de 100 ms al crear una tarea con muchas tarjetas). */

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || staticLayout) return undefined;
    let timer = null;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => resolveLayout(stage), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      if (timer) window.clearTimeout(timer);
    };
  }, [staticLayout, index, stageRef]);

  function resolveLayout(stage) {
    if (gestureRef.current) return;

    const roots = index.childrenByParent.get(null) ?? EMPTY;
    const cards = new Map(
      [...stage.querySelectorAll('.section-card.is-root')].map((card) => [
        card.dataset.sectionId,
        { width: card.offsetWidth, height: card.offsetHeight },
      ]),
    );
    const manualPlaced = [];
    const keisonPlaced = [];
    let adjusted = false;

    const placeGroup = (group, placed) => {
      for (const section of group) {
        const size = cards.get(section.id);
        if (!size) continue;

        let y = section.y;
        let overlaps;
        do {
          overlaps = false;
          for (const previous of placed) {
            const overlapsX = section.x < previous.x + previous.width && section.x + size.width > previous.x;
            const overlapsY = y < previous.y + previous.height && y + size.height > previous.y;
            if (overlapsX && overlapsY) {
              y = previous.y + previous.height + LAYOUT_GAP_Y;
              overlaps = true;
            }
          }
        } while (overlaps);

        if (y !== section.y) {
          adjusted = true;
          latest.current.onMoveSection(section.id, section.x, y);
        }
        placed.push({ x: section.x, y, ...size });
      }
    };

    placeGroup(roots.filter((s) => s.origin !== 'keison'), manualPlaced);
    placeGroup(roots.filter((s) => s.origin === 'keison'), keisonPlaced);
    const placed = [...manualPlaced, ...keisonPlaced];

    const { pan, zoom } = cameraRef.current;
    const untouched = zoom === 1 && pan.x === 0 && pan.y === 0;
    if (!adjusted && fitAfterLoadRef.current) {
      fitAfterLoadRef.current = false;
      latest.current.onFit();
    } else if (adjusted && untouched) {
      fitAfterLoadRef.current = true;
    } else if (!adjusted && untouched) {
      const maxX = roots.reduce((max, section) => {
        const size = cards.get(section.id);
        return size ? Math.max(max, section.x + size.width) : max;
      }, 0);
      const maxY = placed.reduce((max, section) => Math.max(max, section.y + section.height), 0);
      if (maxX > stage.clientWidth || maxY > stage.clientHeight) latest.current.onFit();
    }
  }

  /* ---- distribución automática ----
   * Se iguala el ancho de las tarjetas en el DOM, se miden sus alturas reales y
   * se calcula la posición de cada una; el reductor aplica todo de una vez (una
   * sola entrada de deshacer) y las tarjetas se deslizan a su sitio. */

  useEffect(() => {
    if (!arrangeRequest) return;
    const stage = stageRef.current;
    if (!stage) return;
    const { sections: allSections, tasks: allTasks } = latest.current;
    const ordered = index.childrenByParent.get(null) ?? EMPTY;
    if (!ordered.length) return;

    let cards;
    if (board) {
      // En la lista del celular las tarjetas ocupan todo el ancho: se estima.
      cards = ordered.map((section) => ({
        id: section.id,
        width: section.width ?? CARD_MIN_WIDTH,
        height: estimateSubtreeHeight(allSections, allTasks, section),
        isKeison: section.origin === 'keison',
      }));
    } else {
      const elements = ordered.map((section) => cardElement(section.id));
      const widths = elements.map((element, position) => element?.offsetWidth ?? ordered[position].width);
      const common = [...widths].sort((a, b) => a - b)[Math.floor(widths.length / 2)];
      elements.forEach((element) => { if (element) element.style.width = `${common}px`; });
      cards = ordered.map((section, position) => ({
        id: section.id,
        width: common,
        height: elements[position]?.offsetHeight ?? estimateSubtreeHeight(allSections, allTasks, section),
        isKeison: section.origin === 'keison',
      }));
    }

    const aspect = board ? 1.6 : stage.clientWidth / Math.max(stage.clientHeight, 1);
    const positions = computeArrangement(cards, { mode: arrangeRequest.mode, aspect });
    if (!board) {
      stage.classList.add('is-arranging');
      window.setTimeout(() => stage.classList.remove('is-arranging'), 600);
      fitAfterLoadRef.current = true;
    }
    latest.current.onArrange?.(positions);
  // Solo cuando llega una petición nueva.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrangeRequest]);

  /* ---- guías magnéticas ---- */

  const drawGuides = (guides) => {
    const layer = guidesRef.current;
    if (!layer) return;
    if (!guides.length) {
      if (layer.childElementCount) layer.replaceChildren();
      return;
    }
    layer.replaceChildren(...guides.map((guide) => {
      const element = document.createElement('span');
      element.className = `canvas-guide is-${guide.type} is-${guide.axis}`;
      const vertical = (guide.type === 'line') === (guide.axis === 'x');
      element.style.left = `${guide.x}px`;
      element.style.top = `${guide.y}px`;
      element.style[vertical ? 'height' : 'width'] = `${guide.length}px`;
      if (guide.type === 'gap') {
        const label = document.createElement('b');
        label.textContent = String(guide.length);
        element.append(label);
      }
      return element;
    }));
  };

  /* ---- gestos ---- */

  const toWorld = (clientX, clientY) => {
    const rect = stageRef.current?.getBoundingClientRect();
    const { pan, zoom } = cameraRef.current;
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left - pan.x) / zoom, y: (clientY - rect.top - pan.y) / zoom };
  };

  // Se registra a mano porque React marca `wheel` como pasivo y necesitamos
  // `preventDefault` para que Ctrl + rueda no haga zoom al navegador entero.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || staticLayout) return undefined;

    const onWheel = (event) => {
      event.preventDefault();
      const { pan, zoom } = cameraRef.current;
      if (event.ctrlKey || event.metaKey) {
        const rect = stage.getBoundingClientRect();
        const pointX = event.clientX - rect.left;
        const pointY = event.clientY - rect.top;
        const nextZoom = clamp(zoom * Math.exp(-event.deltaY * 0.0022), ZOOM_MIN, ZOOM_MAX);
        applyCamera({
          zoom: nextZoom,
          pan: {
            x: pointX - ((pointX - pan.x) / zoom) * nextZoom,
            y: pointY - ((pointY - pan.y) / zoom) * nextZoom,
          },
        });
      } else {
        applyCamera({
          zoom,
          pan: {
            x: pan.x - (event.shiftKey ? event.deltaY : event.deltaX),
            y: pan.y - (event.shiftKey ? 0 : event.deltaY),
          },
        });
      }
      scheduleCameraCommit();
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [applyCamera, staticLayout, scheduleCameraCommit, stageRef]);

  const cardElement = (id) => stageRef.current?.querySelector(`.section-card.is-root[data-section-id="${id}"]`);

  const beginGesture = (event, gesture) => {
    gestureRef.current = gesture;
    stageRef.current?.setPointerCapture?.(event.pointerId);
  };

  const handleStagePointerDown = (event) => {
    if (event.button === 2) return;
    if (event.target.closest('.canvas-welcome')) return;

    const onBackground = event.target.closest('.section-card') === null;
    const wantsPan = event.button === 1 || latest.current.spacePressed || onBackground;
    if (!wantsPan) return;

    if (onBackground && event.button === 0 && !latest.current.spacePressed) latest.current.onSelectSection(null);

    setInteracting(true);
    beginGesture(event, {
      kind: 'pan',
      originX: event.clientX - cameraRef.current.pan.x,
      originY: event.clientY - cameraRef.current.pan.y,
    });
  };

  function handleCardPointerDown(event, sectionId) {
    if (event.button !== 0 || latest.current.spacePressed) return;
    event.stopPropagation();
    const section = latest.current.sections.find((item) => item.id === sectionId);
    if (!section) return;
    // La cabecera detiene el evento (para arrastrar), así que la selección se hace aquí:
    // pulsar la cabecera muestra la categoría en el panel de detalles.
    latest.current.onSelectSection(sectionId);
    beginGesture(event, {
      kind: 'card',
      sectionId,
      startClient: { x: event.clientX, y: event.clientY },
      start: toWorld(event.clientX, event.clientY),
      origin: { x: section.x, y: section.y },
      position: { x: section.x, y: section.y },
      moved: false,
    });
  }

  function handleResizePointerDown(event, sectionId) {
    if (event.button !== 0) return;
    event.stopPropagation();
    const section = latest.current.sections.find((item) => item.id === sectionId);
    if (!section) return;
    beginGesture(event, {
      kind: 'resize',
      sectionId,
      startX: event.clientX,
      originWidth: section.width,
      width: section.width,
      moved: false,
    });
  }

  const handlePointerMove = (event) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const { clientX, clientY } = event;

    // Un clic no es un arrastre: no se crea entrada de deshacer ni se mueve nada.
    if (gesture.kind === 'card' && !gesture.moved) {
      if (Math.hypot(clientX - gesture.startClient.x, clientY - gesture.startClient.y) < DRAG_THRESHOLD) return;
      gesture.moved = true;
      latest.current.onDragStart();
      setInteracting(true);
      const dragged = cardElement(gesture.sectionId);
      dragged?.classList.add('is-dragging');
      // Tamaños medidos una vez al empezar: las demás tarjetas no se mueven durante el arrastre.
      gesture.size = { width: dragged?.offsetWidth ?? 300, height: dragged?.offsetHeight ?? 200 };
      gesture.others = (index.childrenByParent.get(null) ?? EMPTY)
        .filter((section) => section.id !== gesture.sectionId)
        .map((section) => {
          const element = cardElement(section.id);
          return element
            ? { x: section.x, y: section.y, width: element.offsetWidth, height: element.offsetHeight }
            : null;
        })
        .filter(Boolean);
    }

    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;

      if (gesture.kind === 'pan') {
        applyCamera({ zoom: cameraRef.current.zoom, pan: { x: clientX - gesture.originX, y: clientY - gesture.originY } });
        return;
      }

      if (gesture.kind === 'card') {
        const point = toWorld(clientX, clientY);
        gesture.position = {
          x: Math.round(gesture.origin.x + point.x - gesture.start.x),
          y: Math.round(gesture.origin.y + point.y - gesture.start.y),
        };
        // Imán: se pega a bordes, centros y al espacio estándar de otras tarjetas.
        // Mantener Alt lo desactiva al vuelo.
        if (latest.current.magnet !== false && !event.altKey && gesture.others?.length) {
          const snapped = snapPosition(
            { ...gesture.position, ...gesture.size },
            gesture.others,
            { threshold: SNAP_DISTANCE / cameraRef.current.zoom },
          );
          gesture.position = { x: snapped.x, y: snapped.y };
          drawGuides(snapped.guides);
        } else {
          drawGuides([]);
        }
        const element = cardElement(gesture.sectionId);
        if (element) {
          element.style.left = `${gesture.position.x}px`;
          element.style.top = `${gesture.position.y}px`;
        }
        return;
      }

      if (gesture.kind === 'resize') {
        if (!gesture.moved) {
          gesture.moved = true;
          latest.current.onDragStart();
        }
        const delta = (clientX - gesture.startX) / cameraRef.current.zoom;
        gesture.width = clamp(Math.round(gesture.originWidth + delta), CARD_MIN_WIDTH, CARD_MAX_WIDTH);
        const element = cardElement(gesture.sectionId);
        if (element) element.style.width = `${gesture.width}px`;
      }
    });
  };

  const endGesture = (event) => {
    const gesture = gestureRef.current;
    if (!gesture) return;

    gestureRef.current = null;
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    stageRef.current?.releasePointerCapture?.(event.pointerId);
    drawGuides([]);

    if (gesture.kind === 'pan') {
      commitCamera();
      return;
    }
    setInteracting(false);
    if (!gesture.moved) return;

    if (gesture.kind === 'card') {
      cardElement(gesture.sectionId)?.classList.remove('is-dragging');
      latest.current.onMoveSection(gesture.sectionId, gesture.position.x, gesture.position.y);
    } else if (gesture.kind === 'resize') {
      latest.current.onResizeSection(gesture.sectionId, gesture.width);
    }
    latest.current.onDragEnd(gesture.sectionId);
  };

  const handleDoubleClick = (event) => {
    // Con el puntero capturado (al pulsar una cabecera) el doble clic llega al fondo
    // del lienzo: se comprueba qué hay realmente bajo el cursor para no crear
    // categorías nuevas al hacer doble clic sobre una tarjeta.
    const under = document.elementFromPoint(event.clientX, event.clientY);
    if (event.target.closest('.section-card') || under?.closest('.section-card, .canvas-guides')) return;
    const point = toWorld(event.clientX, event.clientY);
    onCreateSection(null, { x: Math.round(point.x - 150), y: Math.round(point.y - 40) });
  };

  const handleLoadSample = () => {
    fitAfterLoadRef.current = true;
    onLoadSample();
  };

  const handleQuickSyncKeison = useCallback(async () => {
    if (!onSyncKeison) return;
    try {
      const mod = await import('../lib/inbriefingData');
      const local = mod.loadInBriefingLocal(account);
      const shaped = mod.ensureBriefingShape(local, account);
      onSyncKeison({ briefing: shaped.briefing, kab: shaped.kab, mode: 'all' });
    } catch {
      onSyncKeison({ mode: 'all' });
    }
  }, [account, onSyncKeison]);

  const roots = index.childrenByParent.get(null) ?? EMPTY;
  const manualRoots = roots.filter((s) => s.origin !== 'keison');
  const keisonRoots = roots.filter((s) => s.origin === 'keison');
  const keisonLaneAnchor = keisonRoots.length
    ? {
        x: Math.min(...keisonRoots.map((s) => s.x)),
        y: Math.min(...keisonRoots.map((s) => s.y)),
        width: Math.max(...keisonRoots.map((s) => s.width || 320)),
      }
    : null;

  if (pinboard) {
    const orderedManual = [...manualRoots].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.y - b.y || a.x - b.x);
    const orderedKeison = [...keisonRoots].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.y - b.y || a.x - b.x);
    return (
      <CardStoreContext.Provider value={store}>
        <CardHandlersContext.Provider value={handlers}>
          <main ref={stageRef} className="canvas-stage is-pinboard" aria-label="Tabla de secciones y pinchos">
            <div className="pinboard-shell">
              <header className="pinboard-head">
                <div className="pinboard-head-title">
                  <span className="pinboard-kicker">02 / Tablero · Pinchos</span>
                  <h2>Tabla de Secciones</h2>
                  <div className="pinboard-stats">
                    <span>{orderedManual.length} tuyas</span>
                    <span>{orderedKeison.length} KEISON</span>
                  </div>
                </div>
                <div className="pinboard-head-actions">
                  <Button icon="plus" variant="primary" size="sm" onClick={() => onCreateSection(null)}>
                    Nueva sección
                  </Button>
                  {onSyncKeison ? (
                    <Button icon="sparkle" variant="secondary" size="sm" onClick={handleQuickSyncKeison}>
                      Sincronizar KEISON
                    </Button>
                  ) : null}
                </div>
              </header>

              <div className="pinboard-columns">
                <section className="pinboard-user-zone" aria-label="Mis secciones">
                  <div className="pinboard-zone-head">
                    <span>Mis Secciones</span>
                    <small>{orderedManual.length}</small>
                  </div>

                  {orderedManual.length ? (
                    <div className="pinboard-grid">
                      {orderedManual.map((section) => <CanvasCard key={section.id} id={section.id} />)}
                      <button type="button" className="pinboard-add-tile" onClick={() => onCreateSection(null)}>
                        <Icon name="plus" size={18} />
                        <span>Fijar nueva sección</span>
                      </button>
                    </div>
                  ) : (
                    <div className="pinboard-empty-user">
                      <span className="welcome-brand welcome-brand--sm">
                        <BrandLogo variant="mark" height={34} />
                      </span>
                      <h3>Tu tabla está lista para fijar secciones</h3>
                      <p>Crea tu primera categoría con pincho o carga un ejemplo para empezar.</p>
                      <div className="welcome-actions">
                        <Button icon="plus" variant="primary" size="sm" onClick={() => onCreateSection(null)}>
                          Crear primera sección
                        </Button>
                        <Button icon="sparkle" variant="secondary" size="sm" onClick={handleLoadSample}>
                          Cargar plantilla inicial
                        </Button>
                      </div>
                    </div>
                  )}
                </section>

                <aside className="pinboard-keison-zone" aria-label="Zona KEISON automático">
                  <div className="pinboard-zone-head is-keison">
                    <span className="pinboard-keison-label">
                      <i className="kefai-live-dot" aria-hidden="true" />
                      KEISON · Automático
                    </span>
                    {onSyncKeison ? (
                      <button type="button" className="pinboard-sync-mini" onClick={handleQuickSyncKeison}>
                        Actualizar
                      </button>
                    ) : null}
                  </div>

                  {orderedKeison.length ? (
                    <div className="pinboard-keison-stack">
                      {orderedKeison.map((section) => <CanvasCard key={section.id} id={section.id} />)}
                    </div>
                  ) : (
                    <div className="pinboard-empty-keison">
                      <p>
                        {isOwner ? (
                          <>Carril exclusivo para los cuadros automáticos de <strong>KEISON</strong> (Pendientes de Hoy, Proyectos Antigravity y KAB &amp; Leads).</>
                        ) : (
                          <>Carril exclusivo para los cuadros automáticos de <strong>KEISON</strong> (Prioridades de Hoy y tus Proyectos).</>
                        )}
                      </p>
                      <small>Nunca se mezclan con tus secciones manuales.</small>
                      {onSyncKeison ? (
                        <Button icon="sparkle" variant="primary" size="sm" onClick={handleQuickSyncKeison}>
                          Sincronizar cuadros KEISON
                        </Button>
                      ) : null}
                    </div>
                  )}
                </aside>
              </div>
            </div>
          </main>
        </CardHandlersContext.Provider>
      </CardStoreContext.Provider>
    );
  }

  if (board && sections.length) {
    // Mismo orden visual que en el lienzo, separando siempre tus cuadros de la zona KEISON.
    const orderedManual = [...manualRoots].sort((a, b) => a.y - b.y || a.x - b.x);
    const orderedKeison = [...keisonRoots].sort((a, b) => a.y - b.y || a.x - b.x);
    return (
      <CardStoreContext.Provider value={store}>
        <CardHandlersContext.Provider value={handlers}>
          <main ref={stageRef} className="canvas-stage is-board" aria-label="Categorías">
            <div className="board-list">
              <div className="pinboard-zone-head">
                <span>Mis Secciones</span>
                <small>{orderedManual.length}</small>
              </div>
              {orderedManual.map((section) => <CanvasCard key={section.id} id={section.id} />)}
              <button type="button" className="board-add" onClick={() => onCreateSection(null)}>
                <Icon name="plus" size={18} />
                Nueva categoría
              </button>
              <div className="board-keison-divider" role="separator">
                <span><i className="kefai-live-dot" aria-hidden="true" /> Zona KEISON · Automático</span>
                {onSyncKeison ? (
                  <button type="button" className="pinboard-sync-mini" onClick={handleQuickSyncKeison}>
                    Sincronizar
                  </button>
                ) : (
                  <small>Separado</small>
                )}
              </div>
              {orderedKeison.length ? (
                orderedKeison.map((section) => <CanvasCard key={section.id} id={section.id} />)
              ) : null}
            </div>
          </main>
        </CardHandlersContext.Provider>
      </CardStoreContext.Provider>
    );
  }

  return (
    <CardStoreContext.Provider value={store}>
      <CardHandlersContext.Provider value={handlers}>
        <main
          ref={stageRef}
          className={`canvas-stage ${spacePressed ? 'is-grabbing' : ''}`}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endGesture}
          onPointerCancel={endGesture}
          onDoubleClick={handleDoubleClick}
        >
          <div
            ref={surfaceRef}
            className="canvas-surface"
            style={{ transform: `translate3d(${view.pan.x}px, ${view.pan.y}px, 0) scale(${view.zoom})` }}
          >
            {keisonLaneAnchor ? (
              <div
                className="keison-lane-header"
                style={{
                  left: keisonLaneAnchor.x,
                  top: keisonLaneAnchor.y - 42,
                  width: keisonLaneAnchor.width,
                }}
                aria-hidden="true"
              >
                <span>✨ Zona KEISON · Automático</span>{' '}
                <small>Carril separado</small>
              </div>
            ) : null}
            <div className="root-sections">
              {roots.map((section) => <CanvasCard key={section.id} id={section.id} />)}
            </div>
            <div ref={guidesRef} className="canvas-guides" aria-hidden="true" />
          </div>

          {sections.length === 0 ? (
            <div className="canvas-welcome">
              <span className="welcome-brand">
                <BrandLogo variant="mark" height={52} />
              </span>
              <p className="welcome-kicker">Te damos la bienvenida a KEFAI</p>
              <h2>Tu espacio de trabajo está vacío</h2>
              <p>
                Crea una categoría para empezar. Dentro podrás anidar subcategorías y capturar tareas sin salir
                del lienzo.
              </p>

              <div className="welcome-actions">
                <Button icon="plus" variant="primary" onClick={() => onCreateSection(null)}>
                  Crear mi primera categoría
                </Button>
                <Button icon="sparkle" variant="secondary" onClick={handleLoadSample}>
                  Cargar plantilla inicial
                </Button>
              </div>

              <ul className="welcome-hints">
                <li>
                  <Icon name="plus" size={12} /> Crea categorías para Trabajo, Personal, Estudios o Compras
                </li>
                <li>
                  <Icon name="search" size={12} /> Usa el botón KEISON o Ctrl + K para buscar y automatizar
                </li>
                <li>
                  <Icon name="cloudCheck" size={12} />{' '}
                  {account ? 'Sincronizado automáticamente en tu cuenta privada' : 'Todo se guarda en este dispositivo'}
                </li>
              </ul>
            </div>
          ) : null}
        </main>
      </CardHandlersContext.Provider>
    </CardStoreContext.Provider>
  );
}

export default Canvas;
