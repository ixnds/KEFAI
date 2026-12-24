import { useEffect, useState } from 'react';

/**
 * Schema-driven renderer for KEFAI DynamicWidget records.
 * Supports: status, kpi, checklist (with PostgreSQL persistence), notes, quick_actions, feed, custom.
 */
function DynamicWidgetCard({ widget, health, onRunCommand, onToggleChecklist }) {
  const cfg = widget.config_json || {};
  const completedKey = JSON.stringify(cfg.completed || []);
  const [checkedItems, setCheckedItems] = useState(() => new Set(cfg.completed || []));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCheckedItems(new Set(cfg.completed || []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widget.id, completedKey]);

  const toggleItem = async (label) => {
    const previous = new Set(checkedItems);
    const next = new Set(checkedItems);
    if (next.has(label)) next.delete(label);
    else next.add(label);
    setCheckedItems(next);

    if (!onToggleChecklist) return;
    setSaving(true);
    try {
      await onToggleChecklist(widget, [...next]);
    } catch {
      setCheckedItems(previous);
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className={`kefai-widget-card kefai-widget--${widget.type}`}>
      <header className="kefai-widget-head">
        <span className="kefai-widget-type">{widget.type.replace('_', ' ')}</span>
        <span className="kefai-widget-policy">{saving ? 'guardando…' : widget.refresh_policy || 'manual'}</span>
      </header>
      <h4 className="kefai-widget-title">{widget.title || 'Widget modular'}</h4>

      {widget.type === 'status' ? (
        <div className="kefai-widget-pills">
          <span className={`kefai-pill ${health?.database?.ok ? 'is-ok' : 'is-warn'}`}>
            DB: {health?.database?.engine || 'sqlite'}
          </span>
          <span className={`kefai-pill ${health?.gemini?.configured ? 'is-ok' : 'is-neutral'}`}>
            {health?.gemini?.configured ? health.gemini.model : 'Fallback local'}
          </span>
          <span className="kefai-pill is-neutral">v{health?.version || '2.4'}</span>
        </div>
      ) : null}

      {widget.type === 'kpi' ? (
        <div className="kefai-widget-kpi">
          <strong>{cfg.value ?? '—'}</strong>
          <span>{cfg.unit || cfg.subtitle || cfg.currency || 'Métrica activa'}</span>
        </div>
      ) : null}

      {widget.type === 'checklist' ? (
        <ul className="kefai-widget-checklist">
          {(Array.isArray(cfg.items) && cfg.items.length
            ? cfg.items
            : ['Revisar prioridades', 'Sincronizar KEFAI_HUB']
          ).map((item) => {
            const label = typeof item === 'string' ? item : item?.label || String(item);
            const done = checkedItems.has(label);
            return (
              <li key={label}>
                <label className={done ? 'is-done' : undefined}>
                  <input
                    type="checkbox"
                    checked={done}
                    disabled={saving}
                    onChange={() => toggleItem(label)}
                  />
                  <span>{label}</span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}

      {widget.type === 'quick_actions' ? (
        <div className="kefai-widget-actions">
          {(Array.isArray(cfg.actions) && cfg.actions.length
            ? cfg.actions
            : [{ label: 'Estado del sistema', command: 'estado del proyecto' }]
          ).map((act) => (
            <button
              key={act.label}
              type="button"
              className="kefai-cmd-chip"
              onClick={() => onRunCommand?.(act.command || act.label)}
            >
              {act.label}
            </button>
          ))}
        </div>
      ) : null}

      {widget.type === 'notes' || widget.type === 'feed' || widget.type === 'custom' ? (
        <p className="kefai-widget-body">
          {cfg.text || cfg.description || JSON.stringify(cfg).slice(0, 140)}
        </p>
      ) : null}
    </article>
  );
}

export default DynamicWidgetCard;
