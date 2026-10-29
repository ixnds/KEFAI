/**
 * Modo súper: la lista de compras a pantalla completa, pensada para usarla con
 * una mano en el pasillo. Filas grandes (tocar = al carro), pasillos con
 * emoji, lo comprado baja y se atenúa, y «Terminar compra» la deja lista para
 * la próxima vez.
 */

import { useMemo, useState } from 'react';

import Icon from './Icon';
import { Dialog, ProgressBar, Switch } from './ui';
import { LIST_ICON, aisleIcon, itemEmoji, itemState, parseQuantity, shoppingStats, sortForShopping } from '../lib/shopping';
import { buildAccentMap } from '../lib/palette';
import BrandLogo from './BrandLogo';
import CategoryIcon from './CategoryIcon';
import { childSections } from '../lib/tree';

function ShoppingRow({ task, onToggle, onSkip }) {
  const state = itemState(task);
  const { name, quantity } = parseQuantity(task.title);
  return (
    <li className={`shop-row is-${state}`}>
      <button
        type="button"
        className="shop-row-main"
        onClick={onToggle}
        aria-pressed={state === 'cart'}
        aria-label={state === 'cart' ? `Sacar ${name} del carro` : `Echar ${name} al carro`}
      >
        <span className="shop-row-check" aria-hidden="true"><Icon name="check" size={16} strokeWidth={3} /></span>
        <span className="shop-row-emoji" aria-hidden="true">{itemEmoji(name, '🛒')}</span>
        <span className="shop-row-name">{name}</span>
        {quantity ? <span className="shop-qty">{quantity}</span> : null}
      </button>
      {state !== 'cart' ? (
        <button type="button" className="shop-skip" onClick={onSkip}>
          {state === 'skip' ? 'Lo necesito' : 'Hoy no'}
        </button>
      ) : null}
    </li>
  );
}

function ShoppingMode({ open, list, sections, tasks, onClose, onToggle, onSkip, onCreateTask, onFinish }) {
  const [hideCart, setHideCart] = useState(false);
  const [draft, setDraft] = useState('');
  const [aisleId, setAisleId] = useState('');

  // Pasillos en el orden del árbol; los productos sueltos de la lista van en «Otros».
  const aisles = useMemo(() => {
    if (!list) return [];
    const result = [];
    const walk = (parentId, depth) => {
      for (const section of childSections(sections, parentId)) {
        result.push({ section, depth });
        walk(section.id, depth + 1);
      }
    };
    walk(list.id, 0);
    const byAisle = (id) => tasks.filter((task) => task.sectionId === id && !task.parentId);
    const groups = result.map(({ section }) => ({
      id: section.id,
      title: section.title,
      icon: section.icon || aisleIcon(section.title),
      items: byAisle(section.id),
    }));
    const loose = byAisle(list.id);
    return [...(loose.length ? [{ id: list.id, title: 'Otros', icon: list.icon || LIST_ICON, items: loose }] : []), ...groups];
  }, [list, sections, tasks]);

  const all = useMemo(() => aisles.flatMap((aisle) => aisle.items), [aisles]);
  const accents = useMemo(() => buildAccentMap(sections), [sections]);
  const stats = shoppingStats(all);
  const skipped = all.filter((task) => itemState(task) === 'skip');
  const done = stats.toBuy > 0 && stats.needed === 0;
  const targetAisle = aisleId && aisles.some((aisle) => aisle.id === aisleId) ? aisleId : aisles[0]?.id ?? list?.id;

  if (!list) return null;

  const submit = (event) => {
    event.preventDefault();
    const title = draft.trim();
    if (!title || !targetAisle) return;
    onCreateTask(targetAisle, title);
    setDraft('');
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={list.title}
      size="md"
      className="shopping-dialog"
      bodyClassName="shopping-body"
      footer={(
        <div className="shopping-footer">
          <button type="button" className="shopping-finish" onClick={onFinish} disabled={!stats.cart && !skipped.length}>
            <Icon name="check" size={16} /> Terminar compra
          </button>
        </div>
      )}
    >
      <div className={`shopping-progress ${done ? 'is-done' : ''}`}>
        <div>
          <strong className={done ? 'shopping-done-title' : undefined}>
            {done ? <><BrandLogo variant="mark" height={22} className="shopping-done-logo" /> ¡Todo en el carro!</> : `${stats.cart} de ${stats.toBuy} en el carro`}
          </strong>
          <span>{done ? 'Pulsa «Terminar compra» para dejar la lista lista para la próxima vez.' : `Faltan ${stats.needed}`}</span>
        </div>
        <ProgressBar value={stats.progress} tone="var(--success)" />
        <Switch
          className="settings-switch shopping-hide"
          label="Ocultar lo que ya está en el carro"
          checked={hideCart}
          onChange={setHideCart}
        />
      </div>

      {aisles.map((aisle) => {
        const visible = sortForShopping(aisle.items).filter((task) => {
          const state = itemState(task);
          return state !== 'skip' && !(hideCart && state === 'cart');
        });
        const left = aisle.items.filter((task) => itemState(task) === 'needed').length;
        if (!aisle.items.length) return null;
        return (
          <section key={aisle.id} className={`shopping-aisle ${left ? '' : 'is-complete'}`}>
            <header>
              <CategoryIcon icon={aisle.icon} size={34} color={accents.get(aisle.id)} className="shopping-aisle-icon" />
              <h3>{aisle.title}</h3>
              <span className="shopping-aisle-count">{left ? `${left} por comprar` : '✓ Listo'}</span>
            </header>
            {visible.length ? (
              <ul>
                {visible.map((task) => (
                  <ShoppingRow key={task.id} task={task} onToggle={() => onToggle(task.id)} onSkip={() => onSkip(task.id)} />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}

      {skipped.length ? (
        <details className="shopping-skipped">
          <summary>No hace falta esta vez ({skipped.length})</summary>
          <ul>
            {skipped.map((task) => (
              <ShoppingRow key={task.id} task={task} onToggle={() => onToggle(task.id)} onSkip={() => onSkip(task.id)} />
            ))}
          </ul>
        </details>
      ) : null}

      <form className="shopping-add" onSubmit={submit}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Añadir producto · ej.: 2 kg tomates"
          aria-label="Añadir producto"
        />
        {aisles.length > 1 ? (
          <select value={targetAisle} onChange={(event) => setAisleId(event.target.value)} aria-label="Pasillo">
            {aisles.map((aisle) => (
              <option key={aisle.id} value={aisle.id}>{aisle.title}</option>
            ))}
          </select>
        ) : null}
        <button type="submit" disabled={!draft.trim()} aria-label="Añadir producto">
          <Icon name="plus" size={16} />
        </button>
      </form>
    </Dialog>
  );
}

export default ShoppingMode;
