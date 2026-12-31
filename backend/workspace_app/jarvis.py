"""KEFAI Jarvis AI Orchestration Engine (Gemini Interactions API + Pydantic Guardrails).

Implements:
- Strict Pydantic validation for all tool inputs and structured outputs.
- Allowlisted Function Calling tools (`create_section`, `update_section`,
  `delete_section`, `upsert_widget`, `save_memory`, `trigger_automation`,
  `get_project_status`, `add_workspace_task`).
- Explicit confirmation / dry-run protection for destructive actions.
- Exponential backoff retries, bounded timeouts, and zero-secret logging.
- Deterministic local fallback parser when GEMINI_API_KEY is not configured.
"""

from __future__ import annotations

import json
import logging
import re
import time
import uuid
from os import environ
from typing import Any, Literal

from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone
from django.utils.text import slugify
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from . import connectors, quick_add
from .history import maybe_snapshot_before_save, validate_document
from .models import (
    AssistantMemory,
    AutomationFlow,
    CommandLog,
    DynamicSection,
    DynamicWidget,
    WorkspaceDocument,
)

logger = logging.getLogger('kefai.jarvis')

MAX_COMMAND_CHARS = 2000
MAX_TOOL_ROUNDS = 4
GEMINI_TIMEOUT_MS = 20_000
MAX_RETRIES = 3

DESTRUCTIVE_TOOLS = frozenset({'delete_section'})
ALLOWED_WIDGET_TYPES = frozenset({'kpi', 'checklist', 'notes', 'quick_actions', 'feed', 'status', 'custom'})

SYSTEM_INSTRUCTION = (
    'Eres KEISON, el sistema operativo personal modular de Tomás dentro de KEFAI. '
    'Respondes en español claro, conciso y accionable. '
    'Usa las herramientas permitidas para crear o actualizar secciones dinámicas, '
    'widgets, memoria del asistente, tareas del lienzo y automatizaciones. '
    'Nunca inventes datos ni claves secretas. '
    'Para acciones destructivas como delete_section, explica qué se eliminaría y '
    'respeta siempre la confirmación explícita.'
)


# ---------------------------------------------------------------------------
# Strict Pydantic input schemas
# ---------------------------------------------------------------------------


class StrictSchema(BaseModel):
    model_config = ConfigDict(extra='forbid')


class CreateSectionArgs(StrictSchema):
    title: str = Field(min_length=1, max_length=200)
    slug: str | None = Field(default=None, max_length=120)
    icon: str = Field(default='sparkles', max_length=80)
    layout_json: dict[str, Any] = Field(default_factory=dict)
    sort_order: int = Field(default=0, ge=-1000, le=10000)
    metadata_json: dict[str, Any] = Field(default_factory=dict)
    sync_to_canvas: bool = Field(default=True)

    @field_validator('title', 'icon')
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()


class UpdateSectionArgs(StrictSchema):
    slug_or_id: str = Field(min_length=1, max_length=120)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    icon: str | None = Field(default=None, max_length=80)
    layout_json: dict[str, Any] | None = None
    sort_order: int | None = Field(default=None, ge=-1000, le=10000)
    is_enabled: bool | None = None
    metadata_json: dict[str, Any] | None = None


class DeleteSectionArgs(StrictSchema):
    slug_or_id: str = Field(min_length=1, max_length=120)
    confirm: bool = Field(default=False)


class UpsertWidgetArgs(StrictSchema):
    section_slug: str = Field(min_length=1, max_length=120)
    widget_id: str | None = Field(default=None, max_length=64)
    type: Literal['kpi', 'checklist', 'notes', 'quick_actions', 'feed', 'status', 'custom'] = 'notes'
    title: str = Field(default='', max_length=200)
    config_json: dict[str, Any] = Field(default_factory=dict)
    data_source_config: dict[str, Any] = Field(default_factory=dict)
    refresh_policy: Literal['manual', 'on_open', 'interval_5m', 'interval_15m', 'realtime'] = 'manual'
    sort_order: int = Field(default=0, ge=0, le=1000)


class SaveMemoryArgs(StrictSchema):
    category: str = Field(default='general', min_length=1, max_length=80)
    key: str = Field(min_length=1, max_length=120)
    value_json: dict[str, Any] | list[Any] | str | int | float | bool
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    source: str = Field(default='assistant', max_length=80)


class TriggerAutomationArgs(StrictSchema):
    flow_slug_or_name: str = Field(min_length=1, max_length=200)
    dry_run: bool = Field(default=False)
    params: dict[str, Any] = Field(default_factory=dict)


class GetProjectStatusArgs(StrictSchema):
    include_memory_summary: bool = Field(default=True)


class AddWorkspaceTaskArgs(StrictSchema):
    title: str = Field(min_length=1, max_length=300)
    category: str | None = Field(default=None, max_length=120)
    due: str | None = Field(default=None, max_length=32)


class ListWorkspaceTasksArgs(StrictSchema):
    category: str | None = Field(default=None, max_length=120)
    pending_only: bool = Field(default=True)


class CompleteWorkspaceTaskArgs(StrictSchema):
    query: str = Field(min_length=1, max_length=200)
    category: str | None = Field(default=None, max_length=120)


class OpenKefaiArgs(StrictSchema):
    category: str | None = Field(default=None, max_length=120)


class ReadCalendarTodayArgs(StrictSchema):
    days_ahead: int = Field(default=1, ge=1, le=14)
    timezone: str = Field(default='America/Santiago', max_length=64)


class CreateCalendarEventArgs(StrictSchema):
    summary: str = Field(min_length=1, max_length=200)
    start_iso: str = Field(min_length=8, max_length=64)
    duration_minutes: int = Field(default=60, ge=15, le=720)
    description: str = Field(default='', max_length=1500)
    location: str = Field(default='', max_length=250)
    timezone: str = Field(default='America/Santiago', max_length=64)


class SummarizeInboxArgs(StrictSchema):
    limit: int = Field(default=8, ge=1, le=20)
    unread_only: bool = Field(default=True)


class SendEmailArgs(StrictSchema):
    to: str = Field(min_length=5, max_length=254)
    subject: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=8000)
    confirm: bool = Field(default=False)


# ---------------------------------------------------------------------------
# Serialization helpers
# ---------------------------------------------------------------------------


def serialize_widget(widget: DynamicWidget) -> dict[str, Any]:
    return {
        'id': str(widget.id),
        'section_id': str(widget.section_id),
        'type': widget.type,
        'title': widget.title,
        'config_json': widget.config_json,
        'data_source_config': widget.data_source_config,
        'refresh_policy': widget.refresh_policy,
        'sort_order': widget.sort_order,
        'updated_at': widget.updated_at.isoformat(),
    }


def serialize_section(section: DynamicSection, include_widgets: bool = True) -> dict[str, Any]:
    payload = {
        'id': str(section.id),
        'slug': section.slug,
        'title': section.title,
        'icon': section.icon,
        'layout_json': section.layout_json,
        'sort_order': section.sort_order,
        'is_enabled': section.is_enabled,
        'metadata_json': section.metadata_json,
        'created_at': section.created_at.isoformat(),
        'updated_at': section.updated_at.isoformat(),
    }
    if include_widgets:
        payload['widgets'] = [serialize_widget(w) for w in section.widgets.all()]
    return payload


def serialize_memory(entry: AssistantMemory) -> dict[str, Any]:
    return {
        'id': str(entry.id),
        'category': entry.category,
        'key': entry.key,
        'value_json': entry.value_json,
        'confidence': entry.confidence,
        'source': entry.source,
        'updated_at': entry.updated_at.isoformat(),
    }


def serialize_flow(flow: AutomationFlow) -> dict[str, Any]:
    return {
        'id': str(flow.id),
        'slug': flow.slug,
        'name': flow.name,
        'description': flow.description,
        'trigger_type': flow.trigger_type,
        'trigger_config_json': flow.trigger_config_json,
        'action_pipeline_json': flow.action_pipeline_json,
        'last_run_at': flow.last_run_at.isoformat() if flow.last_run_at else None,
        'status': flow.status,
        'updated_at': flow.updated_at.isoformat(),
    }


# ---------------------------------------------------------------------------
# Default one-tap automation flows
# ---------------------------------------------------------------------------


DEFAULT_FLOWS = [
    {
        'slug': 'daily-briefing',
        'name': 'Rutina diaria KEFAI',
        'description': 'Resume el estado del workspace, tareas pendientes y actualiza memoria de foco diario.',
        'trigger_type': 'manual',
        'trigger_config_json': {'icon': 'sun', 'quick_action': True},
        'action_pipeline_json': [
            {'tool': 'get_project_status', 'args': {'include_memory_summary': True}},
            {'tool': 'read_calendar_today', 'args': {'days_ahead': 1}},
            {'tool': 'summarize_inbox', 'args': {'limit': 5, 'unread_only': True}},
            {
                'tool': 'save_memory',
                'args': {
                    'category': 'routines',
                    'key': 'last_daily_briefing',
                    'value_json': {'status': 'executed'},
                    'source': 'automation',
                },
            },
        ],
    },
    {
        'slug': 'sync-context',
        'name': 'Sincronizar contexto KEFAI',
        'description': 'Registra un checkpoint del estado actual y verifica secciones activas para sincronización multi-IA.',
        'trigger_type': 'shortcut',
        'trigger_config_json': {'icon': 'refresh', 'quick_action': True},
        'action_pipeline_json': [
            {'tool': 'get_project_status', 'args': {'include_memory_summary': True}},
            {
                'tool': 'save_memory',
                'args': {
                    'category': 'system',
                    'key': 'last_context_checkpoint',
                    'value_json': {'hub': 'KEFAI_HUB', 'synced': True},
                    'source': 'automation',
                },
            },
        ],
    },
    {
        'slug': 'quick-inbox-section',
        'name': 'Asegurar sección Centro Jarvis',
        'description': 'Crea o verifica la sección dinámica «Centro Jarvis» con un widget de estado en vivo.',
        'trigger_type': 'manual',
        'trigger_config_json': {'icon': 'sparkles', 'quick_action': True},
        'action_pipeline_json': [
            {
                'tool': 'create_section',
                'args': {
                    'slug': 'centro-jarvis',
                    'title': 'Centro Jarvis',
                    'icon': 'sparkles',
                    'layout_json': {'columns': 2, 'color': '#f5865f'},
                    'sync_to_canvas': False,
                },
            },
            {
                'tool': 'upsert_widget',
                'args': {
                    'section_slug': 'centro-jarvis',
                    'type': 'status',
                    'title': 'Salud del Sistema',
                    'config_json': {'showGemini': True, 'showDb': True},
                    'data_source_config': {'endpoint': '/api/system/health'},
                    'refresh_policy': 'on_open',
                },
            },
        ],
    },
]


def ensure_default_flows(user) -> list[AutomationFlow]:
    existing = list(AutomationFlow.objects.filter(user=user))
    if existing:
        return existing
    created = []
    for item in DEFAULT_FLOWS:
        flow, _ = AutomationFlow.objects.get_or_create(
            user=user,
            slug=item['slug'],
            defaults={
                'name': item['name'],
                'description': item['description'],
                'trigger_type': item['trigger_type'],
                'trigger_config_json': item['trigger_config_json'],
                'action_pipeline_json': item['action_pipeline_json'],
                'status': 'ready',
            },
        )
        created.append(flow)
    return created


# ---------------------------------------------------------------------------
# Tool lookup & execution (allowlisted, validated, user-scoped)
# ---------------------------------------------------------------------------


def _find_section(user, slug_or_id: str) -> DynamicSection | None:
    cleaned = slug_or_id.strip()
    try:
        uid = uuid.UUID(cleaned)
        found = DynamicSection.objects.filter(user=user, id=uid).first()
        if found is not None:
            return found
    except ValueError:
        pass
    return (
        DynamicSection.objects.filter(user=user, slug=slugify(cleaned)).first()
        or DynamicSection.objects.filter(user=user, title__iexact=cleaned).first()
    )


def _sync_dynamic_section_to_canvas(user, title: str, color: str | None = None) -> bool:
    """Optionally add a matching visual category card into the user's WorkspaceDocument."""
    with transaction.atomic():
        record = WorkspaceDocument.objects.select_for_update().filter(user=user).first()
        if record is None or not isinstance(record.document, dict):
            return False
        doc = record.document
        sections = doc.get('sections')
        if not isinstance(sections, list):
            return False
        lowered = title.strip().lower()
        if any(isinstance(s, dict) and str(s.get('title', '')).strip().lower() == lowered for s in sections):
            return False

        roots = [s for s in sections if isinstance(s, dict) and not s.get('parentId')]
        right_edge = max(
            (float(s.get('x') or 0) + float(s.get('width') or 300) for s in roots),
            default=-60.0,
        )
        now = timezone.now().isoformat().replace('+00:00', 'Z')
        card = {
            'id': f'sec-{uuid.uuid4().hex[:16]}',
            'parentId': None,
            'title': title.strip(),
            'notes': 'Sección creada desde KEISON.',
            'color': color or '#f5865f',
            'x': right_edge + 60,
            'y': 0,
            'width': 300,
            'collapsed': False,
            'order': len(roots),
            'createdAt': now,
            'updatedAt': now,
        }
        doc['sections'] = [*sections, card]
        active = doc.get('activeMonthId')
        months = doc.get('months')
        if isinstance(months, list):
            for month in months:
                if isinstance(month, dict) and month.get('id') == active:
                    month['sections'] = doc['sections']
        if validate_document(doc):
            return False
        maybe_snapshot_before_save(user, record)
        record.document = doc
        record.revision += 1
        record.save(update_fields=['document', 'revision', 'updated_at'])
        return True


def _tool_create_section(user, args: CreateSectionArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    slug = slugify(args.slug or args.title)[:120] or f'section-{uuid.uuid4().hex[:8]}'
    if dry_run:
        return {
            'ok': True,
            'dry_run': True,
            'action': 'create_section',
            'preview': {'slug': slug, 'title': args.title, 'icon': args.icon},
        }
    section, created = DynamicSection.objects.get_or_create(
        user=user,
        slug=slug,
        defaults={
            'title': args.title,
            'icon': args.icon,
            'layout_json': args.layout_json,
            'sort_order': args.sort_order,
            'metadata_json': args.metadata_json,
            'is_enabled': True,
        },
    )
    if not created:
        section.title = args.title
        section.icon = args.icon
        if args.layout_json:
            section.layout_json = {**section.layout_json, **args.layout_json}
        if args.metadata_json:
            section.metadata_json = {**section.metadata_json, **args.metadata_json}
        section.is_enabled = True
        section.save()

    canvas_updated = False
    if args.sync_to_canvas:
        color = args.layout_json.get('color') if isinstance(args.layout_json, dict) else None
        canvas_updated = _sync_dynamic_section_to_canvas(user, section.title, color=color)

    return {
        'ok': True,
        'created': created,
        'workspace_updated': canvas_updated,
        'section': serialize_section(section),
    }


def _tool_update_section(user, args: UpdateSectionArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    section = _find_section(user, args.slug_or_id)
    if section is None:
        return {'ok': False, 'error': f'No se encontró la sección «{args.slug_or_id}».'}
    changes = args.model_dump(exclude={'slug_or_id'}, exclude_none=True)
    if dry_run:
        return {
            'ok': True,
            'dry_run': True,
            'action': 'update_section',
            'target': section.slug,
            'changes': changes,
        }
    for field in ('title', 'icon', 'sort_order', 'is_enabled'):
        if field in changes:
            setattr(section, field, changes[field])
    if 'layout_json' in changes:
        section.layout_json = {**section.layout_json, **changes['layout_json']}
    if 'metadata_json' in changes:
        section.metadata_json = {**section.metadata_json, **changes['metadata_json']}
    section.save()
    return {'ok': True, 'section': serialize_section(section)}


def _tool_delete_section(user, args: DeleteSectionArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    section = _find_section(user, args.slug_or_id)
    if section is None:
        return {'ok': False, 'error': f'No se encontró la sección «{args.slug_or_id}».'}
    widget_count = section.widgets.count()
    explicitly_confirmed = bool(confirm or args.confirm)
    if dry_run or not explicitly_confirmed:
        return {
            'ok': False,
            'confirmation_required': True,
            'destructive': True,
            'action': 'delete_section',
            'preview': {
                'id': str(section.id),
                'slug': section.slug,
                'title': section.title,
                'widgets_affected': widget_count,
            },
            'message': (
                f'Acción destructiva detenida: eliminar «{section.title}» borrará '
                f'{widget_count} widget(s). Reenvía con confirm=true para ejecutar.'
            ),
        }
    snapshot = {'id': str(section.id), 'slug': section.slug, 'title': section.title, 'widgets_deleted': widget_count}
    section.delete()
    return {'ok': True, 'deleted': snapshot}


def _tool_upsert_widget(user, args: UpsertWidgetArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    section = _find_section(user, args.section_slug)
    if section is None:
        return {'ok': False, 'error': f'No se encontró la sección «{args.section_slug}».'}
    if dry_run:
        return {
            'ok': True,
            'dry_run': True,
            'action': 'upsert_widget',
            'section': section.slug,
            'widget': args.model_dump(),
        }
    widget = None
    if args.widget_id:
        try:
            widget = DynamicWidget.objects.filter(user=user, section=section, id=uuid.UUID(args.widget_id)).first()
        except ValueError:
            widget = None
    if widget is None and args.title:
        widget = DynamicWidget.objects.filter(user=user, section=section, title__iexact=args.title).first()

    if widget is None:
        widget = DynamicWidget.objects.create(
            user=user,
            section=section,
            type=args.type,
            title=args.title or args.type.replace('_', ' ').title(),
            config_json=args.config_json,
            data_source_config=args.data_source_config,
            refresh_policy=args.refresh_policy,
            sort_order=args.sort_order,
        )
        created = True
    else:
        widget.type = args.type
        if args.title:
            widget.title = args.title
        widget.config_json = {**widget.config_json, **args.config_json}
        widget.data_source_config = {**widget.data_source_config, **args.data_source_config}
        widget.refresh_policy = args.refresh_policy
        widget.sort_order = args.sort_order
        widget.save()
        created = False
    return {'ok': True, 'created': created, 'widget': serialize_widget(widget)}


def _tool_save_memory(user, args: SaveMemoryArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    wrapped_value = args.value_json if isinstance(args.value_json, dict) else {'value': args.value_json}
    if dry_run:
        return {
            'ok': True,
            'dry_run': True,
            'action': 'save_memory',
            'preview': {'category': args.category, 'key': args.key, 'value_json': wrapped_value},
        }
    entry, created = AssistantMemory.objects.update_or_create(
        user=user,
        category=slugify(args.category)[:80] or 'general',
        key=slugify(args.key)[:120] or 'note',
        defaults={
            'value_json': wrapped_value,
            'confidence': args.confidence,
            'source': args.source,
        },
    )
    return {'ok': True, 'created': created, 'memory': serialize_memory(entry)}


def _tool_get_project_status(user, args: GetProjectStatusArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    doc_record = WorkspaceDocument.objects.filter(user=user).first()
    doc = doc_record.document if doc_record and isinstance(doc_record.document, dict) else {}
    tasks = doc.get('tasks', []) if isinstance(doc.get('tasks'), list) else []
    done_tasks = sum(1 for t in tasks if isinstance(t, dict) and t.get('status') == 'done')
    pending_tasks = len(tasks) - done_tasks

    status_data: dict[str, Any] = {
        'ok': True,
        'app': 'KEFAI',
        'version': getattr(settings, 'KEFAI_VERSION', '2.0.0-jarvis'),
        'workspace': {
            'revision': doc_record.revision if doc_record else 0,
            'canvas_sections': len(doc.get('sections', [])) if isinstance(doc.get('sections'), list) else 0,
            'tasks_total': len(tasks),
            'tasks_pending': pending_tasks,
            'tasks_done': done_tasks,
        },
        'dynamic_sections_count': DynamicSection.objects.filter(user=user, is_enabled=True).count(),
        'widgets_count': DynamicWidget.objects.filter(user=user).count(),
        'memory_entries_count': AssistantMemory.objects.filter(user=user).count(),
        'automation_flows_count': AutomationFlow.objects.filter(user=user).count(),
        'gemini_configured': bool(environ.get('GEMINI_API_KEY', '').strip()),
        'gemini_model': getattr(settings, 'GEMINI_MODEL', 'gemini-4-hydrogen'),
        'database_engine': connection.vendor,
    }
    if args.include_memory_summary:
        recent_mem = list(
            AssistantMemory.objects.filter(user=user).order_by('-updated_at')[:5].values('category', 'key', 'updated_at')
        )
        status_data['recent_memories'] = [
            {'category': m['category'], 'key': m['key'], 'updated_at': m['updated_at'].isoformat()}
            for m in recent_mem
        ]
    return status_data


def _tool_add_workspace_task(user, args: AddWorkspaceTaskArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    due = quick_add.parse_due(args.due)
    if dry_run:
        return {
            'ok': True,
            'dry_run': True,
            'action': 'add_workspace_task',
            'preview': {'title': args.title, 'category': args.category or quick_add.INBOX_TITLE, 'due': due},
        }
    with transaction.atomic():
        record = WorkspaceDocument.objects.select_for_update().filter(user=user).first()
        document = record.document if record and isinstance(record.document, dict) else {}
        task, section = quick_add.add_task(document, args.title.strip(), args.category, due)
        error = validate_document(document)
        if error:
            return {'ok': False, 'error': error}
        if record is None:
            record = WorkspaceDocument.objects.create(user=user, document=document, revision=1)
        else:
            maybe_snapshot_before_save(user, record)
            record.document = document
            record.revision += 1
            record.save(update_fields=['document', 'revision', 'updated_at'])
    return {
        'ok': True,
        'workspace_updated': True,
        'task': {'id': task['id'], 'title': task['title'], 'due': task['due']},
        'category': section['title'],
        'revision': record.revision,
    }


def _frontend_base_url() -> str:
    return environ.get('FRONTEND_BASE_URL', 'https://kefai-app-production.up.railway.app').strip().rstrip('/')


def _tool_list_workspace_tasks(user, args: ListWorkspaceTasksArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    record = WorkspaceDocument.objects.filter(user=user).first()
    document = record.document if record and isinstance(record.document, dict) else {}
    section, tasks = quick_add.list_tasks(document, category=args.category, pending_only=args.pending_only)
    if args.category and section is None:
        available = [s.get('title') for s in (document.get('sections') or []) if isinstance(s, dict) and s.get('title')]
        return {
            'ok': False,
            'error': f'No encontré la categoría «{args.category}». Disponibles: {", ".join(available[:6]) or "ninguna"}.',
            'tasks': [],
        }
    return {
        'ok': True,
        'category': section['title'] if section else None,
        'section_id': section['id'] if section else None,
        'count': len(tasks),
        'tasks': tasks[:15],
    }


def _tool_complete_workspace_task(user, args: CompleteWorkspaceTaskArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    if dry_run:
        return {'ok': True, 'dry_run': True, 'action': 'complete_workspace_task', 'query': args.query}
    with transaction.atomic():
        record = WorkspaceDocument.objects.select_for_update().filter(user=user).first()
        if record is None or not isinstance(record.document, dict):
            return {'ok': False, 'error': 'Todavía no hay tareas en tu espacio.'}
        document = record.document
        task, section = quick_add.complete_task(document, args.query, category=args.category)
        if task is None:
            return {'ok': False, 'error': f'No encontré una tarea pendiente que coincida con «{args.query}».'}
        error = validate_document(document)
        if error:
            return {'ok': False, 'error': error}
        maybe_snapshot_before_save(user, record)
        record.document = document
        record.revision += 1
        record.save(update_fields=['document', 'revision', 'updated_at'])
    return {
        'ok': True,
        'workspace_updated': True,
        'task': {'id': task['id'], 'title': task['title']},
        'category': section['title'] if section else '',
    }


def _tool_open_kefai(user, args: OpenKefaiArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    base = _frontend_base_url()
    section = None
    if args.category:
        record = WorkspaceDocument.objects.filter(user=user).first()
        document = record.document if record and isinstance(record.document, dict) else {}
        section = quick_add.find_existing_section(document, args.category)
    url = f'{base}/?section={section["id"]}' if section else base
    return {
        'ok': True,
        'open_app': True,
        'open_url': url,
        'category': section['title'] if section else None,
    }


def _tool_read_calendar_today(user, args: ReadCalendarTodayArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    if dry_run:
        return {'ok': True, 'dry_run': True, 'action': 'read_calendar_today', 'days_ahead': args.days_ahead}
    return connectors.read_calendar_today(user, days_ahead=args.days_ahead, tz_name=args.timezone)


def _tool_create_calendar_event(user, args: CreateCalendarEventArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    if dry_run:
        return {
            'ok': True,
            'dry_run': True,
            'action': 'create_calendar_event',
            'preview': {'summary': args.summary, 'start_iso': args.start_iso, 'duration_minutes': args.duration_minutes},
        }
    return connectors.create_calendar_event(
        user,
        summary=args.summary,
        start_iso=args.start_iso,
        duration_minutes=args.duration_minutes,
        description=args.description,
        location=args.location,
        tz_name=args.timezone,
    )


def _tool_summarize_inbox(user, args: SummarizeInboxArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    if dry_run:
        return {'ok': True, 'dry_run': True, 'action': 'summarize_inbox', 'limit': args.limit}
    return connectors.summarize_inbox(user, limit=args.limit, unread_only=args.unread_only)


def _tool_send_email(user, args: SendEmailArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    explicitly_confirmed = bool(confirm or args.confirm)
    if dry_run or not explicitly_confirmed:
        return {
            'ok': False,
            'confirmation_required': True,
            'action': 'send_email',
            'preview': {'to': args.to, 'subject': args.subject},
            'message': (
                f'Confirmación requerida antes de enviar correo a {args.to} '
                f'con asunto «{args.subject}». Pulsa Confirmar para enviarlo.'
            ),
        }
    return connectors.send_email(user, to=args.to, subject=args.subject, body=args.body)


def _tool_trigger_automation(user, args: TriggerAutomationArgs, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    ensure_default_flows(user)
    target = args.flow_slug_or_name.strip()
    flow = (
        AutomationFlow.objects.filter(user=user, slug=slugify(target)).first()
        or AutomationFlow.objects.filter(user=user, name__icontains=target).first()
    )
    if flow is None:
        return {'ok': False, 'error': f'No se encontró la automatización «{target}».'}
    effective_dry_run = dry_run or args.dry_run
    steps_output = []
    workspace_updated = False
    for step in flow.action_pipeline_json or []:
        if not isinstance(step, dict):
            continue
        step_tool = step.get('tool')
        step_args = dict(step.get('args') or {})
        if step_tool == 'trigger_automation':
            steps_output.append({'tool': step_tool, 'ok': False, 'error': 'Recursión de flujos no permitida.'})
            continue
        step_result = execute_allowlisted_tool(
            user,
            step_tool,
            step_args,
            dry_run=effective_dry_run,
            confirm=confirm,
        )
        if step_result.get('workspace_updated'):
            workspace_updated = True
        steps_output.append({'tool': step_tool, 'result': step_result})

    if not effective_dry_run:
        flow.last_run_at = timezone.now()
        flow.status = 'completed'
        flow.save(update_fields=['last_run_at', 'status', 'updated_at'])

    return {
        'ok': True,
        'dry_run': effective_dry_run,
        'workspace_updated': workspace_updated,
        'flow': serialize_flow(flow),
        'steps': steps_output,
    }


TOOL_REGISTRY: dict[str, tuple[type[BaseModel], Any, str]] = {
    'create_section': (
        CreateSectionArgs,
        _tool_create_section,
        'Crea o actualiza una sección modular en KEFAI (y opcionalmente en el lienzo visual).',
    ),
    'update_section': (
        UpdateSectionArgs,
        _tool_update_section,
        'Actualiza título, ícono, orden, estado o layout JSON de una sección existente.',
    ),
    'delete_section': (
        DeleteSectionArgs,
        _tool_delete_section,
        'Elimina una sección dinámica. Requiere confirmación explícita (confirm=true).',
    ),
    'upsert_widget': (
        UpsertWidgetArgs,
        _tool_upsert_widget,
        'Crea o actualiza un widget JSON dentro de una sección dinámica.',
    ),
    'save_memory': (
        SaveMemoryArgs,
        _tool_save_memory,
        'Guarda o actualiza un dato en la memoria estructurada a largo plazo del asistente.',
    ),
    'trigger_automation': (
        TriggerAutomationArgs,
        _tool_trigger_automation,
        'Ejecuta un flujo de automatización preconfigurado por slug o nombre.',
    ),
    'get_project_status': (
        GetProjectStatusArgs,
        _tool_get_project_status,
        'Devuelve métricas en vivo del workspace, secciones dinámicas, memoria, DB y estado de Gemini.',
    ),
    'add_workspace_task': (
        AddWorkspaceTaskArgs,
        _tool_add_workspace_task,
        'Añade una nueva tarea al lienzo visual de KEFAI (con categoría y fecha opcionales).',
    ),
    'list_workspace_tasks': (
        ListWorkspaceTasksArgs,
        _tool_list_workspace_tasks,
        'Lista las tareas pendientes (o todas) de una categoría específica o de todo el workspace.',
    ),
    'complete_workspace_task': (
        CompleteWorkspaceTaskArgs,
        _tool_complete_workspace_task,
        'Marca como completada una tarea existente en el workspace por nombre o palabra clave.',
    ),
    'open_kefai': (
        OpenKefaiArgs,
        _tool_open_kefai,
        'Devuelve la URL para abrir la app KEFAI (o una categoría específica) directamente desde iPhone Shortcuts.',
    ),
    'read_calendar_today': (
        ReadCalendarTodayArgs,
        _tool_read_calendar_today,
        'Lee los eventos próximos de Google Calendar de la cuenta conectada del usuario.',
    ),
    'create_calendar_event': (
        CreateCalendarEventArgs,
        _tool_create_calendar_event,
        'Crea un evento en el Google Calendar conectado del usuario.',
    ),
    'summarize_inbox': (
        SummarizeInboxArgs,
        _tool_summarize_inbox,
        'Resume correos no leídos o recientes de la cuenta de correo/Gmail conectada del usuario.',
    ),
    'send_email': (
        SendEmailArgs,
        _tool_send_email,
        'Envía un correo desde la cuenta conectada del usuario (requiere confirm=true).',
    ),
}


def build_gemini_tool_declarations() -> list[dict[str, Any]]:
    """Build Interactions API function tool declarations from Pydantic schemas."""
    declarations = []
    for name, (schema_cls, _handler, description) in TOOL_REGISTRY.items():
        schema = schema_cls.model_json_schema()
        schema.pop('title', None)
        declarations.append({
            'type': 'function',
            'name': name,
            'description': description,
            'parameters': schema,
        })
    return declarations


def execute_allowlisted_tool(
    user,
    tool_name: str,
    raw_args: dict[str, Any] | None,
    *,
    dry_run: bool = False,
    confirm: bool = False,
) -> dict[str, Any]:
    """Strictly validate tool name + Pydantic arguments before executing."""
    if tool_name not in TOOL_REGISTRY:
        return {'ok': False, 'error': f'Herramienta no permitida: {tool_name}'}
    schema_cls, handler, _desc = TOOL_REGISTRY[tool_name]
    try:
        validated = schema_cls.model_validate(raw_args or {})
    except ValidationError as exc:
        return {'ok': False, 'error': 'Argumentos inválidos según esquema.', 'details': exc.errors(include_url=False)}
    return handler(user, validated, dry_run=dry_run, confirm=confirm)


# ---------------------------------------------------------------------------
# Gemini Interactions API client with retries + deterministic local fallback
# ---------------------------------------------------------------------------


def _call_gemini_with_retries(client, **kwargs):
    delay = 0.6
    last_error = None
    for attempt in range(MAX_RETRIES):
        try:
            return client.interactions.create(**kwargs)
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            msg = str(exc).lower()
            transient = any(code in msg for code in ('429', '503', '504', 'timeout', 'temporarily', 'unavailable'))
            if not transient or attempt == MAX_RETRIES - 1:
                raise
            time.sleep(delay)
            delay *= 2
    raise last_error


def _run_with_gemini(user, command_text: str, *, dry_run: bool, confirm: bool, context: dict[str, Any]) -> dict[str, Any]:
    from google import genai

    api_key = environ.get('GEMINI_API_KEY', '').strip()
    model_name = getattr(settings, 'GEMINI_MODEL', 'gemini-4-hydrogen')
    client = genai.Client(api_key=api_key, http_options={'timeout': GEMINI_TIMEOUT_MS})

    ensure_default_flows(user)
    existing_sections = list(DynamicSection.objects.filter(user=user).values_list('slug', 'title')[:20])
    existing_flows = list(AutomationFlow.objects.filter(user=user).values_list('slug', 'name')[:15])
    prompt_context = (
        f'Contexto del usuario — Secciones dinámicas: {existing_sections}; '
        f'Flujos disponibles: {existing_flows}; '
        f'Modo dry_run={dry_run}, confirm={confirm}.'
    )
    if context:
        safe_ctx = {k: v for k, v in context.items() if 'token' not in k.lower() and 'key' not in k.lower()}
        prompt_context += f' Vista actual: {json.dumps(safe_ctx, ensure_ascii=False)[:400]}'

    tools = build_gemini_tool_declarations()
    history: list[dict[str, Any]] = [
        {
            'type': 'user_input',
            'content': [{'type': 'text', 'text': f'{prompt_context}\n\nOrden del usuario: {command_text}'}],
        }
    ]
    executed_tools: list[dict[str, Any]] = []
    confirmation_required = False
    confirmation_preview = None
    workspace_updated = False
    final_text = ''

    for _round in range(MAX_TOOL_ROUNDS):
        interaction = _call_gemini_with_retries(
            client,
            model=model_name,
            store=False,
            system_instruction=SYSTEM_INSTRUCTION,
            input=history,
            tools=tools,
        )
        steps = getattr(interaction, 'steps', None) or []
        function_calls = []
        for step in steps:
            if hasattr(step, 'model_dump'):
                history.append(step.model_dump())
            if getattr(step, 'type', None) == 'function_call':
                function_calls.append(step)

        if not function_calls:
            final_text = (getattr(interaction, 'output_text', None) or '').strip()
            break

        for fc in function_calls:
            fc_name = getattr(fc, 'name', '')
            fc_args = getattr(fc, 'arguments', None) or {}
            fc_id = getattr(fc, 'id', '')
            result = execute_allowlisted_tool(user, fc_name, fc_args, dry_run=dry_run, confirm=confirm)
            executed_tools.append({'tool': fc_name, 'arguments': fc_args, 'result': result})
            if result.get('workspace_updated'):
                workspace_updated = True
            if result.get('confirmation_required'):
                confirmation_required = True
                confirmation_preview = result.get('preview')
            history.append({
                'type': 'function_result',
                'name': fc_name,
                'call_id': fc_id,
                'result': [{'type': 'text', 'text': json.dumps(result, ensure_ascii=False)}],
            })

    if not final_text:
        if confirmation_required:
            final_text = 'Se requiere confirmación explícita antes de ejecutar la acción destructiva.'
        elif executed_tools:
            final_text = f'Comando ejecutado ({len(executed_tools)} acción/acciones).'
        else:
            final_text = 'Listo.'

    return {
        'engine': 'gemini',
        'model': model_name,
        'reply': final_text,
        'parsed_intent': {'mode': 'gemini_function_calling', 'tool_count': len(executed_tools)},
        'executed_tools': executed_tools,
        'confirmation_required': confirmation_required,
        'preview': confirmation_preview,
        'workspace_updated': workspace_updated,
    }


def _extract_task_and_category(text: str) -> tuple[str, str | None, str | None]:
    """Parse flexible Spanish task commands into (title, category, due).

    Supports:
    - 'añade tarea llamar a Juan en Whitedog mañana'
    - 'agrega comprar café a Categoría 2'
    - 'en Whitedog agrega armar propuesta hoy'
    - 'Whitedog: revisar leads'
    """
    cleaned = text.strip()
    due = None
    due_match = re.search(r'(?:\s+para)?\s+(hoy|ma[ñn]ana)\b[.!?]*$', cleaned, re.I)
    if due_match:
        due = 'hoy' if due_match.group(1).lower() == 'hoy' else 'mañana'
        cleaned = cleaned[: due_match.start()].strip()

    # Pattern A: "<Categoría>: <tarea>"
    colon_match = re.match(r'^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 _-]{2,40})\s*:\s*(.+)$', cleaned)
    if colon_match:
        cat_cand = colon_match.group(1).strip()
        task_cand = colon_match.group(2).strip()
        if cat_cand.lower() not in {'tarea', 'nueva tarea', 'agrega', 'añade', 'anade', 'crea', 'recuerda'}:
            return task_cand, cat_cand, due

    # Pattern B: "en (la sección/categoría) <Cat> agrega/añade/pon (tarea) <Tarea>"
    prefix_cat = re.match(
        r'^en\s+(?:(?:la|el)\s+(?:secci[oó]n|categor[ií]a|lista|m[oó]dulo)\s+)?[«"\']?([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 _-]{2,50})[«"\']?\s+'
        r'(?:a[ñn]ade|agrega|pon|crea|mete|nueva)\s+(?:una?\s+)?(?:tarea\s+)?(?:de\s+)?(.+)$',
        cleaned,
        re.I,
    )
    if prefix_cat:
        return prefix_cat.group(2).strip(), prefix_cat.group(1).strip(), due

    # Strip leading action verb ("añade/agrega/pon/crea/nueva tarea...")
    stripped = re.sub(
        r'^(?:a[ñn]ade|a[ñn]adir|agrega|agregar|pon|poner|crea|crear|mete|nueva|nuevo)\s+(?:una?\s+)?(?:tarea\s+)?(?:de\s+)?',
        '',
        cleaned,
        flags=re.I,
    ).strip() or cleaned

    # Pattern C: "<Tarea> en/a (la categoría/sección) <Categoría>" (greedy prefix splits at LAST 'en'/'a')
    suffix_cat = re.match(
        r'^(.+)\s+(?:en|a)\s+(?:(?:la|el)\s+(?:secci[oó]n|categor[ií]a|lista|m[oó]dulo)\s+)?'
        r'[«"\']?([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 _-]{2,50})[«"\']?[.!?]*$',
        stripped,
        re.I,
    )
    if suffix_cat:
        task_part = suffix_cat.group(1).strip()
        candidate = suffix_cat.group(2).strip()
        if task_part and candidate.lower() not in {'hoy', 'mañana', 'manana', 'kefai', 'la nube', 'el lienzo', 'mi espacio'}:
            return task_part, candidate, due

    return stripped, None, due


def _run_deterministic_fallback(user, command_text: str, *, dry_run: bool, confirm: bool) -> dict[str, Any]:
    """Smart Spanish command router so KEFAI Command & iPhone Shortcuts work usefully with or without Gemini."""
    text = command_text.strip()
    lower = text.lower()
    norm_lower = quick_add._normalize_label(text)
    executed_tools: list[dict[str, Any]] = []
    workspace_updated = False
    confirmation_required = False
    preview = None
    open_app = False
    open_url = None
    intent = 'unknown'
    reply = ''

    # 0. Open KEFAI app / show specific section ("muéstrame kefai", "abre kefai", "muéstrame Whitedog")
    open_match = re.match(
        r'^(?:muestrame|muestra|abre|abrir|ir a|entra a|ver)\s*(?:la\s+app\s+|la\s+aplicacion\s+)?'
        r'(?:(?:la\s+)?(?:seccion|categoria|tarjeta|lista)\s+)?(.*)$',
        norm_lower,
    )
    if open_match and not re.search(r'\b(tareas?|pendientes?|agenda|calendario|correos?|gmail|estado)\b', norm_lower):
        target_raw = open_match.group(1).strip()
        target_cat = None if target_raw in {'', 'kefai', 'mi kefai', 'el espacio', 'mi espacio', 'app', 'todo'} else target_raw
        intent = 'open_kefai'
        res = execute_allowlisted_tool(user, 'open_kefai', {'category': target_cat}, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'open_kefai', 'arguments': {'category': target_cat}, 'result': res})
        open_app = True
        open_url = res.get('open_url') or _frontend_base_url()
        if res.get('category'):
            reply = f'Abriendo KEFAI en «{res["category"]}».'
        else:
            reply = 'Abriendo KEFAI.'

    # 0b. Help / greeting (never create junk tasks!)
    elif norm_lower in {'hola', 'hey', 'ayuda', 'help', 'que puedes hacer', 'comandos'}:
        intent = 'help'
        reply = (
            'Prueba decirme: «Muéstrame KEFAI», «Agrega llamar al cliente en Whitedog», '
            '«Qué tengo pendiente en Whitedog», «Completa armar software de leads» o «Estado del proyecto».'
        )

    # 1. List pending tasks ("qué tengo pendiente", "mis tareas", "qué hay en Whitedog")
    elif re.search(
        r'\b(?:que tengo pendiente|que hay en|mis tareas|ver tareas|lista de tareas|pendientes(?:\s+en|\s+de)?|tareas(?:\s+en|\s+de))\b',
        norm_lower,
    ):
        intent = 'list_workspace_tasks'
        cat_m = re.search(r'(?:\ben|\bde)\s+(?:la\s+)?(?:seccion\s+|categoria\s+)?([a-z0-9 ]{2,40})$', norm_lower)
        cat_name = cat_m.group(1).strip() if cat_m else None
        if cat_name in {'kefai', 'hoy', 'mi espacio', 'todo'}:
            cat_name = None
        res = execute_allowlisted_tool(
            user, 'list_workspace_tasks', {'category': cat_name, 'pending_only': True}, dry_run=dry_run, confirm=confirm
        )
        executed_tools.append({'tool': 'list_workspace_tasks', 'arguments': {'category': cat_name}, 'result': res})
        if not res.get('ok'):
            reply = res.get('error', 'No se pudieron consultar tus tareas.')
        elif res['count'] == 0:
            scope = f' en «{res["category"]}»' if res.get('category') else ''
            reply = f'No tienes tareas pendientes{scope}. ¡Todo al día!'
        else:
            scope = f' en «{res["category"]}»' if res.get('category') else ''
            sample = '; '.join(
                f'{t["title"]}' + (f' ({t["category"]})' if not res.get('category') and t.get('category') else '')
                for t in res['tasks'][:6]
            )
            reply = f'Tienes {res["count"]} pendiente(s){scope}: {sample}.'

    # 2. Complete an existing task ("completa ...", "marca como hecha ...", "terminé ...")
    elif re.match(r'^(?:completa|completar|marca(?:r)?\s+como\s+(?:hecha|completada|lista)|termine|terminar|listo|hecho)\s+', norm_lower):
        intent = 'complete_workspace_task'
        cleaned_q = re.sub(
            r'^(?:completa|completar|marca(?:r)?\s+como\s+(?:hecha|completada|lista)|termin[eé]|terminar|listo|hecho)\s+(?:la\s+tarea\s+)?',
            '',
            text,
            flags=re.I,
        ).strip()
        res = execute_allowlisted_tool(user, 'complete_workspace_task', {'query': cleaned_q[:200]}, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'complete_workspace_task', 'arguments': {'query': cleaned_q[:200]}, 'result': res})
        workspace_updated = bool(res.get('workspace_updated'))
        if res.get('ok'):
            cat_label = f' en «{res["category"]}»' if res.get('category') else ''
            reply = f'Tarea completada{cat_label}: {res["task"]["title"]}.'
        else:
            reply = res.get('error', 'No se encontró esa tarea.')

    # 3. Delete section (destructive -> requires confirm=True)
    elif re.search(
        r'(?:elimina|borra|delete)\s+(?:la\s+|el\s+)?(?:secci[oó]n|section|m[oó]dulo|modulo)\s+[«"\']?([^"\'»]+)[«"\']?',
        text,
        re.I,
    ):
        del_match = re.search(
            r'(?:elimina|borra|delete)\s+(?:la\s+|el\s+)?(?:secci[oó]n|section|m[oó]dulo|modulo)\s+[«"\']?([^"\'»]+)[«"\']?',
            text,
            re.I,
        )
        target = del_match.group(1).strip()
        intent = 'delete_section'
        res = execute_allowlisted_tool(user, 'delete_section', {'slug_or_id': target, 'confirm': confirm}, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'delete_section', 'arguments': {'slug_or_id': target, 'confirm': confirm}, 'result': res})
        if res.get('confirmation_required'):
            confirmation_required = True
            preview = res.get('preview')
            reply = res['message']
        elif res.get('ok'):
            reply = f'Sección «{res["deleted"]["title"]}» eliminada.'
        else:
            reply = res.get('error', 'No se pudo eliminar la sección.')

    # 4. Create section / module / category
    elif re.search(
        r'(?:crea|crear|nueva|nuevo|new|add)\s+(?:una?\s+)?(?:secci[oó]n|section|m[oó]dulo|modulo|categor[ií]a|category)\s+',
        text,
        re.I,
    ):
        m = re.search(
            r'(?:crea|crear|nueva|nuevo|new|add)\s+(?:una?\s+)?(?:secci[oó]n|section|m[oó]dulo|modulo|categor[ií]a|category)\s+(?:llamad[ao]\s+)?[«"\']?([^"\'»]+)[«"\']?',
            text,
            re.I,
        )
        title = (m.group(1).strip() if m else 'Nueva Sección')[:200]
        intent = 'create_section'
        res = execute_allowlisted_tool(user, 'create_section', {'title': title, 'icon': 'sparkles'}, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'create_section', 'arguments': {'title': title, 'icon': 'sparkles'}, 'result': res})
        workspace_updated = bool(res.get('workspace_updated'))
        reply = (
            f'Vista previa: se crearía la sección «{title}».'
            if dry_run
            else f'Sección dinámica «{title}» lista en KEFAI.'
        )

    # 5. Save memory
    elif re.search(r'(?:recuerda|guarda\s+en\s+memoria|memoriza|remember)', lower):
        cleaned = re.sub(r'^(?:recuerda|guarda\s+en\s+memoria|memoriza|remember)(?:\s+que)?[:\s]*', '', text, flags=re.I).strip()
        key = slugify(cleaned[:48]) or f'nota-{uuid.uuid4().hex[:6]}'
        intent = 'save_memory'
        args = {'category': 'user_notes', 'key': key, 'value_json': {'note': cleaned}, 'source': 'command'}
        res = execute_allowlisted_tool(user, 'save_memory', args, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'save_memory', 'arguments': args, 'result': res})
        reply = f'Guardado en memoria de KEFAI ({key}).'

    # 6. Trigger automation
    elif re.search(r'(?:ejecuta|corre|lanza|run)\s+(?:la\s+)?(?:rutina|automatizaci[oó]n|flujo|flow)', lower):
        if 'sincroniz' in lower or 'context' in lower or 'sync' in lower:
            slug = 'sync-context'
        elif 'jarvis' in lower or 'centro' in lower:
            slug = 'quick-inbox-section'
        else:
            slug = 'daily-briefing'
        intent = 'trigger_automation'
        res = execute_allowlisted_tool(user, 'trigger_automation', {'flow_slug_or_name': slug, 'dry_run': dry_run}, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'trigger_automation', 'arguments': {'flow_slug_or_name': slug}, 'result': res})
        workspace_updated = bool(res.get('workspace_updated'))
        reply = f'Automatización «{res["flow"]["name"]}» ejecutada.' if res.get('ok') else res.get('error', 'Error al ejecutar flujo.')

    # 7. External Connectors: Calendar & Gmail
    elif re.search(r'(?:agenda|calendario|reuniones|eventos|calendar)', lower):
        intent = 'read_calendar_today'
        days = 7 if ('semana' in lower or 'week' in lower) else 1
        res = execute_allowlisted_tool(user, 'read_calendar_today', {'days_ahead': days}, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'read_calendar_today', 'arguments': {'days_ahead': days}, 'result': res})
        reply = res.get('summary') or res.get('error') or 'Consulta de calendario completada.'

    elif re.search(r'(?:correo|correos|gmail|inbox|bandeja|mails|emails)', lower):
        intent = 'summarize_inbox'
        res = execute_allowlisted_tool(user, 'summarize_inbox', {'limit': 8, 'unread_only': True}, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'summarize_inbox', 'arguments': {'limit': 8, 'unread_only': True}, 'result': res})
        reply = res.get('summary') or res.get('error') or 'Resumen de bandeja completado.'

    # 8. Project / system status
    elif re.search(r'(?:estado|status|salud|health|resumen|summary)', lower):
        intent = 'get_project_status'
        res = execute_allowlisted_tool(user, 'get_project_status', {'include_memory_summary': True}, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'get_project_status', 'arguments': {'include_memory_summary': True}, 'result': res})
        ws = res['workspace']
        reply = (
            f'KEFAI {res["version"]} operativo ({res["database_engine"]}). '
            f'Tareas: {ws["tasks_pending"]} pendientes / {ws["tasks_done"]} completadas · '
            f'Secciones dinámicas: {res["dynamic_sections_count"]} · '
            f'Memoria: {res["memory_entries_count"]} entradas.'
        )

    # 9. Default: add workspace task (tolerant category matching + flexible Spanish phrasing)
    else:
        intent = 'add_workspace_task'
        task_title, category, due = _extract_task_and_category(text)
        args_payload = {'title': task_title[:300], 'category': category, 'due': due}
        res = execute_allowlisted_tool(user, 'add_workspace_task', args_payload, dry_run=dry_run, confirm=confirm)
        executed_tools.append({'tool': 'add_workspace_task', 'arguments': args_payload, 'result': res})
        workspace_updated = bool(res.get('workspace_updated'))
        reply = (
            f'Vista previa: se añadiría la tarea «{task_title[:80]}».'
            if dry_run
            else f'Tarea añadida a «{res.get("category", "Bandeja de entrada")}»: {task_title[:100]}.'
        )

    return {
        'engine': 'local_fallback',
        'model': 'deterministic-router',
        'reply': reply,
        'parsed_intent': {'intent': intent, 'mode': 'local_fallback'},
        'executed_tools': executed_tools,
        'confirmation_required': confirmation_required,
        'preview': preview,
        'workspace_updated': workspace_updated,
        'open_app': open_app,
        'open_url': open_url,
    }


def process_command(
    user,
    raw_input: str,
    *,
    dry_run: bool = False,
    confirm: bool = False,
    context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run a natural-language Jarvis command and persist an audited CommandLog entry."""
    started = time.monotonic()
    cleaned_input = (raw_input or '').strip()[:MAX_COMMAND_CHARS]
    if not cleaned_input:
        return {'ok': False, 'status': 'error', 'error': 'Escribe o dicta un comando para KEFAI.'}

    has_gemini_key = bool(environ.get('GEMINI_API_KEY', '').strip())
    log_status = 'completed'
    try:
        if has_gemini_key:
            try:
                outcome = _run_with_gemini(user, cleaned_input, dry_run=dry_run, confirm=confirm, context=context or {})
            except Exception as exc:  # noqa: BLE001
                # Log error class without leaking any env/keys; fall back gracefully.
                logger.warning('Gemini call failed (%s); falling back to deterministic router.', type(exc).__name__)
                outcome = _run_deterministic_fallback(user, cleaned_input, dry_run=dry_run, confirm=confirm)
                outcome['fallback_reason'] = f'gemini_unavailable:{type(exc).__name__}'
        else:
            outcome = _run_deterministic_fallback(user, cleaned_input, dry_run=dry_run, confirm=confirm)

        if outcome.get('confirmation_required'):
            log_status = 'confirmation_required'
        elif dry_run:
            log_status = 'dry_run'
    except Exception as exc:  # noqa: BLE001
        latency_ms = int((time.monotonic() - started) * 1000)
        CommandLog.objects.create(
            user=user,
            raw_input=cleaned_input,
            parsed_intent_json={'error': type(exc).__name__},
            executed_tools_json=[],
            status='error',
            latency_ms=latency_ms,
        )
        logger.exception('Jarvis command processing failed (%s).', type(exc).__name__)
        return {'ok': False, 'status': 'error', 'error': 'No se pudo procesar el comando.', 'latencyMs': latency_ms}

    latency_ms = int((time.monotonic() - started) * 1000)
    log_entry = CommandLog.objects.create(
        user=user,
        raw_input=cleaned_input,
        parsed_intent_json=outcome.get('parsed_intent') or {},
        executed_tools_json=outcome.get('executed_tools') or [],
        status=log_status,
        latency_ms=latency_ms,
    )
    # Surface open_url if Gemini or fallback called open_kefai
    open_url = outcome.get('open_url')
    open_app = bool(outcome.get('open_app'))
    if not open_url:
        for t in outcome.get('executed_tools') or []:
            if isinstance(t, dict) and t.get('tool') == 'open_kefai' and isinstance(t.get('result'), dict):
                open_url = t['result'].get('open_url')
                open_app = bool(t['result'].get('open_app'))

    return {
        'ok': not outcome.get('confirmation_required'),
        'status': log_status,
        'logId': str(log_entry.id),
        'engine': outcome.get('engine'),
        'model': outcome.get('model'),
        'reply': outcome.get('reply'),
        'openApp': open_app,
        'openUrl': open_url or '',
        'parsedIntent': outcome.get('parsed_intent'),
        'executedTools': outcome.get('executed_tools'),
        'confirmationRequired': bool(outcome.get('confirmation_required')),
        'preview': outcome.get('preview'),
        'workspaceUpdated': bool(outcome.get('workspace_updated')),
        'latencyMs': latency_ms,
    }


def run_system_audit(user) -> dict[str, Any]:
    """Check DB health, schema/document consistency, recent command errors, and security posture."""
    findings: list[dict[str, Any]] = []
    score = 100

    # 1. Database connectivity
    db_ok = True
    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
    except Exception:  # noqa: BLE001
        db_ok = False
        score -= 40
        findings.append({'severity': 'critical', 'area': 'database', 'message': 'Fallo de conectividad a la base de datos.'})

    # 2. Gemini API key presence
    gemini_configured = bool(environ.get('GEMINI_API_KEY', '').strip())
    if not gemini_configured:
        score -= 10
        findings.append({
            'severity': 'medium',
            'area': 'ai_engine',
            'message': 'GEMINI_API_KEY no configurada; KEFAI opera en modo fallback determinista.',
        })

    # 3. WorkspaceDocument schema validation
    doc_record = WorkspaceDocument.objects.filter(user=user).first()
    doc_valid = True
    if doc_record is not None:
        doc_err = validate_document(doc_record.document)
        if doc_err:
            doc_valid = False
            score -= 20
            findings.append({'severity': 'high', 'area': 'schema', 'message': doc_err})

    # 4. Recent command errors (last 24h)
    since = timezone.now() - timezone.timedelta(hours=24)
    recent_errors = CommandLog.objects.filter(user=user, status='error', created_at__gte=since).count()
    if recent_errors > 0:
        score -= min(recent_errors * 5, 20)
        findings.append({
            'severity': 'medium',
            'area': 'command_logs',
            'message': f'{recent_errors} error(es) en comandos KEFAI durante las últimas 24 horas.',
        })

    # 5. Dynamic sections & widgets consistency
    sections_total = DynamicSection.objects.filter(user=user).count()
    disabled_sections = DynamicSection.objects.filter(user=user, is_enabled=False).count()
    widgets_total = DynamicWidget.objects.filter(user=user).count()

    return {
        'ok': db_ok and doc_valid,
        'score': max(score, 0),
        'checkedAt': timezone.now().isoformat(),
        'database': {'ok': db_ok, 'engine': connection.vendor},
        'gemini': {'configured': gemini_configured, 'model': getattr(settings, 'GEMINI_MODEL', 'gemini-4-hydrogen')},
        'metrics': {
            'dynamic_sections': sections_total,
            'disabled_sections': disabled_sections,
            'dynamic_widgets': widgets_total,
            'memories': AssistantMemory.objects.filter(user=user).count(),
            'automations': AutomationFlow.objects.filter(user=user).count(),
            'recent_command_errors_24h': recent_errors,
        },
        'findings': findings,
    }
