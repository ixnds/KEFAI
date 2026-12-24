"""HTTP views for KEFAI Jarvis dynamic OS endpoints.

Endpoints:
- POST /api/assistant/command
- GET, POST /api/assistant/memory
- GET, POST /api/sections
- GET, PATCH, DELETE /api/sections/<id_or_slug>
- POST /api/sections/<id_or_slug>/widgets
- GET /api/automations
- POST /api/automations/run
- GET /api/system/health
- POST /api/system/audit
"""

import json
from os import environ

from django.conf import settings
from django.db import connection
from django.http import JsonResponse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt

from . import connectors, jarvis
from .auth_helpers import authenticate_jarvis_request, is_rate_limited
from .models import AssistantMemory, AutomationFlow, CommandLog, DynamicSection, DynamicWidget


def _json_body(request):
    if not request.body:
        return {}
    try:
        parsed = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return parsed if isinstance(parsed, dict) else None


@method_decorator(csrf_exempt, name='dispatch')
class AssistantCommandView(View):
    """POST /api/assistant/command — Natural-language Jarvis command orchestrator."""

    def get(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=False)
        if error:
            return error
        logs = CommandLog.objects.filter(user=user).order_by('-created_at')[:15]
        return JsonResponse({
            'logs': [
                {
                    'id': str(entry.id),
                    'rawInput': entry.raw_input,
                    'status': entry.status,
                    'latencyMs': entry.latency_ms,
                    'executedTools': [t.get('tool') for t in (entry.executed_tools_json or []) if isinstance(t, dict)],
                    'createdAt': entry.created_at.isoformat(),
                }
                for entry in logs
            ]
        })

    def post(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        if is_rate_limited('assistant-cmd', user.pk, limit=30, window_seconds=60):
            return JsonResponse({'error': 'Demasiados comandos seguidos. Espera un minuto.'}, status=429)

        data = _json_body(request)
        if data is None:
            return JsonResponse({'error': 'El cuerpo debe ser JSON válido.'}, status=400)

        raw_input = str(data.get('input') or data.get('command') or data.get('text') or '').strip()
        if not raw_input:
            return JsonResponse({'error': 'Proporciona el campo "input" con tu comando.'}, status=400)

        dry_run = bool(data.get('dry_run') or data.get('dryRun'))
        confirm = bool(data.get('confirm'))
        context = data.get('context') if isinstance(data.get('context'), dict) else {}

        result = jarvis.process_command(
            user,
            raw_input,
            dry_run=dry_run,
            confirm=confirm,
            context=context,
        )
        status_code = 200 if result.get('ok') or result.get('confirmationRequired') else 400
        return JsonResponse(result, status=status_code, json_dumps_params={'ensure_ascii': False})


@method_decorator(csrf_exempt, name='dispatch')
class DynamicSectionListCreateView(View):
    """GET/POST /api/sections — Schema-driven section listing and creation."""

    def get(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=False)
        if error:
            return error
        include_disabled = request.GET.get('all') == '1'
        qs = DynamicSection.objects.filter(user=user).prefetch_related('widgets')
        if not include_disabled:
            qs = qs.filter(is_enabled=True)
        return JsonResponse(
            {'sections': [jarvis.serialize_section(s) for s in qs]},
            json_dumps_params={'ensure_ascii': False},
        )

    def post(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        if is_rate_limited('sections-mut', user.pk, limit=60, window_seconds=60):
            return JsonResponse({'error': 'Límite de cambios por minuto alcanzado.'}, status=429)

        data = _json_body(request)
        if data is None:
            return JsonResponse({'error': 'El cuerpo debe ser JSON válido.'}, status=400)

        payload = {
            'title': data.get('title', ''),
            'slug': data.get('slug'),
            'icon': data.get('icon', 'sparkles'),
            'layout_json': data.get('layout_json') or {},
            'sort_order': data.get('sort_order', 0),
            'metadata_json': data.get('metadata_json') or {},
            'sync_to_canvas': data.get('sync_to_canvas', True),
        }
        result = jarvis.execute_allowlisted_tool(user, 'create_section', payload)
        if not result.get('ok'):
            return JsonResponse(result, status=400, json_dumps_params={'ensure_ascii': False})
        return JsonResponse(result, status=201 if result.get('created') else 200, json_dumps_params={'ensure_ascii': False})


@method_decorator(csrf_exempt, name='dispatch')
class DynamicSectionDetailView(View):
    """GET/PATCH/DELETE /api/sections/<id_or_slug> — Single section CRUD."""

    def get(self, request, section_ref):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=False)
        if error:
            return error
        section = jarvis._find_section(user, section_ref)
        if section is None:
            return JsonResponse({'error': 'Sección no encontrada.'}, status=404)
        return JsonResponse(
            {'section': jarvis.serialize_section(section)},
            json_dumps_params={'ensure_ascii': False},
        )

    def patch(self, request, section_ref):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        data = _json_body(request)
        if data is None:
            return JsonResponse({'error': 'El cuerpo debe ser JSON válido.'}, status=400)
        allowed_fields = {'title', 'icon', 'layout_json', 'sort_order', 'is_enabled', 'metadata_json'}
        patch_data = {'slug_or_id': section_ref, **{k: v for k, v in data.items() if k in allowed_fields}}
        result = jarvis.execute_allowlisted_tool(user, 'update_section', patch_data)
        if not result.get('ok'):
            status_code = 404 if 'No se encontró' in result.get('error', '') else 400
            return JsonResponse(result, status=status_code, json_dumps_params={'ensure_ascii': False})
        return JsonResponse(result, json_dumps_params={'ensure_ascii': False})

    def delete(self, request, section_ref):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        data = _json_body(request) or {}
        confirm = bool(data.get('confirm') or request.GET.get('confirm') in ('1', 'true', 'yes'))
        result = jarvis.execute_allowlisted_tool(
            user,
            'delete_section',
            {'slug_or_id': section_ref, 'confirm': confirm},
            confirm=confirm,
        )
        if result.get('confirmation_required'):
            return JsonResponse(result, status=409, json_dumps_params={'ensure_ascii': False})
        if not result.get('ok'):
            return JsonResponse(result, status=404, json_dumps_params={'ensure_ascii': False})
        return JsonResponse(result, json_dumps_params={'ensure_ascii': False})


@method_decorator(csrf_exempt, name='dispatch')
class DynamicWidgetUpsertView(View):
    """POST /api/sections/<section_ref>/widgets — Upsert a modular JSON widget."""

    def post(self, request, section_ref):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        data = _json_body(request)
        if data is None:
            return JsonResponse({'error': 'El cuerpo debe ser JSON válido.'}, status=400)
        payload = {
            'section_slug': section_ref,
            'widget_id': data.get('widget_id'),
            'type': data.get('type', 'notes'),
            'title': data.get('title', ''),
            'config_json': data.get('config_json') or {},
            'data_source_config': data.get('data_source_config') or {},
            'refresh_policy': data.get('refresh_policy', 'manual'),
            'sort_order': data.get('sort_order', 0),
        }
        result = jarvis.execute_allowlisted_tool(user, 'upsert_widget', payload)
        if not result.get('ok'):
            return JsonResponse(result, status=400, json_dumps_params={'ensure_ascii': False})
        return JsonResponse(result, status=201 if result.get('created') else 200, json_dumps_params={'ensure_ascii': False})


@method_decorator(csrf_exempt, name='dispatch')
class AutomationListView(View):
    """GET /api/automations — List configured one-button automation flows."""

    def get(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=False)
        if error:
            return error
        flows = jarvis.ensure_default_flows(user)
        return JsonResponse(
            {'automations': [jarvis.serialize_flow(f) for f in flows]},
            json_dumps_params={'ensure_ascii': False},
        )


@method_decorator(csrf_exempt, name='dispatch')
class AutomationRunView(View):
    """POST /api/automations/run — Execute a preconfigured automation flow with one button."""

    def post(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        if is_rate_limited('automations-run', user.pk, limit=30, window_seconds=60):
            return JsonResponse({'error': 'Demasiadas ejecuciones seguidas. Espera un minuto.'}, status=429)

        data = _json_body(request)
        if data is None:
            return JsonResponse({'error': 'El cuerpo debe ser JSON válido.'}, status=400)
        flow_ref = str(data.get('slug') or data.get('flow') or data.get('name') or '').strip()
        if not flow_ref:
            return JsonResponse({'error': 'Indica el campo "slug" o "flow" de la automatización.'}, status=400)
        dry_run = bool(data.get('dry_run') or data.get('dryRun'))
        confirm = bool(data.get('confirm'))
        params = data.get('params') if isinstance(data.get('params'), dict) else {}

        result = jarvis.execute_allowlisted_tool(
            user,
            'trigger_automation',
            {'flow_slug_or_name': flow_ref, 'dry_run': dry_run, 'params': params},
            dry_run=dry_run,
            confirm=confirm,
        )
        status_code = 200 if result.get('ok') else 404
        return JsonResponse(result, status=status_code, json_dumps_params={'ensure_ascii': False})


@method_decorator(csrf_exempt, name='dispatch')
class AssistantMemoryView(View):
    """GET/POST /api/assistant/memory — Inspect and save structured personal OS memory."""

    def get(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=False)
        if error:
            return error
        category = request.GET.get('category', '').strip()
        qs = AssistantMemory.objects.filter(user=user)
        if category:
            qs = qs.filter(category=category)
        return JsonResponse(
            {'memories': [jarvis.serialize_memory(m) for m in qs[:100]]},
            json_dumps_params={'ensure_ascii': False},
        )

    def post(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        data = _json_body(request)
        if data is None:
            return JsonResponse({'error': 'El cuerpo debe ser JSON válido.'}, status=400)
        payload = {
            'category': data.get('category', 'general'),
            'key': data.get('key', ''),
            'value_json': data.get('value_json', data.get('value', {})),
            'confidence': data.get('confidence', 1.0),
            'source': data.get('source', 'api'),
        }
        result = jarvis.execute_allowlisted_tool(user, 'save_memory', payload)
        status_code = 201 if result.get('created') else (200 if result.get('ok') else 400)
        return JsonResponse(result, status=status_code, json_dumps_params={'ensure_ascii': False})


class SystemHealthView(View):
    """GET /api/system/health — Public non-sensitive health telemetry for Railway & CI smoke checks."""

    def get(self, request):
        db_ok = True
        try:
            with connection.cursor() as cursor:
                cursor.execute('SELECT 1')
        except Exception:  # noqa: BLE001
            db_ok = False

        payload = {
            'status': 'ok' if db_ok else 'degraded',
            'app': 'KEFAI',
            'version': getattr(settings, 'KEFAI_VERSION', '2.0.0-jarvis'),
            'database': {'ok': db_ok, 'engine': connection.vendor},
            'gemini': {
                'configured': bool(environ.get('GEMINI_API_KEY', '').strip()),
                'model': getattr(settings, 'GEMINI_MODEL', 'gemini-4-hydrogen'),
            },
            'lastSync': getattr(settings, 'KEFAI_LAST_HUB_SYNC', '') or None,
            'timestamp': timezone.now().isoformat(),
        }
        return JsonResponse(payload, status=200 if db_ok else 503)


@method_decorator(csrf_exempt, name='dispatch')
class SystemAuditView(View):
    """POST /api/system/audit — Authenticated schema, error, and system health audit."""

    def post(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        report = jarvis.run_system_audit(user)
        return JsonResponse(report, json_dumps_params={'ensure_ascii': False})


@method_decorator(csrf_exempt, name='dispatch')
class ConnectorsStatusView(View):
    """GET /api/connectors/status — Non-sensitive status of Calendar, Gmail, and Live Voice."""

    def get(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=False)
        if error:
            return error
        return JsonResponse(
            {'connectors': connectors.get_connectors_status()},
            json_dumps_params={'ensure_ascii': False},
        )


@method_decorator(csrf_exempt, name='dispatch')
class VoiceSessionView(View):
    """POST /api/assistant/voice-session — Create a Gemini 4 Live or browser duplex voice session."""

    def post(self, request):
        user, _mode, error = authenticate_jarvis_request(request, require_csrf_for_session=True)
        if error:
            return error
        if is_rate_limited('voice-session', user.pk, limit=20, window_seconds=60):
            return JsonResponse({'error': 'Demasiadas sesiones de voz seguidas.'}, status=429)
        descriptor = connectors.create_live_voice_session_descriptor()
        return JsonResponse(descriptor, json_dumps_params={'ensure_ascii': False})
