"""Captura rápida de tareas desde fuera de la app (Atajos de iPhone, Siri…).

El documento del espacio de trabajo es un JSON que gestiona el frontend; aquí
solo se añade una tarea con la misma forma que crea la app, en la categoría
indicada o en una "Bandeja de entrada", y se mantiene sincronizado el mes activo.
"""

import hashlib
import re
import secrets
import unicodedata
import uuid
from datetime import date, datetime, timedelta, timezone as dt_timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.cache import cache

TOKEN_PREFIX = 'kefai_'
INBOX_TITLE = 'Bandeja de entrada'
INBOX_COLOR = '#0ea5e9'
MAX_TITLE = 300
RATE_LIMIT = 30          # tareas
RATE_WINDOW = 60         # por minuto y clave
CARD_WIDTH = 300
ISO_DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def hash_token(token):
    return hashlib.sha256(token.encode('utf-8')).hexdigest()


def generate_token():
    """Devuelve (clave completa, prefijo visible, huella)."""
    token = TOKEN_PREFIX + secrets.token_urlsafe(32)
    return token, token[: len(TOKEN_PREFIX) + 4], hash_token(token)


def bearer_token(request):
    header = request.META.get('HTTP_AUTHORIZATION', '')
    if header.lower().startswith('bearer '):
        return header[7:].strip()
    return request.META.get('HTTP_X_KEFAI_TOKEN', '').strip()


def rate_limited(token_hash):
    key = f'quick-add:{token_hash}'
    if cache.add(key, 1, RATE_WINDOW):
        return False
    try:
        count = cache.incr(key)
    except ValueError:
        cache.set(key, 1, RATE_WINDOW)
        return False
    return count > RATE_LIMIT


def _now_iso():
    return datetime.now(dt_timezone.utc).isoformat().replace('+00:00', 'Z')


def local_today(tz_name):
    """Fecha de hoy en la zona horaria del usuario (UTC si no se conoce)."""
    try:
        zone = ZoneInfo(tz_name) if tz_name else dt_timezone.utc
    except (ZoneInfoNotFoundError, ValueError):
        zone = dt_timezone.utc
    return datetime.now(zone).date()


def valid_timezone(tz_name):
    if not isinstance(tz_name, str) or not tz_name or len(tz_name) > 64:
        return ''
    try:
        ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, ValueError):
        return ''
    return tz_name


def parse_due(value, today=None):
    """Acepta AAAA-MM-DD, 'hoy', 'mañana' o vacío."""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip().lower()
    today = today or date.today()
    if text == 'hoy':
        return today.isoformat()
    if text in ('mañana', 'manana'):
        return (today + timedelta(days=1)).isoformat()
    if ISO_DATE.match(text):
        try:
            return date.fromisoformat(text).isoformat()
        except ValueError:
            return None
    return None


def _sections(document):
    value = document.get('sections')
    return value if isinstance(value, list) else []


def _tasks(document):
    value = document.get('tasks')
    return value if isinstance(value, list) else []


def _normalize_label(text):
    """Lowercase, strip accents and punctuation for tolerant voice/Siri category matching."""
    cleaned = unicodedata.normalize('NFKD', str(text or ''))
    cleaned = ''.join(ch for ch in cleaned if not unicodedata.combining(ch))
    cleaned = re.sub(r'[^a-z0-9\s]+', ' ', cleaned.lower())
    return re.sub(r'\s+', ' ', cleaned).strip()


def find_existing_section(document, category):
    """Match an existing category tolerating accents, casing, and minor spacing (e.g. 'white dog' -> 'Whitedog')."""
    sections = _sections(document)
    wanted = _normalize_label(category)
    if not wanted:
        return None
    wanted_compact = wanted.replace(' ', '')

    # 1. Exact normalized match
    for section in sections:
        if isinstance(section, dict) and _normalize_label(section.get('title')) == wanted:
            return section
    # 2. Collapsed-space match ("white dog" == "whitedog")
    for section in sections:
        if isinstance(section, dict) and _normalize_label(section.get('title')).replace(' ', '') == wanted_compact:
            return section
    # 3. Substring match (when user says a unique prefix/word of a category)
    if len(wanted_compact) >= 3:
        for section in sections:
            if not isinstance(section, dict):
                continue
            norm = _normalize_label(section.get('title'))
            compact = norm.replace(' ', '')
            if wanted in norm or wanted_compact in compact:
                return section
    return None


def find_or_create_section(document, category):
    """Categoría por nombre (tolerante a tildes/espacios) o la bandeja de entrada."""
    matched = find_existing_section(document, category)
    if matched is not None:
        return matched, False

    sections = _sections(document)
    for section in sections:
        if (
            isinstance(section, dict)
            and not section.get('parentId')
            and _normalize_label(section.get('title')) == _normalize_label(INBOX_TITLE)
        ):
            return section, False

    roots = [s for s in sections if isinstance(s, dict) and not s.get('parentId')]
    right_edge = max(
        (float(s.get('x') or 0) + float(s.get('width') or CARD_WIDTH) for s in roots),
        default=-60.0,
    )
    now = _now_iso()
    section = {
        'id': f'sec-{uuid.uuid4().hex[:16]}',
        'parentId': None,
        'title': INBOX_TITLE,
        'notes': 'Tareas añadidas desde el atajo del iPhone. Muévelas a su categoría cuando quieras.',
        'color': INBOX_COLOR,
        'x': right_edge + 60,
        'y': 0,
        'width': CARD_WIDTH,
        'collapsed': False,
        'order': len(roots),
        'createdAt': now,
        'updatedAt': now,
    }
    return section, True


def complete_task(document, query, category=None):
    """Marca como completada la primera tarea pendiente que coincida con `query`."""
    wanted = _normalize_label(query)
    if not wanted:
        return None, None
    sections = _sections(document)
    sections_by_id = {s.get('id'): s for s in sections if isinstance(s, dict) and s.get('id')}
    target_section = find_existing_section(document, category) if category else None

    tasks = _tasks(document)
    matched_task = None
    for task in tasks:
        if not isinstance(task, dict) or task.get('status') == 'done':
            continue
        if target_section is not None and task.get('sectionId') != target_section.get('id'):
            continue
        title_norm = _normalize_label(task.get('title'))
        if wanted == title_norm or wanted in title_norm or title_norm in wanted:
            matched_task = task
            break

    if matched_task is None:
        return None, None

    now = _now_iso()
    matched_task['status'] = 'done'
    matched_task['completedAt'] = now
    matched_task['updatedAt'] = now

    active = document.get('activeMonthId')
    months = document.get('months')
    if isinstance(months, list):
        for month in months:
            if isinstance(month, dict) and month.get('id') == active:
                month['tasks'] = document['tasks']

    return matched_task, sections_by_id.get(matched_task.get('sectionId'))


def list_tasks(document, category=None, pending_only=True):
    """Lista tareas de una categoría específica o de todo el espacio."""
    sections = _sections(document)
    sections_by_id = {s.get('id'): s for s in sections if isinstance(s, dict) and s.get('id')}
    target_section = find_existing_section(document, category) if category else None
    if category and target_section is None:
        return None, []

    results = []
    for task in _tasks(document):
        if not isinstance(task, dict):
            continue
        if pending_only and task.get('status') == 'done':
            continue
        if target_section is not None and task.get('sectionId') != target_section.get('id'):
            continue
        sec = sections_by_id.get(task.get('sectionId'))
        results.append({
            'id': task.get('id', ''),
            'title': task.get('title', ''),
            'status': task.get('status', 'not_started'),
            'due': task.get('due'),
            'category': sec.get('title', '') if sec else '',
        })
    return target_section, results


def add_task(document, title, category=None, due=None):
    """Añade la tarea al documento (lo modifica) y devuelve (tarea, categoría)."""
    section, created = find_or_create_section(document, category)
    if created:
        document['sections'] = [*_sections(document), section]
    tasks = _tasks(document)
    siblings = [
        t for t in tasks
        if isinstance(t, dict) and t.get('sectionId') == section['id'] and not t.get('parentId')
    ]
    now = _now_iso()
    task = {
        'id': f'task-{uuid.uuid4().hex[:16]}',
        'sectionId': section['id'],
        'parentId': None,
        'title': title,
        'notes': '',
        'status': 'not_started',
        'priority': 'medium',
        'urgent': False,
        'due': due,
        'tags': [],
        'order': max((int(t.get('order') or 0) for t in siblings), default=-1) + 1,
        'createdAt': now,
        'updatedAt': now,
        'completedAt': None,
    }
    document['tasks'] = [*tasks, task]

    # El mes activo también vive como copia en `months`: se mantiene igual.
    active = document.get('activeMonthId')
    months = document.get('months')
    if isinstance(months, list):
        for month in months:
            if isinstance(month, dict) and month.get('id') == active:
                month['sections'] = document['sections']
                month['tasks'] = document['tasks']
    return task, section
