import uuid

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


class DynamicSection(models.Model):
    """Schema-driven UI section persisted in DB and manageable via Jarvis or CRUD API."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name='dynamic_sections',
        on_delete=models.CASCADE,
    )
    slug = models.SlugField(max_length=120)
    title = models.CharField(max_length=200)
    icon = models.CharField(max_length=80, default='sparkles')
    layout_json = models.JSONField(default=dict, blank=True)
    sort_order = models.IntegerField(default=0)
    is_enabled = models.BooleanField(default=True)
    metadata_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'kefai_dynamic_sections'
        ordering = ['sort_order', 'title']
        constraints = [
            models.UniqueConstraint(fields=['user', 'slug'], name='uniq_dynamic_section_user_slug'),
        ]
        indexes = [models.Index(fields=['user', 'is_enabled', 'sort_order'])]

    def __str__(self):
        return f'{self.user_id}:{self.slug}'


class DynamicWidget(models.Model):
    """Modular widget attached to a DynamicSection, configured purely via JSON schema."""

    TYPE_CHOICES = [
        ('kpi', 'KPI'),
        ('checklist', 'Checklist'),
        ('notes', 'Notes'),
        ('quick_actions', 'Quick Actions'),
        ('feed', 'Feed'),
        ('status', 'Status'),
        ('custom', 'Custom'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name='dynamic_widgets',
        on_delete=models.CASCADE,
    )
    section = models.ForeignKey(
        DynamicSection,
        related_name='widgets',
        on_delete=models.CASCADE,
    )
    type = models.CharField(max_length=60, choices=TYPE_CHOICES, default='notes')
    title = models.CharField(max_length=200, blank=True, default='')
    config_json = models.JSONField(default=dict, blank=True)
    data_source_config = models.JSONField(default=dict, blank=True)
    refresh_policy = models.CharField(max_length=40, default='manual')
    sort_order = models.IntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'kefai_dynamic_widgets'
        ordering = ['sort_order', 'updated_at']
        indexes = [models.Index(fields=['section', 'sort_order'])]

    def __str__(self):
        return f'{self.section_id}:{self.type}'


class AssistantMemory(models.Model):
    """Long-term structured personal OS memory persisted across sessions and AI tools."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name='assistant_memories',
        on_delete=models.CASCADE,
    )
    category = models.CharField(max_length=80, default='general', db_index=True)
    key = models.CharField(max_length=120)
    value_json = models.JSONField(default=dict, blank=True)
    confidence = models.FloatField(default=1.0)
    source = models.CharField(max_length=80, default='assistant')
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'kefai_assistant_memory'
        ordering = ['-updated_at']
        constraints = [
            models.UniqueConstraint(fields=['user', 'category', 'key'], name='uniq_assistant_memory_key'),
        ]

    def __str__(self):
        return f'{self.user_id}:{self.category}/{self.key}'


class AutomationFlow(models.Model):
    """One-button or triggered automation pipeline stored as JSON steps."""

    TRIGGER_CHOICES = [
        ('manual', 'Manual'),
        ('shortcut', 'iOS Shortcut'),
        ('schedule', 'Schedule'),
        ('event', 'Event'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name='automation_flows',
        on_delete=models.CASCADE,
    )
    slug = models.SlugField(max_length=120)
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default='')
    trigger_type = models.CharField(max_length=40, choices=TRIGGER_CHOICES, default='manual')
    trigger_config_json = models.JSONField(default=dict, blank=True)
    action_pipeline_json = models.JSONField(default=list, blank=True)
    last_run_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=30, default='ready')
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'kefai_automation_flows'
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(fields=['user', 'slug'], name='uniq_automation_flow_user_slug'),
        ]

    def __str__(self):
        return f'{self.user_id}:{self.slug}'


class CommandLog(models.Model):
    """Structured audit trail of natural-language Jarvis commands (zero secrets stored)."""

    STATUS_CHOICES = [
        ('completed', 'Completed'),
        ('dry_run', 'Dry Run'),
        ('confirmation_required', 'Confirmation Required'),
        ('error', 'Error'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name='command_logs',
        on_delete=models.CASCADE,
    )
    raw_input = models.TextField()
    parsed_intent_json = models.JSONField(default=dict, blank=True)
    executed_tools_json = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='completed')
    latency_ms = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'kefai_command_logs'
        ordering = ['-created_at']
        indexes = [models.Index(fields=['user', '-created_at'])]

    def __str__(self):
        return f'{self.user_id}:{self.status} ({self.latency_ms}ms)'


class ConnectedAccount(models.Model):
    """Per-user encrypted Google OAuth2 or IMAP/SMTP email integration."""

    PROVIDER_CHOICES = [
        ('google', 'Google (Calendar + Gmail)'),
        ('imap_email', 'Correo IMAP/SMTP'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name='connected_accounts',
        on_delete=models.CASCADE,
    )
    provider = models.CharField(max_length=32, choices=PROVIDER_CHOICES, db_index=True)
    account_email = models.EmailField(max_length=254)
    display_name = models.CharField(max_length=160, blank=True, default='')
    scopes = models.JSONField(default=list, blank=True)
    credentials_encrypted = models.TextField(blank=True, default='')
    config_json = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True)
    token_expires_at = models.DateTimeField(null=True, blank=True)
    last_sync_at = models.DateTimeField(null=True, blank=True)
    last_error = models.CharField(max_length=300, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'kefai_connected_accounts'
        ordering = ['-updated_at']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'provider', 'account_email'],
                name='uniq_connected_account_user_provider_email',
            ),
        ]
        indexes = [models.Index(fields=['user', 'provider', 'is_active'])]

    def __str__(self):
        return f'{self.user_id}:{self.provider}:{self.account_email}'


class InBriefingState(models.Model):
    """Per-user persisted state for the integrated inBriefing daily briefing & KAB Timesheet view."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        related_name='inbriefing_state',
        on_delete=models.CASCADE,
    )
    briefing_json = models.JSONField(default=dict, blank=True)
    kab_json = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'kefai_inbriefing_state'

    def __str__(self):
        return f'{self.user_id}:inbriefing'
