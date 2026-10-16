"""Historial de versiones del workspace: copias automáticas y retención."""
import json
from datetime import timedelta

from django.utils import timezone

from .models import WorkspaceSnapshot

SNAPSHOT_INTERVAL = timedelta(minutes=15)
KEEP_LATEST = 30
KEEP_DAILY_DAYS = 30
MAX_DOCUMENT_BYTES = 4 * 1024 * 1024


def document_size(document):
    return len(json.dumps(document, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))


def document_summary(document):
    def count(key):
        value = document.get(key) if isinstance(document, dict) else None
        return len(value) if isinstance(value, list) else 0

    return {'sections': count('sections'), 'tasks': count('tasks'), 'months': count('months')}


def validate_document(document):
    """Devuelve un mensaje de error en español o None si el documento es aceptable."""
    if not isinstance(document, dict):
        return 'El documento debe ser un objeto JSON.'
    for key in ('sections', 'tasks', 'months', 'trash'):
        if key in document and not isinstance(document[key], list):
            return f'El documento no es válido: "{key}" debe ser una lista.'
    if 'settings' in document and not isinstance(document['settings'], dict):
        return 'El documento no es válido: "settings" debe ser un objeto.'
    if document_size(document) > MAX_DOCUMENT_BYTES:
        return 'El workspace supera el tamaño máximo de 4 MB. Vacía la papelera o archiva meses antiguos.'
    return None


def create_snapshot(user, revision, document, reason='auto'):
    return WorkspaceSnapshot.objects.create(
        user=user,
        revision=revision,
        document=document,
        reason=reason,
        size=document_size(document),
    )


def maybe_snapshot_before_save(user, record):
    """Guarda la versión que se va a sobrescribir si la última copia es antigua."""
    if record is None:
        return None
    last = WorkspaceSnapshot.objects.filter(user=user).order_by('-created_at', '-id').first()
    if last is not None and timezone.now() - last.created_at < SNAPSHOT_INTERVAL:
        return None
    snapshot = create_snapshot(user, record.revision, record.document)
    prune_snapshots(user)
    return snapshot


def prune_snapshots(user):
    """Conserva las últimas KEEP_LATEST copias y una por día durante KEEP_DAILY_DAYS días."""
    snapshots = list(
        WorkspaceSnapshot.objects.filter(user=user)
        .order_by('-created_at', '-id')
        .values_list('id', 'created_at')
    )
    keep = {snapshot_id for snapshot_id, _ in snapshots[:KEEP_LATEST]}
    cutoff = timezone.now() - timedelta(days=KEEP_DAILY_DAYS)
    seen_days = set()
    for snapshot_id, created_at in snapshots:
        if created_at < cutoff:
            continue
        day = created_at.date()
        if day not in seen_days:
            seen_days.add(day)
            keep.add(snapshot_id)
    stale = [snapshot_id for snapshot_id, _ in snapshots if snapshot_id not in keep]
    if stale:
        WorkspaceSnapshot.objects.filter(id__in=stale).delete()


def snapshot_payload(snapshot, include_document=False):
    payload = {
        'id': snapshot.id,
        'revision': snapshot.revision,
        'reason': snapshot.reason,
        'size': snapshot.size,
        'createdAt': snapshot.created_at.isoformat(),
        'summary': document_summary(snapshot.document),
    }
    if include_document:
        payload['document'] = snapshot.document
    return payload
