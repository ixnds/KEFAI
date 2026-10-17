import { createId, nowIso } from './utils';

const MONTH_ID_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isMonthId = (value) => typeof value === 'string' && MONTH_ID_PATTERN.test(value);

export const currentMonthId = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

export const nextMonthId = (monthId) => {
  if (!isMonthId(monthId)) return currentMonthId();
  const [year, month] = monthId.split('-').map(Number);
  const date = new Date(year, month, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

const monthFormat = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' });
const monthLabelCache = new Map();

export const monthLabel = (monthId) => {
  if (!isMonthId(monthId)) return monthId;
  if (monthLabelCache.has(monthId)) return monthLabelCache.get(monthId);
  const [year, month] = monthId.split('-').map(Number);
  const label = monthFormat.format(new Date(year, month - 1, 1));
  const result = label.charAt(0).toUpperCase() + label.slice(1);
  monthLabelCache.set(monthId, result);
  return result;
};

export const createMonthSnapshot = (doc, id = doc.activeMonthId) => ({
  id,
  sections: doc.sections,
  tasks: doc.tasks,
  trash: doc.trash,
  view: doc.view,
});

export const syncActiveMonth = (doc) => {
  if (!doc.activeMonthId || !Array.isArray(doc.months)) return doc;

  const snapshot = createMonthSnapshot(doc);
  const exists = doc.months.some((month) => month.id === doc.activeMonthId);
  return {
    ...doc,
    months: exists
      ? doc.months.map((month) => (month.id === doc.activeMonthId ? snapshot : month))
      : [...doc.months, snapshot],
  };
};

const shiftDueDate = (due, monthId) => {
  const match = typeof due === 'string' && due.match(/^\d{4}-\d{2}-(\d{2})$/);
  if (!match || !isMonthId(monthId)) return due ?? null;

  const day = Number(match[1]);
  const [year, month] = monthId.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return `${monthId}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
};

export const createMonthFromTemplate = (template, id) => {
  const sectionIds = new Map(
    template.sections.map((section) => [section.id, createId('sec')]),
  );
  const taskIds = new Map(template.tasks.map((task) => [task.id, createId('task')]));
  const createdAt = nowIso();

  return {
    id,
    sections: template.sections.map((section) => ({
      ...section,
      id: sectionIds.get(section.id),
      parentId: section.parentId ? sectionIds.get(section.parentId) ?? null : null,
      collapsed: false,
      createdAt,
      updatedAt: createdAt,
    })),
    tasks: template.tasks.map((task) => ({
      ...task,
      id: taskIds.get(task.id),
      sectionId: sectionIds.get(task.sectionId),
      parentId: task.parentId ? taskIds.get(task.parentId) ?? null : null,
      status: 'not_started',
      due: shiftDueDate(task.due, id),
      completedAt: null,
      createdAt,
      updatedAt: createdAt,
    })),
    trash: [],
    view: {
      pan: { x: 0, y: 0 },
      zoom: 1,
      selectedSectionId: null,
      selectedTaskId: null,
      sidebarOpen: true,
      inspectorOpen: true,
      expanded: {},
    },
  };
};
