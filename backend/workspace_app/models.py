from django.db import models
from django.conf import settings


class WorkspaceDocument(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        related_name='workspace_document',
        on_delete=models.CASCADE,
    )
    document = models.JSONField()
    revision = models.PositiveBigIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.user_id} workspace (v{self.revision})'


class Workspace(models.Model):
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    viewport_x = models.FloatField(default=0)
    viewport_y = models.FloatField(default=0)
    viewport_zoom = models.FloatField(default=1.0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name


class Section(models.Model):
    workspace = models.ForeignKey(Workspace, related_name='sections', on_delete=models.CASCADE)
    title = models.CharField(max_length=200)
    x = models.FloatField(default=0)
    y = models.FloatField(default=0)
    width = models.FloatField(default=320)
    height = models.FloatField(default=220)
    color = models.CharField(max_length=50, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.title


class Tag(models.Model):
    name = models.CharField(max_length=80, unique=True)
    color = models.CharField(max_length=30, default='#acc98f')

    def __str__(self):
        return self.name


class Task(models.Model):
    STATUS_CHOICES = [
        ('not_started', 'No Hecha'),
        ('in_progress', 'Pendiente'),
        ('done', 'Hecha'),
        ('blocked', 'Bloqueada'),
    ]

    PRIORITY_CHOICES = [
        ('low', 'Baja'),
        ('medium', 'Media'),
        ('high', 'Alta'),
    ]

    section = models.ForeignKey(Section, related_name='tasks', on_delete=models.CASCADE)
    parent = models.ForeignKey('self', null=True, blank=True, related_name='subtasks', on_delete=models.CASCADE)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='not_started')
    priority = models.CharField(max_length=30, choices=PRIORITY_CHOICES, default='medium')
    urgency = models.BooleanField(default=False)
    tags = models.ManyToManyField(Tag, blank=True)
    position_x = models.FloatField(default=0)
    position_y = models.FloatField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.title


class WorkspaceSnapshot(models.Model):
    """Copia de seguridad de una versión anterior del documento de un usuario."""

    REASON_CHOICES = [
        ('auto', 'Automática'),
        ('before_restore', 'Antes de restaurar'),
        ('manual', 'Manual'),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name='workspace_snapshots',
        on_delete=models.CASCADE,
    )
    revision = models.PositiveBigIntegerField()
    document = models.JSONField()
    reason = models.CharField(max_length=20, choices=REASON_CHOICES, default='auto')
    size = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [models.Index(fields=['user', '-created_at'])]

    def __str__(self):
        return f'{self.user_id} snapshot v{self.revision} ({self.reason})'


class QuickAddToken(models.Model):
    """Clave personal para añadir tareas desde fuera de la app (Atajos de iPhone).

    Solo se guarda la huella SHA-256: la clave completa se muestra una única vez
    al crearla. Cada usuario tiene como máximo una clave activa.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        related_name='quick_add_token',
        on_delete=models.CASCADE,
    )
    key_hash = models.CharField(max_length=64, unique=True)
    prefix = models.CharField(max_length=16)
    # Zona horaria del dispositivo que creó la clave: "hoy" y "mañana" se entienden en su hora local.
    timezone = models.CharField(max_length=64, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f'{self.user_id} quick-add token {self.prefix}…'
