/**
 * Panel izquierdo — ESTRUCTURA.
 *
 * Es el único sitio desde el que se crean secciones raíz y desde el que se
 * recorre el árbol completo. El lienzo organiza en el espacio y el inspector
 * edita en detalle; aquí se navega y se construye la jerarquía.
 */

import { useMemo } from 'react';

import Icon from './Icon';
import { Button, Chip, IconButton, Menu, ProgressBar, SearchInput, Switch } from './ui';
import { ARRANGE_MODES } from '../lib/layout';
import CategoryIcon from './CategoryIcon';
import { PRIORITIES, STATUSES } from '../lib/constants';
import { COPY } from '../lib/copy';
import { buildAccentMap } from '../lib/palette';
import { buildTreeIndex, childSections, workspaceStats } from '../lib/tree';
import { BEHAVIOR_MAP, normalizeBehavior } from '../lib/behavior';

function SectionNode({
  section,
  sections,
  tasks,
  depth,
  accents,
  index,
  expanded,
  selectedId,
  matchedIds,
  filtersActive,
  onSelect,
  onToggleExpanded,
  onAddChild,
  onDelete,
}) {
  const children = index.childrenByParent.get(section.id) ?? [];
  const stats = index.stats.get(section.id);
  const isOpen = expanded[section.id] ?? depth === 0;
  const dimmed = filtersActive && !matchedIds.has(section.id);

  return (
    <li className="tree-node">
      <div
        className={`tree-row ${selectedId === section.id ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}`}
        style={{ '--depth': depth }}
      >
        <button
          type="button"
          className={`tree-twisty ${children.length ? '' : 'is-leaf'}`}
          onClick={() => onToggleExpanded(section.id)}
          aria-label={isOpen ? 'Plegar' : 'Desplegar'}
          aria-expanded={children.length ? isOpen : undefined}
          disabled={!children.length}
        >
          {children.length ? <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={13} /> : null}
        </button>

        <button type="button" className="tree-label" onClick={() => onSelect(section.id)}>
          {section.icon ? (
            <CategoryIcon icon={section.icon} size={18} color={accents.get(section.id)} className="tree-icon" />
          ) : (
            <span className="tree-dot" style={{ background: accents.get(section.id) }} />
          )}
          <span className="tree-title">{section.title}</span>
          {section.behavior && section.behavior.mode !== 'list' ? (
            <span className="tree-behavior" title={BEHAVIOR_MAP[normalizeBehavior(section.behavior).mode].label}>
              <Icon name={BEHAVIOR_MAP[normalizeBehavior(section.behavior).mode].icon} size={11} />
            </span>
          ) : null}
          {stats.total ? (
            <span className="tree-count" title={`${stats.done} de ${stats.total} completadas`}>
              {stats.done}/{stats.total}
            </span>
          ) : null}
        </button>

        <div className="tree-actions">
          <IconButton
            icon="plus"
            size={13}
            label={`Nueva subcategoría en ${section.title}`}
            onClick={() => onAddChild(section.id)}
          />
          <IconButton
            icon="trash"
            size={13}
            tone="danger"
            label={`Eliminar ${section.title}`}
            onClick={() => onDelete(section.id)}
          />
        </div>
      </div>

      {children.length && isOpen ? (
        <ul className="tree-children">
          {children.map((child) => (
            <SectionNode
              key={child.id}
              section={child}
              sections={sections}
              tasks={tasks}
              depth={depth + 1}
              accents={accents}
              index={index}
              expanded={expanded}
              selectedId={selectedId}
              matchedIds={matchedIds}
              filtersActive={filtersActive}
              onSelect={onSelect}
              onToggleExpanded={onToggleExpanded}
              onAddChild={onAddChild}
              onDelete={onDelete}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Sidebar({
  sections,
  tasks,
  filters,
  view,
  matchedSectionIds,
  filtersActive,
  onSelectSection,
  onToggleExpanded,
  onCreateRoot,
  onCreateChild,
  onDeleteSection,
  onPatchFilters,
  onResetFilters,
  onArrange,
  magnet = true,
  onToggleMagnet,
  focusSlot = null,
}) {
  const roots = useMemo(() => childSections(sections, null), [sections]);
  const manualRoots = useMemo(() => roots.filter((s) => s.origin !== 'keison'), [roots]);
  const keisonRoots = useMemo(() => roots.filter((s) => s.origin === 'keison'), [roots]);
  const stats = useMemo(() => workspaceStats(sections, tasks), [sections, tasks]);
  const accents = useMemo(() => buildAccentMap(sections), [sections]);
  const index = useMemo(() => buildTreeIndex(sections, tasks), [sections, tasks]);

  const toggleIn = (key, value) => {
    const current = filters[key];
    onPatchFilters({
      [key]: current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    });
  };

  return (
    <aside className="sidebar">
      <div className="panel-heading">
        <div>
          <span className="panel-kicker">Estructura</span>
          <h2 className="panel-title">Categorías</h2>
        </div>
        <Button icon="plus" variant="primary" size="sm" onClick={() => onCreateRoot()}>
          Nueva
        </Button>
      </div>

      <div className="sidebar-scroll">
        {roots.length ? (
          <ul className="tree-root">
            {manualRoots.map((section) => (
              <SectionNode
                key={section.id}
                section={section}
                sections={sections}
                tasks={tasks}
                depth={0}
                accents={accents}
                index={index}
                expanded={view.expanded}
                selectedId={view.selectedSectionId}
                matchedIds={matchedSectionIds}
                filtersActive={filtersActive}
                onSelect={onSelectSection}
                onToggleExpanded={onToggleExpanded}
                onAddChild={onCreateChild}
                onDelete={onDeleteSection}
              />
            ))}
            {keisonRoots.length ? (
              <li className="sidebar-keison-divider" role="separator">
                ✨ KEISON · Automático
              </li>
            ) : null}
            {keisonRoots.map((section) => (
              <SectionNode
                key={section.id}
                section={section}
                sections={sections}
                tasks={tasks}
                depth={0}
                accents={accents}
                index={index}
                expanded={view.expanded}
                selectedId={view.selectedSectionId}
                matchedIds={matchedSectionIds}
                filtersActive={filtersActive}
                onSelect={onSelectSection}
                onToggleExpanded={onToggleExpanded}
                onAddChild={onCreateChild}
                onDelete={onDeleteSection}
              />
            ))}
          </ul>
        ) : (
          <p className="sidebar-empty">
            Todavía no hay categorías. Crea la primera con <strong>Nueva</strong> o haciendo doble clic en
            el lienzo.
          </p>
        )}
      </div>

      <details className="sidebar-block" open={filtersActive}>
        <summary>
          <Icon name="filter" size={13} />
          <span>Filtros</span>
          {filtersActive ? <span className="filter-pip" aria-label="Filtros activos" /> : null}
        </summary>

        <div className="sidebar-block-body">
          <SearchInput
            id="structure-filter-input"
            value={filters.query}
            placeholder="Filtrar por texto o #etiqueta"
            onChange={(query) => onPatchFilters({ query })}
            aria-label="Filtrar tareas y categorías"
          />

          <div className="chip-row" role="group" aria-label="Filtrar por estado">
            {STATUSES.map((status) => (
              <Chip
                key={status.id}
                color={status.color}
                selected={filters.statuses.includes(status.id)}
                onClick={() => toggleIn('statuses', status.id)}
              >
                {status.label}
              </Chip>
            ))}
          </div>

          <div className="chip-row" role="group" aria-label="Filtrar por prioridad">
            {PRIORITIES.map((priority) => (
              <Chip
                key={priority.id}
                color={priority.color}
                selected={filters.priorities.includes(priority.id)}
                onClick={() => toggleIn('priorities', priority.id)}
              >
                {priority.label}
              </Chip>
            ))}
          </div>

          <Switch
            checked={filters.urgentOnly}
            onChange={(value) => onPatchFilters({ urgentOnly: value })}
            label={COPY.urgentOnly}
          />
          <Switch
            checked={filters.hideDone}
            onChange={(value) => onPatchFilters({ hideDone: value })}
            label={COPY.hideDone}
          />

          {filtersActive ? (
            <Button icon="close" size="sm" onClick={onResetFilters}>
              Quitar filtros
            </Button>
          ) : null}
        </div>
      </details>

      {focusSlot}
      <div className="sidebar-footer">
        <div className="footer-progress">
          <div className="footer-progress-head">
            <span>Progreso</span>
            <strong>{stats.progress}%</strong>
          </div>
          <ProgressBar value={stats.progress} label="Progreso del mes" />
        </div>

        <dl className="stat-grid">
          <div>
            <dt>Pendientes</dt>
            <dd>{stats.pending}</dd>
          </div>
          <div>
            <dt>{COPY.statusDonePlural}</dt>
            <dd>{stats.done}</dd>
          </div>
          <div className={stats.overdue ? 'is-alert' : ''}>
            <dt>Vencidas</dt>
            <dd>{stats.overdue}</dd>
          </div>
        </dl>

        <Menu
          label="Organizar el lienzo"
          width={290}
          side="top"
          trigger={(props) => (
            <Button {...props} icon="sparkle" variant="secondary" size="sm" disabled={!sections.length}>
              Organizar el lienzo
            </Button>
          )}
          items={[
            { type: 'label', id: 'arrange-label', label: 'Distribución automática' },
            ...ARRANGE_MODES.map((mode) => ({
              id: mode.id,
              label: mode.label,
              description: mode.description,
              icon: mode.icon,
              onSelect: () => onArrange?.(mode.id),
            })),
            { type: 'separator', id: 'arrange-sep' },
            {
              id: 'magnet',
              label: 'Guías magnéticas',
              description: magnet
                ? 'Al arrastrar, las tarjetas se alinean y guardan el mismo espacio. Alt para soltar libre.'
                : 'Desactivadas: las tarjetas se mueven libremente.',
              icon: 'target',
              badge: magnet ? 'Sí' : 'No',
              keepOpen: true,
              onSelect: () => onToggleMagnet?.(),
            },
          ]}
        />
      </div>
    </aside>
  );
}

export default Sidebar;
