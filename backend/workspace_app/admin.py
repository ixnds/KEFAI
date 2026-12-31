from django.contrib import admin

from .models import (
    AssistantMemory,
    AutomationFlow,
    CommandLog,
    DynamicSection,
    DynamicWidget,
    InBriefingState,
    QuickAddToken,
    WorkspaceDocument,
    WorkspaceSnapshot,
)


@admin.register(WorkspaceDocument)
class WorkspaceDocumentAdmin(admin.ModelAdmin):
    list_display = ('user', 'revision', 'updated_at')
    search_fields = ('user__username', 'user__email')
    readonly_fields = ('user', 'revision', 'updated_at', 'document')


@admin.register(WorkspaceSnapshot)
class WorkspaceSnapshotAdmin(admin.ModelAdmin):
    list_display = ('user', 'revision', 'reason', 'size', 'created_at')
    list_filter = ('reason',)
    search_fields = ('user__username', 'user__email')
    readonly_fields = ('user', 'revision', 'reason', 'size', 'created_at', 'document')


@admin.register(QuickAddToken)
class QuickAddTokenAdmin(admin.ModelAdmin):
    list_display = ('user', 'prefix', 'created_at', 'last_used_at')
    search_fields = ('user__username', 'user__email')
    readonly_fields = ('user', 'prefix', 'created_at', 'last_used_at')
    exclude = ('key_hash',)


@admin.register(DynamicSection)
class DynamicSectionAdmin(admin.ModelAdmin):
    list_display = ('user', 'slug', 'title', 'sort_order', 'is_enabled', 'updated_at')
    list_filter = ('is_enabled',)
    search_fields = ('user__username', 'slug', 'title')


@admin.register(DynamicWidget)
class DynamicWidgetAdmin(admin.ModelAdmin):
    list_display = ('user', 'section', 'type', 'title', 'refresh_policy', 'updated_at')
    list_filter = ('type', 'refresh_policy')


@admin.register(AssistantMemory)
class AssistantMemoryAdmin(admin.ModelAdmin):
    list_display = ('user', 'category', 'key', 'confidence', 'source', 'updated_at')
    list_filter = ('category', 'source')


@admin.register(AutomationFlow)
class AutomationFlowAdmin(admin.ModelAdmin):
    list_display = ('user', 'slug', 'name', 'trigger_type', 'status', 'last_run_at')
    list_filter = ('trigger_type', 'status')


@admin.register(CommandLog)
class CommandLogAdmin(admin.ModelAdmin):
    list_display = ('user', 'status', 'latency_ms', 'created_at')
    list_filter = ('status',)
    readonly_fields = ('user', 'raw_input', 'parsed_intent_json', 'executed_tools_json', 'status', 'latency_ms', 'created_at')


@admin.register(InBriefingState)
class InBriefingStateAdmin(admin.ModelAdmin):
    list_display = ('user', 'updated_at')
    search_fields = ('user__username', 'user__email')
    readonly_fields = ('user', 'updated_at')
