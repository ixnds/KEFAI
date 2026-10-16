/**
 * Primitivos de interfaz reutilizables (barrel).
 *
 * Cada primitivo vive en `components/ui/*.jsx` y sus estilos en
 * `styles/components.css`. Importa siempre desde aquí:
 *   import { Button, IconButton, Dialog } from './ui';
 */

export { Button, IconButton } from './ui/Button';
export {
  Input,
  Textarea,
  Select,
  SearchInput,
  Field,
  Switch,
  Checkbox,
  SegmentedControl,
} from './ui/Form';
export {
  Chip,
  Badge,
  Kbd,
  Avatar,
  ProgressBar,
  ProgressRing,
  EmptyState,
  EmptyHint,
} from './ui/Display';
export { Tooltip } from './ui/Tooltip';
export { Spinner } from './ui/Spinner';
export { Dialog, ConfirmDialog, isModalOpen } from './ui/Dialog';
export { Menu, Popover, useFloatingPosition } from './ui/Floating';
export { ToastViewport } from './ui/Toast';
export { LiveInput } from './ui/LiveInput';
export { cx } from './ui/utils';
