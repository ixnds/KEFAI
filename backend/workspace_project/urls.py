from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, Http404
from django.urls import include, path, re_path


def frontend_app(request):
    """Devuelve la app web (index.html) para cualquier ruta que no sea de la API."""
    index = settings.FRONTEND_DIST / 'index.html'
    if not index.is_file():
        raise Http404('La app web no está incluida en este despliegue.')
    response = FileResponse(index.open('rb'), content_type='text/html; charset=utf-8')
    response['Cache-Control'] = 'no-cache'
    return response


urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('workspace_app.urls')),
    re_path(r'^(?!api/|admin/|static/).*$', frontend_app, name='frontend-app'),
]
