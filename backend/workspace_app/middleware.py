from django.utils import timezone


class SlidingSessionMiddleware:
    """Renueva una vez al día la sesión de quien eligió mantenerla iniciada.

    Así quien usa KEFAI con regularidad nunca vuelve a ver la pantalla de acceso,
    sin escribir la sesión en la base de datos en cada petición (la app consulta
    el servidor cada pocos segundos).
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        session = getattr(request, 'session', None)
        user = getattr(request, 'user', None)
        if (
            session is not None
            and user is not None
            and user.is_authenticated
            and not session.get_expire_at_browser_close()
        ):
            today = timezone.localdate().isoformat()
            if session.get('renewed_on') != today:
                # Marcar la sesión como modificada hace que SessionMiddleware
                # la guarde y reenvíe la cookie con la caducidad completa.
                session['renewed_on'] = today
        return response
