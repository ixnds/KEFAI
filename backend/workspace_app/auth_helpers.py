"""Authentication and rate-limiting helpers for KEFAI Jarvis & automation endpoints.

Supports two secure authentication channels:
1. Authenticated Django browser session (with CSRF enforced on mutating web requests).
2. Bearer / X-KEFAI-Token API key:
   - Personal `QuickAddToken` (SHA-256 hashed per user, prefixed `kefai_`)
   - Optional server-level `KEFAI_ACTION_TOKEN` (constant-time comparison, scoped to
     `KEFAI_ACTION_USER` or the earliest active user/superuser).
"""

import hmac
from os import environ

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.http import JsonResponse
from django.middleware.csrf import CsrfViewMiddleware
from django.utils import timezone

from . import quick_add
from .models import QuickAddToken

User = get_user_model()


def _resolve_action_user():
    configured = environ.get('KEFAI_ACTION_USER', '').strip()
    if configured:
        user = User.objects.filter(username__iexact=configured, is_active=True).first()
        if user is None and '@' in configured:
            user = User.objects.filter(email__iexact=configured, is_active=True).first()
        if user is not None:
            return user
    return (
        User.objects.filter(is_active=True, is_superuser=True).order_by('id').first()
        or User.objects.filter(is_active=True).order_by('id').first()
    )


def _enforce_csrf(request):
    """Run Django's CSRF check when authenticating via browser session cookie."""
    middleware = CsrfViewMiddleware(lambda req: None)
    reason = middleware.process_view(request, None, (), {})
    if reason is not None:
        return JsonResponse({'error': 'Token CSRF inválido o ausente.'}, status=403)
    return None


def authenticate_jarvis_request(request, *, require_csrf_for_session=True):
    """Return `(user, auth_mode, error_response)`.

    `auth_mode` is one of `'quick_token'`, `'action_token'`, `'session'`.
    Never logs raw tokens or secrets.
    """
    raw_token = quick_add.bearer_token(request)
    if raw_token:
        if raw_token.startswith(quick_add.TOKEN_PREFIX):
            key_hash = quick_add.hash_token(raw_token)
            token = QuickAddToken.objects.select_related('user').filter(key_hash=key_hash).first()
            if token is not None and token.user.is_active:
                token.last_used_at = timezone.now()
                token.save(update_fields=['last_used_at'])
                return token.user, 'quick_token', None
            return None, None, JsonResponse({'error': 'Token de KEFAI inválido o revocado.'}, status=401)

        server_token = environ.get('KEFAI_ACTION_TOKEN', '').strip()
        if server_token and hmac.compare_digest(raw_token, server_token):
            user = _resolve_action_user()
            if user is None:
                return None, None, JsonResponse(
                    {'error': 'No hay un usuario activo configurado para KEFAI_ACTION_TOKEN.'},
                    status=401,
                )
            return user, 'action_token', None

        return None, None, JsonResponse({'error': 'Credencial Bearer no válida.'}, status=401)

    if request.user.is_authenticated and request.user.is_active:
        if require_csrf_for_session and request.method not in ('GET', 'HEAD', 'OPTIONS'):
            csrf_error = _enforce_csrf(request)
            if csrf_error is not None:
                return None, None, csrf_error
        return request.user, 'session', None

    return None, None, JsonResponse({'error': 'Autenticación requerida.'}, status=401)


def is_rate_limited(scope, identity, *, limit=30, window_seconds=60):
    """Simple per-scope, per-identity sliding counter using Django cache."""
    key = f'jarvis-rl:{scope}:{identity}'
    if cache.add(key, 1, window_seconds):
        return False
    try:
        count = cache.incr(key)
    except ValueError:
        cache.set(key, 1, window_seconds)
        return False
    return count > limit
