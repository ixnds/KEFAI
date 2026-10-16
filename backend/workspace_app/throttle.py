"""Límite simple de intentos fallidos de inicio de sesión usando la caché de Django."""
from django.core.cache import cache

MAX_FAILURES = 8
WINDOW_SECONDS = 15 * 60


def _client_ip(request):
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', '')


def _key(request, username):
    return f'login-failures:{username.lower()}:{_client_ip(request)}'


def is_locked(request, username):
    return cache.get(_key(request, username), 0) >= MAX_FAILURES


def register_failure(request, username):
    key = _key(request, username)
    if cache.add(key, 1, WINDOW_SECONDS):
        return
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 1, WINDOW_SECONDS)


def reset(request, username):
    cache.delete(_key(request, username))
