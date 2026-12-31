/**
 * Tarjeta de sección sobre el lienzo — VER Y ORGANIZAR.
 *
 * Muestra el estado de un vistazo y permite dos acciones rápidas: marcar
 * hecha y capturar una tarea nueva. Todo lo demás (prioridad, fechas, notas,
 * subtareas) se edita en el inspector para no duplicar controles.
 */

import { useMemo, useState } from 'react';

import Icon from './Icon';
import { IconButton, LiveInput, ProgressBar, Menu } from './ui';
import { PRIORITY_MAP, STATUS_MAP } from '../lib/constants';
import { daysUntil, formatDueDate } from '../lib/utils';
import {
  BEHAVIOR_MAP,
  behaviorBadge,
  behaviorSummary,
  isPeriodic,
  isResettable,
  normalizeBehavior,
  periodNoun,
  sequenceState,
  thisPeriodLabel,
} from '../lib/behavior';
import { LIST_ICON, aisleIcon, itemEmoji, itemState, parseQuantity, sortForShopping } from '../lib/shopping';
import CategoryIcon from './CategoryIcon';

/** Producto de una lista de compras: casilla grande, emoji, cantidad y «hoy no». */
function ShoppingItem({ task, selected, onToggle, onSkip, onOpen, onDelete }) {
  const state = itemState(task);
  const { name, quantity } = parseQuantity(task.title);
  return (
    <li className={`shop-item is-${state} ${selected ? 'is-selected' : ''}`}>
      <button
        type="button"
        className="shop-check"
        onClick={onToggle}
        aria-pressed={state === 'cart'}
        aria-label={state === 'cart' ? `Sacar ${name} del carro` : `Echar ${name} al carro`}
      >
        <Icon name="check" size={13} strokeWidth={2.8} />
      </button>
      <button type="button" className="shop-name" onClick={onOpen} title={task.title}>
        <span className="shop-emoji" aria-hidden="true">{itemEmoji(name, '·')}</span>
        <span className="shop-title">{name}</span>
        <span className="shop-leader" aria-hidden="true" />
        {quantity ? <span className="shop-qty">{quantity}</span> : null}
      </button>
      <button
        type="button"
        className="shop-skip"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onSkip}
        aria-pressed={state === 'skip'}
        title={state === 'skip' ? 'Volver a necesitarlo' : 'Esta vez no hace falta'}
      >
        {state === 'skip' ? 'Lo necesito' : 'Hoy no'}
      </button>
      <IconButton
        icon="trash"
        size={13}
        tone="danger"
        label={`Quitar ${name} de la lista`}
        className="task-delete-button"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onDelete}
      />
    </li>
  );
}

function TaskLine({ task, subtaskCount, selected, locked = false, current = false, onToggle, onOpen, onDelete }) {
  const priority = PRIORITY_MAP[task.priority];
  const overdue = task.status !== 'done' && daysUntil(task.due) !== null && daysUntil(task.due) < 0;

  return (
    <li
      data-task-id={task.id}
      className={`card-task ${task.status === 'done' ? 'is-done' : ''} ${selected ? 'is-selected' : ''} ${locked ? 'is-locked' : ''} ${current ? 'is-current' : ''}`}
    >
      <button
        type="button"
        className="task-check"
        onClick={onToggle}
        disabled={locked}
        aria-pressed={task.status === 'done'}
        aria-label={locked
          ? `${task.title}: se desbloquea al completar la anterior`
          : task.status === 'done' ? `Reabrir ${task.title}` : `Completar ${task.title}`}
        title={locked ? 'Se desbloquea al completar la anterior' : undefined}
      >
        <Icon name={locked ? 'lock' : 'check'} size={locked ? 11 : 12} strokeWidth={locked ? 2 : 2.6} />
      </button>

      <button type="button" className="task-open" onClick={onOpen} title={task.title}>
        <span className="task-open-title">{task.title}</span>
        <span className="task-open-meta">
          {current ? <span className="meta-next">Siguiente</span> : null}
          {task.urgent ? <Icon name="bolt" size={11} className="meta-urgent" /> : null}
          <span className="meta-priority" style={{ background: priority?.color }} title={`Prioridad ${priority?.label}`} />
          {task.status !== 'not_started' && task.status !== 'done' ? (
            <span className="meta-status" style={{ "--status-color": STATUS_MAP[task.status]?.color }}>
              {STATUS_MAP[task.status]?.label}
            </span>
          ) : null}
          {task.due ? (
            <span className={`meta-due ${overdue ? 'is-overdue' : ''}`}>
              <Icon name="calendar" size={10} />
              {formatDueDate(task.due)}
            </span>
          ) : null}
          {task.tags?.slice(0, 2).map((tag) => (
            <span key={tag} className="meta-tag">#{tag}</span>
          ))}
          {task.tags?.length > 2 ? <span className="meta-tag is-more">+{task.tags.length - 2}</span> : null}
          {subtaskCount ? <span className="meta-subtasks">{subtaskCount} sub</span> : null}
        </span>
      </button>
      <IconButton
        icon="trash"
        size={13}
        tone="danger"
        label={`Eliminar tarea ${task.title}`}
        className="task-delete-button"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onDelete}
      />
    </li>
  );
}

function SectionCard({
  section,
  tasks,
  children,
  nested = false,
  board = false,
  pinned = false,
  accent: accentProp,
  subtaskCounts,
  hiddenCount,
  stats,
  selected,
  dimmed,
  selectedTaskId,
  onPointerDownHeader,
  onResizePointerDown,
  onSelectSection,
  onSelectTask,
  onToggleTask,
  onDeleteTask,
  onCreateTask,
  onAddChild,
  onToggleCollapse,
  onRename,
  onDeleteSection,
  onDuplicate,
  onResetSection,
  onEditBehavior,
  shopping = null,
  onSkipTask,
  onOpenShopping,
}) {
  const [draft, setDraft] = useState('');
  const accent = accentProp || section.color || 'var(--accent)';
  const behavior = normalizeBehavior(section.behavior);
  // Lista de compras: «list:porComprar:enCarro:hoyNo» en la raíz, «aisle» en sus pasillos.
  const shoppingList = shopping?.startsWith('list') ? shopping.split(':').slice(1).map(Number) : null;
  const isShopping = Boolean(shopping);
  const resettable = isResettable(behavior) && !shoppingList;
  const summary = useMemo(
    () => (resettable ? behaviorSummary(section, tasks, new Date()) : null),
    [resettable, section, tasks],
  );
  const sequence = useMemo(
    () => (behavior.mode === 'sequence' ? sequenceState(tasks.filter((task) => !task.parentId)) : null),
    [behavior.mode, tasks],
  );

  const submit = (event) => {
    event.preventDefault();
    const value = draft.trim();
    if (!value) return;
    onCreateTask(section.id, value);
    setDraft('');
  };

  const isStaticCard = nested || board || pinned;
  return (
    <article
      className={`section-card ${nested ? 'is-nested' : 'is-root'} ${pinned ? 'is-pinned' : ''} ${section.origin === 'keison' ? 'is-keison' : ''} ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''} ${isShopping ? `is-shopping is-shopping-${shoppingList ? 'list' : 'aisle'}` : ''}`}
      style={{
        ...(isStaticCard ? {} : { left: section.x, top: section.y, width: section.width }),
        '--card-accent': accent,
      }}
      data-section-id={section.id}
      onPointerDown={(event) => {
        onSelectSection(section.id);
        if (nested) event.stopPropagation();
      }}
    >
      {!nested ? <span className="card-pin" aria-hidden="true"><i /></span> : null}
      <header
        className="card-header"
        onPointerDown={(event) => {
          if (nested) {
            event.stopPropagation();
            onSelectSection(section.id);
          } else if (pinned) {
            onSelectSection(section.id);
          } else {
            onPointerDownHeader(event, section.id);
          }
        }}
      >
        {isStaticCard ? <span className="nested-card-marker" aria-hidden="true" /> : (
          <span className="card-grip" aria-hidden="true">
            <Icon name="grip" size={14} />
          </span>
        )}

        {section.icon || isShopping ? (
          <CategoryIcon
            icon={section.icon || (shoppingList ? LIST_ICON : aisleIcon(section.title))}
            size={nested ? 20 : 24}
            className="card-icon"
          />
        ) : null}
        <LiveInput
          className="card-title"
          value={section.title}
          onCommit={(value) => onRename(section.id, value)}
          aria-label={`Nombre de la categoría ${section.title}`}
          // Editar el título no arrastra la tarjeta, pero sí la muestra en Detalles.
          onPointerDown={(event) => {
            event.stopPropagation();
            onSelectSection(section.id);
          }}
        />

        {section.origin === 'keison' ? (
          <span className="card-keison-tag" title="Cuadro automático gestionado por KEISON">
            KEISON
          </span>
        ) : null}

        <span className="card-count" title={`${stats.done} de ${stats.total} tareas completadas`}>
          {stats.done}/{stats.total}
        </span>

        <IconButton
          icon={section.collapsed ? 'chevronRight' : 'chevronDown'}
          size={14}
          label={section.collapsed ? 'Desplegar la tarjeta' : 'Plegar la tarjeta'}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onToggleCollapse(section.id)}
        />
        <Menu
          label={`Acciones de ${section.title}`}
          width={220}
          trigger={(props) => (
            <IconButton
              {...props}
              icon="moreHorizontal"
              size={14}
              className="card-menu-trigger"
              label={`Más acciones de ${section.title}`}
              onPointerDown={(event) => event.stopPropagation()}
            />
          )}
          items={[
            {
              id: 'task',
              label: 'Añadir tarea',
              icon: 'plus',
              onSelect: () => {
                if (section.collapsed) onToggleCollapse(section.id);
                window.setTimeout(() => document.querySelector(`[data-compose-for="${section.id}"]`)?.focus(), 60);
              },
            },
            { id: 'child', label: 'Añadir subcategoría', icon: 'layers', onSelect: () => onAddChild(section.id) },
            ...(onEditBehavior ? [{ id: 'behavior', label: 'Comportamiento…', icon: 'repeat', onSelect: () => onEditBehavior(section.id) }] : []),
            ...(resettable && onResetSection ? [{
              id: 'reset',
              label: behavior.mode === 'checklist' ? 'Nueva ronda' : behavior.mode === 'sequence' ? 'Reiniciar la ruta' : 'Reiniciar ahora',
              icon: 'restore',
              onSelect: () => onResetSection(section.id),
            }] : []),
            ...(onDuplicate ? [{ id: 'duplicate', label: 'Duplicar', icon: 'copy', onSelect: () => onDuplicate(section.id) }] : []),
            { type: 'separator', id: 'sep' },
            { id: 'delete', label: 'Eliminar', icon: 'trash', danger: true, onSelect: () => onDeleteSection(section.id) },
          ]}
        />
      </header>

      {section.collapsed ? null : (
        <>
          <ProgressBar value={stats.progress} tone={accent} />

          {shoppingList ? (
            <div className="shop-summary">
              <dl className="shop-totals">
                <div><dt>Por comprar</dt><dd>{shoppingList[0]}</dd></div>
                <div><dt>En el carro</dt><dd>{shoppingList[1]}</dd></div>
                {shoppingList[2] ? <div><dt>Hoy no</dt><dd>{shoppingList[2]}</dd></div> : null}
              </dl>
              <div className="shop-summary-actions">
                <button
                  type="button"
                  className="shop-go"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onOpenShopping?.(section.id)}
                >
                  <Icon name="cart" size={14} /> Ir al súper
                </button>
                {shoppingList[1] || shoppingList[2] ? (
                  <button
                    type="button"
                    className="shop-finish"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => onResetSection?.(section.id)}
                    title="Todo vuelve a «por comprar» para la próxima vez"
                  >
                    <Icon name="restore" size={13} /> Terminar compra
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {resettable ? (
            <div className="card-behavior" data-mode={behavior.mode}>
              <button
                type="button"
                className="card-behavior-badge"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => onEditBehavior?.(section.id)}
                title={`${BEHAVIOR_MAP[behavior.mode].label}: cambiar el comportamiento`}
              >
                <Icon name={BEHAVIOR_MAP[behavior.mode].icon} size={12} />
                {behaviorBadge(behavior)}
              </button>
              {behavior.mode === 'sequence' ? (
                <span className="card-behavior-meta">
                  {sequence.currentId ? `Paso ${sequence.step} de ${tasks.filter((task) => !task.parentId).length}` : '¡Ruta completada!'}
                </span>
              ) : (
                <span className={`card-behavior-meta ${summary.met ? 'is-met' : ''}`}>
                  {summary.done}/{summary.goal || summary.total} {thisPeriodLabel(behavior.mode)}
                  {summary.streak ? <span className="card-behavior-streak"> · 🔥 {summary.streak}</span> : null}
                </span>
              )}
              {isPeriodic(behavior) && summary.nextReset ? (
                <span className="card-behavior-next" title={`Próximo reinicio: ${summary.nextResetLabel}`}>
                  <Icon name="clock" size={11} /> {summary.nextResetRelative}
                </span>
              ) : behavior.mode === 'checklist' && summary.done ? (
                <button
                  type="button"
                  className="card-behavior-reset"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onResetSection?.(section.id)}
                >
                  <Icon name="restore" size={11} /> Nueva ronda
                </button>
              ) : null}
            </div>
          ) : null}

          {tasks.length && isShopping ? (
            <ul className="card-tasks shop-items">
              {sortForShopping(tasks).map((task) => (
                <ShoppingItem
                  key={task.id}
                  task={task}
                  selected={selectedTaskId === task.id}
                  onToggle={() => onToggleTask(task.id)}
                  onSkip={() => onSkipTask?.(task.id)}
                  onOpen={() => onSelectTask(task.id, section.id)}
                  onDelete={() => onDeleteTask(task.id)}
                />
              ))}
            </ul>
          ) : tasks.length ? (
            <ul className="card-tasks">
              {tasks.map((task) => (
                <TaskLine
                  key={task.id}
                  task={task}
                  subtaskCount={subtaskCounts?.[task.id] ?? 0}
                  selected={selectedTaskId === task.id}
                  locked={sequence?.locked.has(task.id) ?? false}
                  current={sequence?.currentId === task.id}
                  onToggle={() => onToggleTask(task.id)}
                  onOpen={() => onSelectTask(task.id, section.id)}
                  onDelete={() => onDeleteTask(task.id)}
                />
              ))}
            </ul>
          ) : shoppingList && stats.children ? null : (
            <p className="card-empty">
              {hiddenCount
                ? 'Ninguna tarea coincide con el filtro.'
                : isShopping ? 'Sin productos todavía.' : 'Sin tareas todavía.'}
            </p>
          )}

          {hiddenCount ? <p className="card-hidden-note">{hiddenCount} ocultas por el filtro</p> : null}

          <form className="card-compose" onSubmit={submit}>
            <Icon name="plus" size={13} />
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => event.stopPropagation()}
              data-compose-for={section.id}
              placeholder={isShopping ? 'Añadir producto · ej.: 2 kg tomates' : 'Añadir tarea y pulsar Enter'}
              aria-label={`Añadir una tarea a ${section.title}`}
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label={`Crear tarea en ${section.title}`}
              title="Crear tarea"
            >
              <Icon name="check" size={13} />
            </button>
          </form>

          <footer className="card-footer">
            <button type="button" className="card-footer-action" onClick={() => onAddChild(section.id)}>
              <Icon name="layers" size={13} />
              {isShopping ? 'Añadir pasillo' : 'Añadir subcategoría'}
            </button>
            {stats.children ? (
              <span className="card-children-count">
                {stats.children} {isShopping
                  ? (stats.children === 1 ? 'pasillo' : 'pasillos')
                  : (stats.children === 1 ? 'subcategoría' : 'subcategorías')}
              </span>
            ) : null}
          </footer>
          {children}
        </>
      )}

      {isStaticCard ? null : (
        <span
          className="card-resize"
          role="separator"
          aria-label="Ajustar el ancho de la tarjeta"
          onPointerDown={(event) => onResizePointerDown(event, section.id)}
        />
      )}
    </article>
  );
}

export default SectionCard;
