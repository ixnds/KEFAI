from django.urls import path

from .views import (
    AccountDeleteView,
    AccountExportView,
    AccountView,
    CsrfView,
    HealthView,
    LoginView,
    LogoutView,
    PasswordChangeView,
    QuickAddTaskView,
    QuickAddTokenView,
    RegisterView,
    WorkspaceDocumentView,
    WorkspaceHistoryEntryView,
    WorkspaceHistoryRestoreView,
    WorkspaceHistoryView,
)

urlpatterns = [
    path('health/', HealthView.as_view(), name='health'),
    path('auth/csrf/', CsrfView.as_view(), name='auth-csrf'),
    path('auth/me/', AccountView.as_view(), name='auth-me'),
    path('auth/register/', RegisterView.as_view(), name='auth-register'),
    path('auth/login/', LoginView.as_view(), name='auth-login'),
    path('auth/logout/', LogoutView.as_view(), name='auth-logout'),
    path('auth/password/', PasswordChangeView.as_view(), name='auth-password'),
    path('auth/account/', AccountDeleteView.as_view(), name='auth-account'),
    path('auth/export/', AccountExportView.as_view(), name='auth-export'),
    path('auth/quick-token/', QuickAddTokenView.as_view(), name='auth-quick-token'),
    path('quick/tasks/', QuickAddTaskView.as_view(), name='quick-add-task'),
    path('workspace/', WorkspaceDocumentView.as_view(), name='workspace-document'),
    path('workspace/history/', WorkspaceHistoryView.as_view(), name='workspace-history'),
    path(
        'workspace/history/<int:snapshot_id>/',
        WorkspaceHistoryEntryView.as_view(),
        name='workspace-history-entry',
    ),
    path(
        'workspace/history/<int:snapshot_id>/restore/',
        WorkspaceHistoryRestoreView.as_view(),
        name='workspace-history-restore',
    ),
]
