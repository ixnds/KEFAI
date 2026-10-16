/**
 * Guía de estilo interna: abre la app con `?styleguide`.
 * Muestra todos los primitivos en sus variantes y estados, los tokens, la
 * escala tipográfica y un selector de tema sobre THEME_PRESETS.
 */

import { useRef, useState } from 'react';

import '../../styles/styleguide.css';
import Icon, { ICON_NAMES } from '../Icon';
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  Chip,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Kbd,
  LiveInput,
  Menu,
  Popover,
  ProgressBar,
  ProgressRing,
  SearchInput,
  SegmentedControl,
  Select,
  Spinner,
  Switch,
  Textarea,
  ToastViewport,
  Tooltip,
} from '../ui';
import { PRIORITIES, SECTION_COLORS, STATUSES, THEME_PRESETS } from '../../lib/constants';
import { SECTION_COLOR_NAMES, modKeyLabel } from '../../lib/copy';
import { contrastRatio, readableOn } from '../../lib/color';
import { useAppearance } from '../../state/useAppearance';
import { useToasts } from '../../state/useToasts';

const TOKEN_GROUPS = [
  {
    title: 'Superficies',
    tokens: ['--bg-app', '--bg-canvas', '--bg-surface', '--bg-raised', '--bg-overlay', '--bg-inset', '--bg-hover', '--bg-active', '--bg-selected'],
  },
  {
    title: 'Texto',
    tokens: ['--text-primary', '--text-secondary', '--text-tertiary', '--text-disabled', '--text-placeholder'],
  },
  {
    title: 'Bordes',
    tokens: ['--border-subtle', '--border-default', '--border-strong', '--focus-ring', '--grid-dot'],
  },
  {
    title: 'Acento y estados',
    tokens: ['--accent', '--accent-2', '--accent-hover', '--accent-subtle', '--accent-border', '--accent-fg', '--danger', '--warning', '--success', '--info', '--danger-subtle', '--warning-subtle', '--success-subtle', '--info-subtle'],
  },
];

const TYPE_RAMP = [
  ['--text-3xl', 'Titular grande', 600],
  ['--text-2xl', 'Estado vacío', 600],
  ['--text-xl', 'Título de diálogo', 600],
  ['--text-lg', 'Cabecera de detalles', 600],
  ['--text-md', 'Título de panel', 600],
  ['--text-base', 'Título de tarjeta', 600],
  ['--text-sm', 'Texto base de la app y botones', 400],
  ['--text-xs', 'Texto secundario y metadatos', 400],
  ['--text-2xs', 'Contadores, insignias y marcas de tiempo', 500],
];

function Section({ title, description, children }) {
  return (
    <section className="sg-section">
      <header className="sg-section-head">
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </header>
      {children}
    </section>
  );
}

function Row({ label, children }) {
  return (
    <div className="sg-row">
      {label ? <span className="sg-row-label">{label}</span> : null}
      <div className="sg-row-items">{children}</div>
    </div>
  );
}

function Styleguide() {
  const [theme, setTheme] = useState(THEME_PRESETS[0]);
  const [density, setDensity] = useState('comfortable');
  const [reduceMotion, setReduceMotion] = useState(false);
  const [customPrimary, setCustomPrimary] = useState(THEME_PRESETS[0].primary);

  const [switchOn, setSwitchOn] = useState(true);
  const [switchOff, setSwitchOff] = useState(false);
  const [checks, setChecks] = useState({ a: true, b: false, c: true, d: false });
  const [status, setStatus] = useState('in_progress');
  const [priority, setPriority] = useState('medium');
  const [view, setView] = useState('canvas');
  const [query, setQuery] = useState('diseño');
  const [chips, setChips] = useState(['in_progress']);
  const [tags, setTags] = useState(['diseño', 'urgente', 'cliente']);
  const [pressed, setPressed] = useState(true);
  const [name, setName] = useState('Mi espacio de trabajo');
  const [notes, setNotes] = useState('Primera línea\nSegunda línea');
  const [textareaValue, setTextareaValue] = useState('Este campo crece con el contenido.');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dangerOpen, setDangerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const dialogInputRef = useRef(null);
  const toasts = useToasts();
  const mod = modKeyLabel();

  useAppearance({
    theme,
    density,
    reduceMotion,
    showGrid: true,
  });

  const toggleChip = (id) =>
    setChips((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  return (
    <div className="sg">
      <header className="sg-header">
        <div>
          <p className="sg-kicker">Sistema visual</p>
          <h1>Guía de estilo</h1>
          <p className="sg-lead">
            Primitivos, tokens y tipografía. Cambia el tema para comprobar que los neutros siguen la superficie.
          </p>
        </div>
        <div className="sg-controls">
          <div className="chip-row" role="group" aria-label="Tema">
            {THEME_PRESETS.map((preset) => (
              <Chip
                key={preset.name}
                color={preset.primary}
                selected={theme.name === preset.name}
                onClick={() => {
                  setTheme(preset);
                  setCustomPrimary(preset.primary);
                }}
              >
                {preset.name}
              </Chip>
            ))}
          </div>
          <div className="sg-inline">
            <label className="sg-color">
              <span>Primario personalizado</span>
              <input
                type="color"
                value={customPrimary}
                onChange={(event) => {
                  setCustomPrimary(event.target.value);
                  setTheme((current) => ({ ...current, name: 'Personalizado', primary: event.target.value }));
                }}
              />
            </label>
            <Button variant="secondary" size="sm" onClick={() => {
              setCustomPrimary('#333333');
              setTheme((current) => ({ ...current, name: 'Personalizado', primary: '#333333' }));
            }}
            >
              Probar #333333
            </Button>
            <Badge tone={contrastRatio(theme.primary, theme.surface) < 3 ? 'warning' : 'success'}>
              Contraste {contrastRatio(theme.primary, theme.surface).toFixed(1)}:1 · texto {readableOn(theme.primary)}
            </Badge>
          </div>
          <div className="sg-inline">
            <SegmentedControl
              label="Densidad"
              size="sm"
              value={density}
              onChange={setDensity}
              options={[{ id: 'comfortable', label: 'Cómoda' }, { id: 'compact', label: 'Compacta' }]}
            />
            <Switch checked={reduceMotion} onChange={setReduceMotion} label="Reducir movimiento" className="sg-switch-inline" />
          </div>
        </div>
      </header>

      <main className="sg-main">
        <Section title="Botones" description="Variantes × tamaños, con icono, cargando y deshabilitado.">
          {['primary', 'secondary', 'ghost', 'danger', 'danger-solid', 'link'].map((variant) => (
            <Row key={variant} label={variant}>
              <Button variant={variant} size="sm" icon="plus">Pequeño</Button>
              <Button variant={variant} icon="plus">Mediano</Button>
              <Button variant={variant} size="lg" iconRight="arrowRight">Grande</Button>
              <Button variant={variant} loading>Guardando</Button>
              <Button variant={variant} disabled>Deshabilitado</Button>
            </Row>
          ))}
          <Row label="Ancho completo">
            <div className="sg-narrow"><Button variant="primary" size="lg" fullWidth>Entrar</Button></div>
          </Row>
        </Section>

        <Section title="Botones de icono" description="Tooltip con retardo al pasar el cursor e inmediato con Tab.">
          <Row label="Tamaños">
            <IconButton icon="plus" label="Pequeño (28)" size="sm" />
            <IconButton icon="plus" label="Mediano (32)" />
            <IconButton icon="plus" label="Grande (40)" size="lg" />
          </Row>
          <Row label="Estados">
            <IconButton
              icon="panelLeft"
              label={pressed ? 'Ocultar Estructura' : 'Mostrar Estructura'}
              pressed={pressed}
              onClick={() => setPressed((value) => !value)}
            />
            <IconButton icon="panelRight" label="No pulsado" pressed={false} />
            <IconButton icon="trash" label="Eliminar" tone="danger" />
            <IconButton icon="undo" label="Deshacer" disabled />
            <IconButton icon="moreHorizontal" label="Más acciones" tooltip="Más acciones (tooltip propio)" />
          </Row>
        </Section>

        <Section title="Campos" description="Input, Textarea, Select y SearchInput comparten .control.">
          <div className="sg-grid">
            <Field label="Nombre" hint="Así aparecerá en el lienzo.">
              <Input placeholder="Escribe un nombre…" />
            </Field>
            <Field label="Con error" error="Este campo es obligatorio.">
              <Input defaultValue="" placeholder="Obligatorio" />
            </Field>
            <Field label="Deshabilitado">
              <Input value="No editable" disabled readOnly />
            </Field>
            <Field label="Fecha límite">
              <Input type="date" defaultValue="2026-10-20" />
            </Field>
            <Field label="Prioridad">
              <Select defaultValue="medium">
                {PRIORITIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </Select>
            </Field>
            <Field label="Buscar">
              <SearchInput value={query} onChange={setQuery} placeholder="Filtrar por texto o #etiqueta" />
            </Field>
            <Field label="Notas (autosize)" hint="Crece hasta 8 líneas.">
              <Textarea autosize minRows={2} maxRows={8} value={textareaValue} onChange={(event) => setTextareaValue(event.target.value)} />
            </Field>
            <Field label="Tamaños">
              <div className="sg-stack">
                <Input size="sm" placeholder="Pequeño" />
                <Input placeholder="Mediano" />
                <Input size="lg" placeholder="Grande" />
              </div>
            </Field>
          </div>
        </Section>

        <Section title="Edición en línea" description="Enter guarda, Escape restaura el valor anterior; las notas permiten quedar vacías.">
          <div className="sg-grid">
            <Field label={`Nombre (guardado: «${name}»)`}>
              <LiveInput className="control" value={name} onCommit={setName} selectOnFocus />
            </Field>
            <Field label={`Notas (guardado: ${notes ? `${notes.length} caracteres` : 'vacío'})`}>
              <LiveInput as="textarea" className="control control--textarea" value={notes} onCommit={setNotes} allowEmpty rows={3} />
            </Field>
          </div>
        </Section>

        <Section title="Interruptores y casillas">
          <div className="sg-grid">
            <div className="sg-stack">
              <Switch checked={switchOn} onChange={setSwitchOn} label="Cuadrícula" description="Ayuda a orientarte en el lienzo." />
              <Switch checked={switchOff} onChange={setSwitchOff} label="Reducir movimiento" />
              <Switch checked label="Deshabilitado (activo)" disabled />
              <Switch checked={false} label="Deshabilitado (inactivo)" disabled />
            </div>
            <div className="sg-stack">
              <Checkbox checked={checks.a} onChange={(value) => setChecks({ ...checks, a: value })} label="Casilla marcada" />
              <Checkbox checked={checks.b} onChange={(value) => setChecks({ ...checks, b: value })} label="Casilla sin marcar" />
              <Checkbox round checked={checks.c} onChange={(value) => setChecks({ ...checks, c: value })} label="Tarea completada (redonda)" />
              <Checkbox round checked={checks.d} onChange={(value) => setChecks({ ...checks, d: value })} label="Tarea pendiente (redonda)" />
              <Checkbox checked label="Deshabilitada" disabled />
            </div>
          </div>
        </Section>

        <Section title="Control segmentado" description="Flechas para moverse; el color tiñe la opción elegida.">
          <Row label="Estado">
            <SegmentedControl label="Estado" value={status} onChange={setStatus} options={STATUSES.map((item) => ({ id: item.id, label: item.label, color: item.color }))} />
          </Row>
          <Row label="Prioridad">
            <SegmentedControl label="Prioridad" size="sm" value={priority} onChange={setPriority} options={PRIORITIES.map((item) => ({ id: item.id, label: item.label, color: item.color }))} />
          </Row>
          <Row label="Iconos">
            <SegmentedControl
              label="Vista"
              value={view}
              onChange={setView}
              options={[
                { id: 'canvas', label: 'Lienzo', icon: 'grid' },
                { id: 'tree', label: 'Estructura', icon: 'tree' },
                { id: 'details', label: 'Detalles', icon: 'panelRight', disabled: true },
              ]}
            />
          </Row>
        </Section>

        <Section title="Chips, insignias y teclas">
          <Row label="Filtros">
            <div className="chip-row sg-chip-demo">
              {STATUSES.map((item) => (
                <Chip key={item.id} color={item.color} selected={chips.includes(item.id)} onClick={() => toggleChip(item.id)}>
                  {item.label}
                </Chip>
              ))}
              {PRIORITIES.map((item) => (
                <Chip key={item.id} color={item.color} selected={chips.includes(item.id)} onClick={() => toggleChip(item.id)}>
                  Prioridad {item.label.toLowerCase()}
                </Chip>
              ))}
            </div>
          </Row>
          <Row label="Eliminables">
            <div className="chip-row">
              {tags.map((tag) => (
                <Chip key={tag} icon="tag" removable onRemove={() => setTags(tags.filter((item) => item !== tag))}>
                  {tag}
                </Chip>
              ))}
              <Chip>Solo lectura</Chip>
            </div>
          </Row>
          <Row label="Insignias">
            {['neutral', 'accent', 'danger', 'warning', 'success', 'info'].map((tone) => (
              <Badge key={tone} tone={tone}>{tone === 'neutral' ? '3/9' : tone}</Badge>
            ))}
            <Badge tone="danger" icon="alert">2 vencidas</Badge>
          </Row>
          <Row label="Teclas">
            <Kbd>{mod}</Kbd><Kbd>K</Kbd><Kbd>⇧</Kbd><Kbd>N</Kbd><Kbd>Esc</Kbd><Kbd>↵</Kbd><Kbd>?</Kbd>
          </Row>
          <Row label="Avatar">
            <Avatar name="tomas@kefai.app" />
            <Avatar name="Ana María" size={36} />
            <Avatar name="x" size={20} />
          </Row>
        </Section>

        <Section title="Progreso">
          <div className="sg-stack sg-narrow">
            <ProgressBar value={0} label="Vacío" />
            <ProgressBar value={35} label="35 %" />
            <ProgressBar value={72} size="md" label="72 % mediano" />
            <ProgressBar value={100} tone={SECTION_COLORS[4]} label="Completo con tono" />
          </div>
          <Row label="Anillos">
            <ProgressRing value={0} />
            <ProgressRing value={40} />
            <ProgressRing value={75} size={40} stroke={4} tone={SECTION_COLORS[2]}>75</ProgressRing>
            <ProgressRing value={100} size={16} stroke={2} />
            <Spinner />
            <Spinner size={24} label="Cargando" />
          </Row>
        </Section>

        <Section title="Superposiciones" description="Diálogos con foco atrapado, menús con flechas y avisos que se pausan al pasar el cursor.">
          <Row label="Diálogos">
            <Button variant="secondary" onClick={() => setDialogOpen(true)}>Abrir diálogo</Button>
            <Button variant="secondary" onClick={() => setConfirmOpen(true)}>Confirmación</Button>
            <Button variant="danger" onClick={() => setDangerOpen(true)}>Confirmación peligrosa</Button>
            <Button variant="secondary" onClick={() => setPaletteOpen(true)}>Variante paleta</Button>
          </Row>
          <Row label="Menú y popover">
            <Menu
              label="Acciones de la categoría"
              trigger={(props) => <IconButton {...props} icon="moreHorizontal" label="Más acciones" />}
              items={[
                { type: 'label', label: 'Categoría' },
                { id: 'sub', label: 'Añadir subcategoría', icon: 'layers', shortcut: ['⇧', 'N'] },
                { id: 'task', label: 'Añadir tarea', icon: 'plus', shortcut: 'T' },
                { id: 'dup', label: 'Duplicar', icon: 'copy', shortcut: [mod, 'D'] },
                { id: 'disabled', label: 'Subir', icon: 'arrowUp', disabled: true, description: 'Ya es la primera' },
                { type: 'separator' },
                { id: 'delete', label: 'Eliminar', icon: 'trash', danger: true, onSelect: () => toasts.notify({ message: '«Diseño» se movió a la papelera', tone: 'info', action: { label: 'Deshacer', onClick: () => {} } }) },
              ]}
            />
            <Menu
              align="start"
              trigger={(props) => <Button {...props} variant="primary" icon="plus" iconRight="chevronDown">Nueva</Button>}
              items={[
                { id: 'cat', label: 'Nueva categoría', icon: 'folder', shortcut: 'N' },
                { id: 'subcat', label: 'Nueva subcategoría', icon: 'layers', shortcut: ['⇧', 'N'], disabled: true, description: 'Selecciona una categoría' },
                { id: 'task', label: 'Nueva tarea', icon: 'check', shortcut: 'T' },
              ]}
            />
            <Popover
              label="Estado del guardado"
              trigger={(props) => <Button {...props} variant="ghost" size="sm" icon="cloudCheck">Sincronizado · hace 2 min</Button>}
            >
              {({ close }) => (
                <div className="sg-stack">
                  <strong>Sincronizado</strong>
                  <span className="sg-muted">Último guardado hace 2 min en tu cuenta.</span>
                  <Button variant="secondary" size="sm" icon="refresh" onClick={close}>Reintentar</Button>
                </div>
              )}
            </Popover>
            <Tooltip content="Tooltip sobre un elemento cualquiera">
              <Button variant="ghost">Pasa el cursor</Button>
            </Tooltip>
          </Row>
          <Row label="Avisos">
            <Button variant="secondary" onClick={() => toasts.notify({ message: 'Respaldo descargado correctamente.', tone: 'success' })}>Éxito</Button>
            <Button variant="secondary" onClick={() => toasts.notify({ message: 'Hay cambios en otro dispositivo.', tone: 'info', action: { label: 'Ver', onClick: () => {} } })}>Info con acción</Button>
            <Button variant="secondary" onClick={() => toasts.notify({ message: 'Sin conexión · cambios guardados aquí', tone: 'warning' })}>Advertencia</Button>
            <Button variant="secondary" onClick={() => toasts.notify({ message: 'No se pudo importar. Comprueba que el archivo sea un JSON válido.', tone: 'error' })}>Error (8 s)</Button>
          </Row>
        </Section>

        <Section title="Estados vacíos">
          <div className="sg-grid">
            <div className="sg-card">
              <EmptyState icon="inbox" title="La papelera está vacía">
                Los elementos eliminados aparecerán aquí durante 30 días.
              </EmptyState>
            </div>
            <div className="sg-card">
              <EmptyState icon="folder" title="Sin categorías" compact action={<Button variant="primary" size="sm" icon="plus">Nueva categoría</Button>}>
                Crea la primera para empezar.
              </EmptyState>
            </div>
            <div className="sg-card sg-card--wide">
              <EmptyState
                icon="layers"
                size="lg"
                title="Tu espacio de trabajo está vacío"
                action={(
                  <>
                    <Button variant="primary" icon="plus">Crea tu primera categoría</Button>
                    <Button variant="secondary" icon="sparkle">Ver un ejemplo</Button>
                  </>
                )}
              >
                Organiza tu mes en un lienzo visual.
              </EmptyState>
            </div>
          </div>
        </Section>

        <Section title="Tokens" description="Todos los neutros se derivan de la superficie del tema activo.">
          {TOKEN_GROUPS.map((group) => (
            <div key={group.title} className="sg-token-group">
              <h3>{group.title}</h3>
              <div className="sg-swatches">
                {group.tokens.map((token) => (
                  <div key={token} className="sg-swatch">
                    <span className="sg-swatch-color" style={{ background: `var(${token})` }} />
                    <code>{token}</code>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className="sg-token-group">
            <h3>Colores de categoría</h3>
            <div className="sg-swatches">
              {SECTION_COLORS.map((color, index) => (
                <div key={color || 'theme'} className="sg-swatch">
                  <span className="sg-swatch-color" style={{ background: color || 'var(--accent)' }} />
                  <code>{SECTION_COLOR_NAMES[index]}</code>
                </div>
              ))}
            </div>
          </div>
          <div className="sg-token-group">
            <h3>Elevación</h3>
            <div className="sg-elevations">
              {[1, 2, 3, 4].map((level) => (
                <div key={level} className="sg-elevation" style={{ boxShadow: `var(--shadow-${level})` }}>
                  --shadow-{level}
                </div>
              ))}
              <div className="sg-elevation" style={{ boxShadow: 'var(--ring-selected), var(--shadow-3)' }}>seleccionada</div>
            </div>
          </div>
        </Section>

        <Section title="Tipografía" description="Inter 400/500/600. 11px es el mínimo absoluto.">
          <div className="sg-type">
            <p className="sg-kicker">Kicker · única etiqueta en mayúsculas</p>
            {TYPE_RAMP.map(([token, sample, weight]) => (
              <div key={token} className="sg-type-row">
                <code>{token}</code>
                <span style={{ fontSize: `var(${token})`, fontWeight: weight }}>{sample}</span>
              </div>
            ))}
            <div className="sg-type-row">
              <code>tabular-nums</code>
              <span className="sg-tabular">1.234 · 98 % · 3/9</span>
            </div>
          </div>
        </Section>

        <Section title="Iconos" description="Trazo 1.7 en rejilla de 24.">
          <div className="sg-icons">
            {ICON_NAMES.map((iconName) => (
              <div key={iconName} className="sg-icon">
                <Icon name={iconName} size={20} />
                <code>{iconName}</code>
              </div>
            ))}
          </div>
        </Section>
      </main>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Personalizar"
        description="Estos ajustes se guardan con tu cuenta."
        size="md"
        initialFocusRef={dialogInputRef}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variant="primary" onClick={() => setDialogOpen(false)}>Guardar</Button>
          </>
        )}
      >
        <div className="sg-stack">
          <Field label="Nombre del espacio de trabajo">
            <Input ref={dialogInputRef} defaultValue="Mi espacio de trabajo" />
          </Field>
          <Switch checked={switchOn} onChange={setSwitchOn} label="Cuadrícula" description="Tab y Shift+Tab se quedan dentro del diálogo." />
          <Menu
            align="start"
            trigger={(props) => <Button {...props} variant="secondary" iconRight="chevronDown">Menú dentro del diálogo</Button>}
            items={[{ id: 'a', label: 'Opción A' }, { id: 'b', label: 'Opción B' }]}
          />
        </div>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        title="Crear noviembre 2026"
        body="Usa octubre como plantilla: copiaremos categorías y tareas (sin completar) al nuevo mes."
        confirmLabel="Guardar plantilla y crear"
        onConfirm={() => setConfirmOpen(false)}
        onCancel={() => setConfirmOpen(false)}
      />
      <ConfirmDialog
        open={dangerOpen}
        tone="danger"
        title="Reemplazar todo tu espacio de trabajo"
        body="Se reemplazarán 3 meses, 12 categorías y 48 tareas. Esta acción se puede deshacer desde el aviso."
        confirmLabel="Descargar respaldo y reemplazar"
        secondaryAction={{ label: 'Reemplazar sin respaldo', tone: 'danger', onClick: () => setDangerOpen(false) }}
        onConfirm={() => setDangerOpen(false)}
        onCancel={() => setDangerOpen(false)}
      />
      <Dialog open={paletteOpen} onClose={() => setPaletteOpen(false)} variant="palette" hideClose ariaLabel="Buscar">
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar categorías, tareas o acciones…" data-autofocus />
        <p className="sg-muted sg-palette-hint">
          <Kbd>↑</Kbd><Kbd>↓</Kbd> navegar · <Kbd>↵</Kbd> abrir · <Kbd>Esc</Kbd> cerrar
        </p>
      </Dialog>
      <ToastViewport toasts={toasts.toasts} onDismiss={toasts.dismiss} onPause={toasts.pause} onResume={toasts.resume} />
    </div>
  );
}

export default Styleguide;
