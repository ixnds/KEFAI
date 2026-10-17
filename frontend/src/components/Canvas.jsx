/**
 * Lienzo infinito.
 *
 * Gestos: rueda para desplazar, Ctrl/⌘ + rueda (o pellizco) para hacer zoom
 * sobre el cursor, arrastre del fondo o espacio + arrastre para mover la
 * vista, y doble clic en el vacío para crear una sección justo ahí.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';

import Icon from './Icon';
import SectionCard from './SectionCard';
import { Button } from './ui';
import { CARD_MAX_WIDTH, CARD_MIN_WIDTH, LAYOUT_GAP_Y, ZOOM_MAX, ZOOM_MIN } from '../lib/constants';
import { taskMatches } from '../lib/filtering';
import { buildAccentMap } from '../lib/palette';
import { childSections, sectionStats, sectionTasks } from '../lib/tree';
import { clamp } from '../lib/utils';

function Canvas({
  stageRef,
  sections,
  tasks,
  view,
  filters,
  filtersActive,
  matchedIds,
  spacePressed,
  onCamera,
  onSelectSection,
  onSelectTask,
  onToggleTask,
  onDeleteTask,
  onCreateTask,
  onCreateSection,
  onMoveSection,
  onDragStart,
  onDragEnd,
  onResizeSection,
  onToggleCollapse,
  onRenameSection,
  onDeleteSection,
  onDuplicateSection,
  onLoadSample,
  onFit,
  layout = 'canvas',
}) {
  // En el celular (layout "board") las tarjetas se muestran como una lista
  // vertical a tamaño real, con desplazamiento nativo y sin arrastres.
  const board = layout === 'board';
  const gestureRef = useRef(null);
  const frameRef = useRef(null);
  const fitAfterLoadRef = useRef(false);
  const cameraRef = useRef(view);
  cameraRef.current = view;

  const accents = useMemo(() => buildAccentMap(sections), [sections]);

  const subtaskCounts = useMemo(() => {
    const counts = new Map();
    for (const task of tasks) {
      if (!task.parentId) continue;
      counts.set(task.parentId, (counts.get(task.parentId) ?? 0) + 1);
    }
    return counts;
  }, [tasks]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || board) return;

    const roots = childSections(sections, null);
    const cards = new Map(
      [...stage.querySelectorAll('.section-card.is-root')].map((card) => [
        card.dataset.sectionId,
        { width: card.offsetWidth, height: card.offsetHeight },
      ]),
    );
    const placed = [];
    let adjusted = false;

    for (const section of roots) {
      const size = cards.get(section.id);
      if (!size) continue;

      let y = section.y;
      let overlaps;
      do {
        overlaps = false;
        for (const previous of placed) {
          const overlapsX =
            section.x < previous.x + previous.width &&
            section.x + size.width > previous.x;
          const overlapsY = y < previous.y + previous.height && y + size.height > previous.y;
          if (overlapsX && overlapsY) {
            y = previous.y + previous.height + LAYOUT_GAP_Y;
            overlaps = true;
          }
        }
      } while (overlaps);

      if (y !== section.y) {
        adjusted = true;
        onMoveSection(section.id, section.x, y);
      }
      placed.push({ x: section.x, y, ...size });
    }

    if (!adjusted && fitAfterLoadRef.current) {
      fitAfterLoadRef.current = false;
      onFit();
    } else if (adjusted && view.zoom === 1 && view.pan.x === 0 && view.pan.y === 0) {
      fitAfterLoadRef.current = true;
    } else if (!adjusted && view.zoom === 1 && view.pan.x === 0 && view.pan.y === 0) {
      const maxX = roots.reduce((max, section) => {
        const size = cards.get(section.id);
        return size ? Math.max(max, section.x + size.width) : max;
      }, 0);
      const maxY = placed.reduce((max, section) => Math.max(max, section.y + section.height), 0);
      if (maxX > stage.clientWidth || maxY > stage.clientHeight) onFit();
    }
  }, [board, onFit, onMoveSection, sections, stageRef, tasks, view.pan.x, view.pan.y, view.zoom]);

  const toWorld = useCallback(
    (clientX, clientY) => {
      const rect = stageRef.current?.getBoundingClientRect();
      const { pan, zoom } = cameraRef.current;
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [stageRef],
  );

  // El listener se registra a mano porque React marca `wheel` como pasivo y
  // necesitamos `preventDefault` para que Ctrl + rueda no haga zoom al
  // navegador entero.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || board) return undefined;

    const onWheel = (event) => {
      event.preventDefault();
      const { pan, zoom } = cameraRef.current;

      if (event.ctrlKey || event.metaKey) {
        const rect = stage.getBoundingClientRect();
        const pointX = event.clientX - rect.left;
        const pointY = event.clientY - rect.top;
        const nextZoom = clamp(zoom * Math.exp(-event.deltaY * 0.0022), ZOOM_MIN, ZOOM_MAX);

        onCamera({
          zoom: nextZoom,
          pan: {
            x: pointX - ((pointX - pan.x) / zoom) * nextZoom,
            y: pointY - ((pointY - pan.y) / zoom) * nextZoom,
          },
        });
        return;
      }

      onCamera({
        pan: {
          x: pan.x - (event.shiftKey ? event.deltaY : event.deltaX),
          y: pan.y - (event.shiftKey ? 0 : event.deltaY),
        },
      });
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [board, onCamera, stageRef]);

  const beginGesture = (event, gesture) => {
    gestureRef.current = gesture;
    stageRef.current?.setPointerCapture?.(event.pointerId);
  };

  const handleStagePointerDown = (event) => {
    if (event.button === 2) return;
    if (event.target.closest('.canvas-welcome')) return;

    const onBackground = event.target.closest('.section-card') === null;
    const wantsPan = event.button === 1 || spacePressed || onBackground;
    if (!wantsPan) return;

    if (onBackground && event.button === 0 && !spacePressed) onSelectSection(null);

    beginGesture(event, {
      kind: 'pan',
      originX: event.clientX - cameraRef.current.pan.x,
      originY: event.clientY - cameraRef.current.pan.y,
    });
  };

  const handleCardPointerDown = (event, sectionId) => {
    if (event.button !== 0 || spacePressed) return;
    event.stopPropagation();

    const section = sections.find((item) => item.id === sectionId);
    if (!section) return;

    onDragStart();
    beginGesture(event, {
      kind: 'card',
      sectionId,
      start: toWorld(event.clientX, event.clientY),
      origin: { x: section.x, y: section.y },
      moved: false,
    });
  };

  const handleResizePointerDown = (event, sectionId) => {
    if (event.button !== 0) return;
    event.stopPropagation();

    const section = sections.find((item) => item.id === sectionId);
    if (!section) return;

    onDragStart();
    beginGesture(event, {
      kind: 'resize',
      sectionId,
      startX: event.clientX,
      originWidth: section.width,
    });
  };

  const handlePointerMove = (event) => {
    const gesture = gestureRef.current;
    if (!gesture) return;

    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    const { clientX, clientY } = event;

    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;

      if (gesture.kind === 'pan') {
        onCamera({ pan: { x: clientX - gesture.originX, y: clientY - gesture.originY } });
        return;
      }

      if (gesture.kind === 'card') {
        const point = toWorld(clientX, clientY);
        gesture.moved = true;
        onMoveSection(
          gesture.sectionId,
          Math.round(gesture.origin.x + point.x - gesture.start.x),
          Math.round(gesture.origin.y + point.y - gesture.start.y),
        );
        return;
      }

      if (gesture.kind === 'resize') {
        const delta = (clientX - gesture.startX) / cameraRef.current.zoom;
        onResizeSection(
          gesture.sectionId,
          clamp(Math.round(gesture.originWidth + delta), CARD_MIN_WIDTH, CARD_MAX_WIDTH),
        );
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

    if (gesture.kind !== 'pan') onDragEnd(gesture.sectionId);
  };

  const handleDoubleClick = (event) => {
    if (event.target.closest('.section-card')) return;
    const point = toWorld(event.clientX, event.clientY);
    onCreateSection(null, { x: Math.round(point.x - 150), y: Math.round(point.y - 40) });
  };

  const handleLoadSample = () => {
    fitAfterLoadRef.current = true;
    onLoadSample();
  };

  const renderSectionCard = (section, nested = false) => {
    const ownTasks = sectionTasks(tasks, section.id);
    const visibleTasks = filtersActive
      ? ownTasks.filter((task) => taskMatches(task, filters))
      : ownTasks;
    const childSectionsList = childSections(sections, section.id);

    return (
      <SectionCard
        key={section.id}
        section={section}
        tasks={visibleTasks}
        children={childSectionsList.length ? (
          <div className="section-children">
            {childSectionsList.map((child) => renderSectionCard(child, true))}
          </div>
        ) : null}
        nested={nested}
        board={board}
        accent={accents.get(section.id)}
        subtaskCounts={subtaskCounts}
        hiddenCount={ownTasks.length - visibleTasks.length}
        stats={{ ...sectionStats(sections, tasks, section.id), children: childSectionsList.length }}
        selected={view.selectedSectionId === section.id}
        dimmed={filtersActive && !matchedIds.has(section.id)}
        selectedTaskId={view.selectedTaskId}
        onPointerDownHeader={board ? (event, id) => onSelectSection(id) : handleCardPointerDown}
        onResizePointerDown={handleResizePointerDown}
        onSelectSection={onSelectSection}
        onSelectTask={onSelectTask}
        onToggleTask={onToggleTask}
        onDeleteTask={onDeleteTask}
        onCreateTask={onCreateTask}
        onAddChild={(parentId) => onCreateSection(parentId)}
        onToggleCollapse={onToggleCollapse}
        onRename={onRenameSection}
        onDeleteSection={onDeleteSection}
        onDuplicate={onDuplicateSection}
      />
    );
  };

  if (board && sections.length) {
    // Mismo orden visual que en el lienzo: de arriba abajo y de izquierda a derecha.
    const roots = [...childSections(sections, null)].sort((a, b) => a.y - b.y || a.x - b.x);
    return (
      <main ref={stageRef} className="canvas-stage is-board" aria-label="Categorías">
        <div className="board-list">
          {roots.map((section) => renderSectionCard(section))}
          <button type="button" className="board-add" onClick={() => onCreateSection(null)}>
            <Icon name="plus" size={18} />
            Nueva categoría
          </button>
        </div>
      </main>
    );
  }

  return (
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
        className="canvas-surface"
        style={{
          transform: `translate3d(${view.pan.x}px, ${view.pan.y}px, 0) scale(${view.zoom})`,
        }}
      >
        <div className="root-sections">
          {childSections(sections, null).map((section) => renderSectionCard(section))}
        </div>
      </div>

      {sections.length === 0 ? (
        <div className="canvas-welcome">
          <span className="welcome-glyph">
            <Icon name="layers" size={26} />
          </span>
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
              Ver un ejemplo
            </Button>
          </div>

          <ul className="welcome-hints">
            <li>
              <Icon name="plus" size={12} /> Doble clic en el lienzo para crear una categoría donde quieras
            </li>
            <li>
              <Icon name="search" size={12} /> Ctrl + K abre el buscador de comandos
            </li>
            <li>
              <Icon name="cloudCheck" size={12} /> Todo se guarda solo en este navegador
            </li>
          </ul>
        </div>
      ) : null}
    </main>
  );
}

export default Canvas;
