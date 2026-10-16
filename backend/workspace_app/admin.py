from django.contrib import admin

from .models import WorkspaceDocument, WorkspaceSnapshot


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
