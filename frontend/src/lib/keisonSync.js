/**
 * Motor puro de sincronización KEISON → Lienzo de KEFAI.
 *
 * Garantía arquitectónica:
 * - Las categorías creadas por el usuario (`origin !== 'keison'`) NUNCA se
 *   mezclan, mueven ni sobreescriben al sincronizar cuadros de KEISON.
 * - Todos los cuadros generados por KEISON (`origin: 'keison'`) viven
 *   siempre alineados en su propio carril vertical a la derecha del lienzo.
 */

import { createSection, createTask } from './document';
import { estimateSubtreeHeight, nextOrder } from './tree';
import { clamp, nowIso } from './utils';
import { WORLD_BOUNDS } from './constants';

export const KEISON_LANE_GAP = 112;
export const KEISON_CARD_WIDTH = 320;
export const KEISON_STACK_GAP = 40;

export const isKeisonSection = (section) => section?.origin === 'keison';

function payloadOwnerFlag(briefing, kab) {
  return String(kab?.company || '').toUpperCase() === 'KAB ORGANIZATION'
    || String(briefing?.mode || '') === 'semana';
}

/** Estima de forma conservadora el alto real de una tarjeta KEISON con títulos multilínea. */
function estimateKeisonCardHeight(section, tasks = []) {
  const own = tasks.filter((t) => t.sectionId === section.id && !t.parentId);
  const tasksHeight = own.reduce((sum, task) => {
    const lines = Math.max(1, Math.ceil(String(task.title || '').length / 26));
    return sum + 34 + lines * 20 + 18;
  }, 0);
  return Math.max(220, 178 + tasksHeight);
}

function periodTotalHours(period) {
  if (!period || !Array.isArray(period.shifts)) return 0;
  return Math.round(period.shifts.reduce((acc, s) => acc + (Number(s.hours) || 0), 0) * 100) / 100;
}

/** Calcula la coordenada X del carril derecho de KEISON sin tocar cuadros manuales. */
export function computeKeisonLaneX(sections = []) {
  const manualRoots = sections.filter((s) => !s.parentId && !isKeisonSection(s));
  if (!manualRoots.length) return 400;
  const maxRight = Math.max(...manualRoots.map((s) => (Number(s.x) || 0) + (Number(s.width) || 300)));
  return Math.round(maxRight + KEISON_LANE_GAP);
}

/** Alinea todos los cuadros raíz de KEISON en columna limpia en el carril derecho. */
export function alignKeisonLane(sections = [], tasks = []) {
  const laneX = computeKeisonLaneX(sections);
  const keisonRoots = sections
    .filter((s) => !s.parentId && isKeisonSection(s))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  if (!keisonRoots.length) return sections;

  const updates = new Map();
  let y = 0;
  for (const section of keisonRoots) {
    const width = Math.max(Number(section.width) || KEISON_CARD_WIDTH, 300);
    const h = Math.max(estimateSubtreeHeight(sections, tasks, section), estimateKeisonCardHeight(section, tasks));
    updates.set(section.id, {
      x: clamp(laneX, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX),
      y: clamp(Math.round(y), WORLD_BOUNDS.minY, WORLD_BOUNDS.maxY),
      width,
    });
    y += h + KEISON_STACK_GAP;
  }

  return sections.map((section) => {
    const pos = updates.get(section.id);
    return pos ? { ...section, ...pos } : section;
  });
}

/** Construye las especificaciones de cuadros automáticos KEISON. */
export function buildKeisonCardSpecs({ briefing, kab, doc, mode = 'all', project = null } = {}) {
  const specs = [];

  if (mode === 'single-project' && project) {
    specs.push({
      keisonKey: `keison:proj:${project.id || project.name}`,
      title: `Proyecto · ${project.name}`,
      icon: '🚀',
      color: '#64748b',
      notes: `Seguimiento Antigravity (${project.repo || 'workspace'}) · Estado: ${project.status}`,
      tasks: [
        {
          keisonItemKey: `proj:${project.id}:next`,
          title: `Siguiente paso: ${project.nextStep}`,
          notes: `Estado: ${project.status} · Repositorio/Hub: ${project.repo || 'Antigravity'}`,
          priority: 'high',
          tags: ['keison', 'antigravity'],
        },
        {
          keisonItemKey: `proj:${project.id}:last`,
          title: `Último paso (${project.updatedAt || 'hoy'}): ${project.lastStep}`,
          notes: 'Registro verificado automáticamente por KEISON.',
          priority: 'medium',
          status: 'done',
          tags: ['keison', 'antigravity'],
        },
      ],
    });
    return specs;
  }

  if (mode === 'triage') {
    const today = new Date().toISOString().slice(0, 10);
    const manualIds = new Set((doc?.sections || []).filter((s) => !isKeisonSection(s)).map((s) => s.id));
    const candidates = (doc?.tasks || [])
      .filter((t) => manualIds.has(t.sectionId) && !t.parentId && t.status !== 'done')
      .map((t) => {
        const overdue = Boolean(t.due && t.due < today);
        const score = (overdue ? 100 : 0) + (t.urgent ? 50 : 0) + (t.priority === 'high' ? 20 : t.priority === 'medium' ? 5 : 0);
        return { task: t, overdue, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    specs.push({
      keisonKey: 'keison:triage',
      title: 'Triage de Hoy',
      icon: '⚡',
      color: '#e63950',
      notes: 'Prioridades detectadas automáticamente en tus cuadros manuales.',
      tasks: candidates.length
        ? candidates.map(({ task, overdue }) => ({
            keisonItemKey: `triage:${task.id}`,
            title: `${overdue ? 'Vencida · ' : task.urgent ? 'Urgente · ' : ''}${task.title}`,
            notes: task.notes || 'Detectada por Triage Inteligente de KEISON.',
            priority: overdue || task.urgent ? 'high' : task.priority,
            urgent: Boolean(task.urgent || overdue),
            due: task.due || null,
            tags: ['keison', 'triage'],
          }))
        : [
            {
              keisonItemKey: 'triage:clear',
              title: 'Todo al día: sin tareas urgentes ni vencidas en tus cuadros',
              notes: 'Buen momento para avanzar en tu proyecto principal o revisar tu Brief diario.',
              priority: 'low',
              tags: ['keison', 'triage'],
            },
          ],
    });
    return specs;
  }

  // mode === 'all' (3 cuadros principales en el carril derecho de KEISON)
  const top3 = Array.isArray(briefing?.top3) ? briefing.top3 : [];
  const checks = briefing?.checks || {};
  const urgentEmails = (Array.isArray(briefing?.gmail_urgent) ? briefing.gmail_urgent : []).filter((m) => m?.urgent);
  const pendientesTasks = [
    ...top3.map((item) => ({
      keisonItemKey: `top:${item.id}`,
      title: item.title,
      notes: item.detail || '',
      priority: 'high',
      status: checks[item.id] ? 'done' : 'not_started',
      tags: ['keison', item.pillar || 'hoy'],
    })),
    ...urgentEmails.map((mail, idx) => ({
      keisonItemKey: `gmail:${idx}:${mail.subject?.slice(0, 24) || 'mail'}`,
      title: `Correo urgente: ${mail.subject}`,
      notes: `${mail.sender || ''} — ${mail.summary || ''} ${mail.action ? `→ ${mail.action}` : ''}`.trim(),
      priority: 'high',
      urgent: true,
      tags: ['keison', 'gmail'],
    })),
  ];

  specs.push({
    keisonKey: 'keison:pendientes',
    title: 'Pendientes de Hoy',
    icon: '☀️',
    color: '#e63950',
    notes: 'Generado automáticamente por KEISON desde inBriefing.',
    tasks: pendientesTasks.length
      ? pendientesTasks
      : [{ keisonItemKey: 'top:empty', title: 'Sin pendientes críticos hoy', priority: 'low', tags: ['keison', 'hoy'] }],
  });

  const isOwner = Boolean(payloadOwnerFlag(briefing, kab));
  const projects = Array.isArray(briefing?.antigravity_projects) ? briefing.antigravity_projects : [];
  if (projects.length) {
    specs.push({
      keisonKey: 'keison:proyectos',
      title: isOwner ? 'Proyectos Antigravity' : 'Mis Proyectos',
      icon: '🚀',
      color: '#64748b',
      notes: 'Último paso completado y siguiente acción en cada proyecto.',
      tasks: projects.map((p) => ({
        keisonItemKey: `prj:${p.id || p.name}`,
        title: `${p.name} (${p.status}) → ${p.nextStep}`,
        notes: `Último paso (${p.updatedAt || 'reciente'}): ${p.lastStep}\nSiguiente paso: ${p.nextStep}${p.repo ? `\nReferencia: ${p.repo}` : ''}`,
        priority: /READY|LIVE/i.test(p.status || '') ? 'high' : 'medium',
        tags: ['keison', 'projects'],
      })),
    });
  }

  const periods = Array.isArray(kab?.periods) ? kab.periods : [];
  const activePeriod = periods.find((p) => p.status === 'activo') || periods[0] || null;
  const leads = Array.isArray(briefing?.pipeline?.leads_followup) ? briefing.pipeline.leads_followup : [];
  const kabAndLeadsTasks = [];

  if (activePeriod && (isOwner || (activePeriod.shifts?.length || 0) > 0 || kab?.company)) {
    const hrs = periodTotalHours(activePeriod);
    const labelPrefix = kab?.company ? kab.company : 'Horas';
    kabAndLeadsTasks.push({
      keisonItemKey: `kab:${activePeriod.id}`,
      title: `${labelPrefix} ${activePeriod.period_label}: ${hrs} hrs${activePeriod.payday ? ` · Pago ${activePeriod.payday}` : ''}`,
      notes: `${kab?.recipient_email ? `Destinatario: ${kab.recipient_email} · ` : ''}Turnos registrados: ${activePeriod.shifts?.length || 0}`,
      priority: 'high',
      due: activePeriod.end_date || null,
      tags: ['keison', 'hours'],
    });
  }

  leads.forEach((lead, idx) => {
    kabAndLeadsTasks.push({
      keisonItemKey: `lead:${lead.name || idx}`,
      title: `${lead.name} — ${lead.next_step}`,
      notes: `Estado: ${lead.status || 'Activo'}`,
      priority: 'high',
      tags: ['keison', 'pipeline'],
    });
  });

  if (kabAndLeadsTasks.length) {
    specs.push({
      keisonKey: 'keison:kab-leads',
      title: isOwner ? 'KAB & Leads White Dog' : (kab?.company ? `Horas · ${kab.company}` : 'Registro de Horas'),
      icon: '💼',
      color: '#d49b4b',
      notes: isOwner
        ? 'Resumen automático de quincena KAB Organization y prospectos activos.'
        : 'Resumen automático de tu registro de horas y seguimiento activo.',
      tasks: kabAndLeadsTasks,
    });
  }

  return specs;
}

/** Aplica de forma idempotente los cuadros KEISON y realinea su carril derecho. */
export function applyKeisonSync(doc, payload = {}) {
  const specs = buildKeisonCardSpecs({
    briefing: payload.briefing,
    kab: payload.kab,
    doc,
    mode: payload.mode || 'all',
    project: payload.project || null,
  });

  let sections = [...doc.sections];
  let tasks = [...doc.tasks];
  let createdCount = 0;
  let updatedCount = 0;
  const stamp = nowIso();

  for (const spec of specs) {
    let existing = sections.find((s) => s.keisonKey === spec.keisonKey && !s.parentId);
    if (!existing) {
      const keisonRoots = sections.filter((s) => !s.parentId && isKeisonSection(s));
      existing = createSection({
        parentId: null,
        title: spec.title,
        icon: spec.icon || '',
        notes: spec.notes || '',
        color: spec.color || '#3b6b56',
        width: KEISON_CARD_WIDTH,
        x: computeKeisonLaneX(sections),
        y: 0,
        order: nextOrder(keisonRoots),
        origin: 'keison',
        keisonKey: spec.keisonKey,
      });
      sections.push(existing);
      createdCount += 1;
    } else {
      sections = sections.map((s) => (
        s.id === existing.id
          ? {
              ...s,
              title: spec.title,
              icon: spec.icon || s.icon,
              notes: spec.notes || s.notes,
              color: spec.color || s.color,
              origin: 'keison',
              keisonKey: spec.keisonKey,
              collapsed: false,
              updatedAt: stamp,
            }
          : s
      ));
      updatedCount += 1;
    }

    const sectionId = existing.id;
    const sectionExistingTasks = tasks.filter((t) => t.sectionId === sectionId);
    const manualUserTasks = sectionExistingTasks.filter(
      (t) => !(Array.isArray(t.tags) && t.tags.includes('keison')),
    );
    const autoExisting = sectionExistingTasks.filter(
      (t) => Array.isArray(t.tags) && t.tags.includes('keison'),
    );

    const nextAutoTasks = spec.tasks.map((item, idx) => {
      const prev = autoExisting.find(
        (t) => (item.keisonItemKey && t.keisonItemKey === item.keisonItemKey) || t.title === item.title,
      );
      if (prev) {
        const keepDone = prev.status === 'done' || item.status === 'done';
        return {
          ...prev,
          title: item.title,
          notes: item.notes ?? prev.notes,
          priority: item.priority || prev.priority,
          urgent: Boolean(item.urgent),
          due: item.due !== undefined ? item.due : prev.due,
          tags: item.tags || ['keison'],
          keisonItemKey: item.keisonItemKey,
          status: keepDone ? 'done' : (item.status || 'not_started'),
          completedAt: keepDone ? (prev.completedAt || stamp) : null,
          order: idx,
          updatedAt: stamp,
        };
      }
      const created = createTask({ sectionId, title: item.title, order: idx });
      const isDone = item.status === 'done';
      return {
        ...created,
        notes: item.notes || '',
        priority: item.priority || 'medium',
        urgent: Boolean(item.urgent),
        due: item.due || null,
        tags: item.tags || ['keison'],
        keisonItemKey: item.keisonItemKey,
        status: isDone ? 'done' : 'not_started',
        completedAt: isDone ? stamp : null,
      };
    });

    const otherTasks = tasks.filter((t) => t.sectionId !== sectionId);
    tasks = [...otherTasks, ...nextAutoTasks, ...manualUserTasks];
  }

  sections = alignKeisonLane(sections, tasks);

  return { sections, tasks, createdCount, updatedCount, totalSpecs: specs.length };
}
