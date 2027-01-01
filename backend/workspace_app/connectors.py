"""Multi-User External Connectors for KEFAI Jarvis (Google OAuth2 + IMAP/SMTP Email).

Every KEFAI user can independently connect and manage:
1. Their own Google account (Google Calendar + Gmail) via 1-click OAuth 2.0.
2. Their own Email account (Gmail App Password, Outlook, iCloud, Yahoo, or custom IMAP/SMTP).

Security guarantees:
- All OAuth tokens and email passwords are encrypted at rest with Fernet (`crypto.py`).
- Strict per-user scoping: a user can only inspect, test, use, or disconnect their own accounts.
- Zero credentials, tokens, or secrets are ever returned in JSON responses or written to logs.
"""

from __future__ import annotations

import base64
import email
import imaplib
import json
import logging
import re
import secrets
import smtplib
import uuid
from datetime import datetime, timedelta, timezone as dt_timezone
from email.header import decode_header
from email.message import EmailMessage
from os import environ
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.contrib.auth import get_user_model
from django.core.signing import BadSignature, SignatureExpired, TimestampSigner
from django.utils import timezone

from . import crypto
from .models import ConnectedAccount

logger = logging.getLogger('kefai.connectors')
User = get_user_model()

HTTP_TIMEOUT_SECONDS = 10
OAUTH_STATE_MAX_AGE_SECONDS = 600
URGENT_KEYWORDS = ('urgente', 'vencimiento', 'factura', 'boleta', 'pago', 'reunión', 'meeting', 'invoice', 'alert')

GOOGLE_OAUTH_SCOPES = [
    'openid',
    'email',
    'profile',
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/gmail.modify',
]

EMAIL_PROVIDER_PRESETS: dict[str, dict[str, Any]] = {
    'gmail': {
        'label': 'Gmail (Contraseña de aplicación)',
        'imap_host': 'imap.gmail.com',
        'imap_port': 993,
        'smtp_host': 'smtp.gmail.com',
        'smtp_port': 587,
        'hint': 'Crea una Contraseña de Aplicación de 16 caracteres en myaccount.google.com/apppasswords.',
    },
    'outlook': {
        'label': 'Outlook / Hotmail / Live',
        'imap_host': 'outlook.office365.com',
        'imap_port': 993,
        'smtp_host': 'smtp.office365.com',
        'smtp_port': 587,
        'hint': 'Usa tu correo Outlook y contraseña de aplicación o IMAP habilitado.',
    },
    'icloud': {
        'label': 'iCloud Mail (Apple)',
        'imap_host': 'imap.mail.me.com',
        'imap_port': 993,
        'smtp_host': 'smtp.mail.me.com',
        'smtp_port': 587,
        'hint': 'Genera una contraseña específica de app en appleid.apple.com.',
    },
    'yahoo': {
        'label': 'Yahoo Mail',
        'imap_host': 'imap.mail.yahoo.com',
        'imap_port': 993,
        'smtp_host': 'smtp.mail.yahoo.com',
        'smtp_port': 587,
        'hint': 'Genera una contraseña de aplicación en Seguridad de tu cuenta Yahoo.',
    },
    'custom': {
        'label': 'Servidor IMAP / SMTP personalizado',
        'imap_host': '',
        'imap_port': 993,
        'smtp_host': '',
        'smtp_port': 587,
        'hint': 'Ingresa los servidores IMAP SSL (993) y SMTP STARTTLS (587) de tu dominio.',
    },
}

EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')


def _decode_mime_header(raw: str | None) -> str:
    if not raw:
        return ''
    parts = []
    for chunk, encoding in decode_header(raw):
        if isinstance(chunk, bytes):
            parts.append(chunk.decode(encoding or 'utf-8', errors='replace'))
        else:
            parts.append(str(chunk))
    return ''.join(parts).strip()


def _oauth_signer() -> TimestampSigner:
    return TimestampSigner(salt='kefai-google-oauth-state-v1')


def is_google_oauth_app_configured() -> bool:
    return bool(environ.get('GOOGLE_CLIENT_ID', '').strip() and environ.get('GOOGLE_CLIENT_SECRET', '').strip())


def get_google_redirect_uri(request=None) -> str:
    explicit = environ.get('GOOGLE_OAUTH_REDIRECT_URI', '').strip()
    if explicit:
        return explicit
    frontend_base = environ.get('FRONTEND_BASE_URL', '').strip().rstrip('/')
    if frontend_base:
        return f'{frontend_base}/api/connectors/google/callback'
    if request is not None:
        return request.build_absolute_uri('/api/connectors/google/callback')
    return 'https://kefai-app-production.up.railway.app/api/connectors/google/callback'


def serialize_connected_account(account: ConnectedAccount) -> dict[str, Any]:
    """Return strictly non-sensitive metadata for a user's ConnectedAccount."""
    cfg = account.config_json or {}
    return {
        'id': str(account.id),
        'provider': account.provider,
        'account_email': account.account_email,
        'display_name': account.display_name or account.account_email,
        'scopes': account.scopes or [],
        'config': {
            'preset': cfg.get('preset', 'google' if account.provider == 'google' else 'custom'),
            'calendar_id': cfg.get('calendar_id', 'primary'),
            'imap_host': cfg.get('imap_host', ''),
            'smtp_host': cfg.get('smtp_host', ''),
            'mailbox': cfg.get('mailbox', 'INBOX'),
        },
        'is_active': account.is_active,
        'last_sync_at': account.last_sync_at.isoformat() if account.last_sync_at else None,
        'last_error': account.last_error or '',
        'created_at': account.created_at.isoformat(),
    }


def list_user_accounts(user) -> list[ConnectedAccount]:
    if user is None or not getattr(user, 'is_authenticated', False):
        return []
    return list(ConnectedAccount.objects.filter(user=user, is_active=True).order_by('-updated_at'))


def _pick_account(user, provider: str, account_id: str | None = None) -> ConnectedAccount | None:
    if user is None or not getattr(user, 'is_authenticated', False):
        return None
    qs = ConnectedAccount.objects.filter(user=user, provider=provider, is_active=True)
    if account_id:
        try:
            uid = uuid.UUID(str(account_id))
            found = qs.filter(id=uid).first()
            if found is not None:
                return found
        except ValueError:
            pass
    return qs.order_by('-updated_at').first()


# ---------------------------------------------------------------------------
# Multi-user Google OAuth 2.0 Web Flow
# ---------------------------------------------------------------------------


def build_google_oauth_start(user, request=None) -> dict[str, Any]:
    """Build a CSRF-safe Google OAuth 2.0 authorization URL bound to `user`."""
    client_id = environ.get('GOOGLE_CLIENT_ID', '').strip()
    client_secret = environ.get('GOOGLE_CLIENT_SECRET', '').strip()
    redirect_uri = get_google_redirect_uri(request)
    if not (client_id and client_secret):
        return {
            'ok': False,
            'configured': False,
            'redirect_uri': redirect_uri,
            'error': (
                'El inicio con 1 clic de Google aún requiere cargar GOOGLE_CLIENT_ID y '
                'GOOGLE_CLIENT_SECRET en Railway (una sola vez para toda la app). '
                'Mientras tanto, cualquier usuario puede conectar su Gmail inmediatamente '
                'con «Conectar Correo» usando una Contraseña de Aplicación.'
            ),
        }

    state_payload = f'{user.pk}:{secrets.token_urlsafe(16)}'
    signed_state = _oauth_signer().sign(state_payload)
    params = urlencode({
        'client_id': client_id,
        'redirect_uri': redirect_uri,
        'response_type': 'code',
        'scope': ' '.join(GOOGLE_OAUTH_SCOPES),
        'access_type': 'offline',
        'include_granted_scopes': 'true',
        'prompt': 'consent',
        'state': signed_state,
    })
    return {
        'ok': True,
        'configured': True,
        'redirect_uri': redirect_uri,
        'authUrl': f'https://accounts.google.com/o/oauth2/v2/auth?{params}',
    }


def complete_google_oauth_callback(code: str, state: str, request=None) -> tuple[ConnectedAccount | None, str | None]:
    """Verify OAuth state, exchange authorization code for tokens, and persist encrypted account."""
    if not code or not state:
        return None, 'Faltan parámetros de autorización de Google.'
    if not is_google_oauth_app_configured():
        return None, 'Credenciales de aplicación Google OAuth no configuradas en el servidor.'

    try:
        unsigned = _oauth_signer().unsign(state, max_age=OAUTH_STATE_MAX_AGE_SECONDS)
        user_id_str = unsigned.split(':', 1)[0]
        user = User.objects.filter(pk=int(user_id_str), is_active=True).first()
    except (BadSignature, SignatureExpired, ValueError):
        return None, 'El enlace de autorización expiró o no es válido. Intenta conectar nuevamente.'

    if user is None:
        return None, 'Usuario de KEFAI no encontrado o inactivo.'

    redirect_uri = get_google_redirect_uri(request)
    token_body = urlencode({
        'code': code,
        'client_id': environ.get('GOOGLE_CLIENT_ID', '').strip(),
        'client_secret': environ.get('GOOGLE_CLIENT_SECRET', '').strip(),
        'redirect_uri': redirect_uri,
        'grant_type': 'authorization_code',
    }).encode('utf-8')
    token_req = Request(
        'https://oauth2.googleapis.com/token',
        data=token_body,
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
        method='POST',
    )
    try:
        with urlopen(token_req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            token_data = json.loads(resp.read().decode('utf-8'))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning('Google OAuth code exchange failed (%s).', type(exc).__name__)
        return None, 'No se pudo completar el intercambio de tokens con Google.'

    access_token = str(token_data.get('access_token') or '').strip()
    refresh_token = str(token_data.get('refresh_token') or '').strip()
    expires_in = int(token_data.get('expires_in') or 3600)
    granted_scopes = str(token_data.get('scope') or '').split()
    if not access_token:
        return None, 'Google no devolvió un token de acceso válido.'

    # Fetch Google account email & display name
    email_addr = ''
    display_name = ''
    info_req = Request(
        'https://www.googleapis.com/oauth2/v2/userinfo',
        headers={'Authorization': f'Bearer {access_token}', 'Accept': 'application/json'},
    )
    try:
        with urlopen(info_req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            profile = json.loads(resp.read().decode('utf-8'))
            email_addr = str(profile.get('email') or '').strip().lower()
            display_name = str(profile.get('name') or '').strip()[:160]
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning('Google userinfo lookup failed (%s).', type(exc).__name__)

    if not email_addr:
        email_addr = (user.email or f'{user.username}@google.local').lower()

    # Preserve an existing refresh_token if Google omitted it on re-consent
    existing = ConnectedAccount.objects.filter(user=user, provider='google', account_email=email_addr).first()
    if not refresh_token and existing is not None:
        prev_creds = crypto.decrypt_credentials(existing.credentials_encrypted)
        refresh_token = str(prev_creds.get('refresh_token') or '').strip()

    encrypted = crypto.encrypt_credentials({
        'access_token': access_token,
        'refresh_token': refresh_token,
    })
    expires_at = timezone.now() + timedelta(seconds=max(60, expires_in - 60))

    account, _ = ConnectedAccount.objects.update_or_create(
        user=user,
        provider='google',
        account_email=email_addr,
        defaults={
            'display_name': display_name or email_addr,
            'scopes': granted_scopes or GOOGLE_OAUTH_SCOPES,
            'credentials_encrypted': encrypted,
            'config_json': {'preset': 'google', 'calendar_id': 'primary'},
            'is_active': True,
            'token_expires_at': expires_at,
            'last_sync_at': timezone.now(),
            'last_error': '',
        },
    )
    return account, None


def _refresh_google_token_for_account(account: ConnectedAccount) -> str | None:
    creds = crypto.decrypt_credentials(account.credentials_encrypted)
    access_token = str(creds.get('access_token') or '').strip()
    refresh_token = str(creds.get('refresh_token') or '').strip()

    if access_token and account.token_expires_at and account.token_expires_at > timezone.now() + timedelta(seconds=45):
        return access_token

    client_id = environ.get('GOOGLE_CLIENT_ID', '').strip()
    client_secret = environ.get('GOOGLE_CLIENT_SECRET', '').strip()
    if not (client_id and client_secret and refresh_token):
        return access_token or None

    payload = urlencode({
        'client_id': client_id,
        'client_secret': client_secret,
        'refresh_token': refresh_token,
        'grant_type': 'refresh_token',
    }).encode('utf-8')
    req = Request(
        'https://oauth2.googleapis.com/token',
        data=payload,
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
        method='POST',
    )
    try:
        with urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            new_access = str(data.get('access_token') or '').strip()
            expires_in = int(data.get('expires_in') or 3600)
            if new_access:
                account.credentials_encrypted = crypto.encrypt_credentials({
                    'access_token': new_access,
                    'refresh_token': refresh_token,
                })
                account.token_expires_at = timezone.now() + timedelta(seconds=max(60, expires_in - 60))
                account.last_error = ''
                account.save(update_fields=['credentials_encrypted', 'token_expires_at', 'last_error', 'updated_at'])
                return new_access
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning('Per-user Google token refresh failed (%s).', type(exc).__name__)
        account.last_error = f'Error renovando sesión Google ({type(exc).__name__}). Vuelve a conectar.'
        account.save(update_fields=['last_error', 'updated_at'])
    return None


def _resolve_env_google_access_token() -> str | None:
    """Legacy fallback: resolve a global Google OAuth2 token from server env vars."""
    direct = environ.get('GOOGLE_OAUTH_ACCESS_TOKEN', '').strip()
    if direct:
        return direct

    client_id = environ.get('GOOGLE_CLIENT_ID', '').strip()
    client_secret = environ.get('GOOGLE_CLIENT_SECRET', '').strip()
    refresh_token = environ.get('GOOGLE_OAUTH_REFRESH_TOKEN', '').strip()
    if not (client_id and client_secret and refresh_token):
        return None

    payload = urlencode({
        'client_id': client_id,
        'client_secret': client_secret,
        'refresh_token': refresh_token,
        'grant_type': 'refresh_token',
    }).encode('utf-8')
    req = Request(
        'https://oauth2.googleapis.com/token',
        data=payload,
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
        method='POST',
    )
    try:
        with urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            return str(data.get('access_token') or '').strip() or None
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning('Env Google OAuth token refresh failed (%s).', type(exc).__name__)
        return None


def _is_env_fallback_owner(user) -> bool:
    """Allow legacy server-wide env connector fallbacks ONLY for the app owner/admin.

    Prevents any other registered KEFAI user from accidentally reading or seeing
    the owner's server-level Gmail/Calendar env credentials.
    """
    if user is None:
        return True
    if not getattr(user, 'is_authenticated', False):
        return False
    if getattr(user, 'is_superuser', False) or getattr(user, 'is_staff', False):
        return True
    email = str(getattr(user, 'email', '') or '').strip().lower()
    username = str(getattr(user, 'username', '') or '').strip().lower()
    owner_refs = {
        environ.get('KEFAI_ACTION_USER', '').strip().lower(),
        environ.get('GMAIL_IMAP_USER', '').strip().lower(),
        'makowbrao@gmail.com',
        'tomasriveroscc@gmail.com',
    }
    owner_refs.discard('')
    return bool((email and email in owner_refs) or (username and username in owner_refs))


def _resolve_google_context(user=None, account_id: str | None = None) -> tuple[str | None, ConnectedAccount | None, str]:
    """Return `(access_token, connected_account_or_none, calendar_id)` for `user`."""
    account = _pick_account(user, 'google', account_id=account_id)
    if account is not None:
        token = _refresh_google_token_for_account(account)
        cal_id = str((account.config_json or {}).get('calendar_id') or 'primary')
        return token, account, cal_id
    if not _is_env_fallback_owner(user):
        return None, None, 'primary'
    env_token = _resolve_env_google_access_token()
    return env_token, None, environ.get('GOOGLE_CALENDAR_ID', 'primary').strip() or 'primary'


# ---------------------------------------------------------------------------
# Multi-user IMAP / SMTP Email Self-Service Connection
# ---------------------------------------------------------------------------


def _verify_imap_login(host: str, port: int, email_addr: str, password: str) -> str | None:
    """Return None on successful IMAP SSL login, or a clear Spanish error string."""
    conn = None
    try:
        conn = imaplib.IMAP4_SSL(host, port=port, timeout=HTTP_TIMEOUT_SECONDS)
        conn.login(email_addr, password)
        conn.select('INBOX', readonly=True)
        return None
    except imaplib.IMAP4.error as exc:
        msg = str(exc).lower()
        if 'gmail' in host.lower() or 'application-specific' in msg or 'invalid credentials' in msg:
            return (
                'Acceso rechazado por el servidor de correo. Para Gmail/iCloud/Yahoo debes usar una '
                'Contraseña de Aplicación (16 caracteres), no tu contraseña normal.'
            )
        return 'Credenciales IMAP rechazadas. Revisa tu correo y contraseña de aplicación.'
    except Exception as exc:  # noqa: BLE001
        logger.warning('IMAP connection test failed (%s).', type(exc).__name__)
        return f'No se pudo conectar al servidor IMAP {host}:{port} ({type(exc).__name__}).'
    finally:
        if conn is not None:
            try:
                conn.logout()
            except Exception:  # noqa: BLE001
                pass


def connect_imap_email_account(
    user,
    *,
    email_address: str,
    password: str,
    preset: str = 'gmail',
    imap_host: str = '',
    imap_port: int = 993,
    smtp_host: str = '',
    smtp_port: int = 587,
    display_name: str = '',
    verify: bool = True,
) -> tuple[ConnectedAccount | None, str | None]:
    """Validate, verify IMAP connectivity, encrypt, and store a user's email account."""
    addr = (email_address or '').strip().lower()
    raw_pwd = (password or '').strip()
    if not EMAIL_RE.match(addr):
        return None, 'Ingresa un correo electrónico válido.'
    if len(raw_pwd) < 4:
        return None, 'Ingresa la contraseña de aplicación de tu correo.'

    preset_key = preset if preset in EMAIL_PROVIDER_PRESETS else 'custom'
    preset_cfg = EMAIL_PROVIDER_PRESETS[preset_key]

    resolved_imap_host = (imap_host or preset_cfg['imap_host'] or '').strip()
    resolved_smtp_host = (smtp_host or preset_cfg['smtp_host'] or '').strip()
    try:
        resolved_imap_port = int(imap_port or preset_cfg['imap_port'] or 993)
        resolved_smtp_port = int(smtp_port or preset_cfg['smtp_port'] or 587)
    except (TypeError, ValueError):
        return None, 'Los puertos IMAP/SMTP deben ser números válidos.'

    if not resolved_imap_host or not resolved_smtp_host:
        return None, 'Indica el servidor IMAP y SMTP (o selecciona un proveedor como Gmail, Outlook o iCloud).'

    # Gmail app passwords are often pasted with spaces ("abcd efgh ijkl mnop")
    normalized_pwd = raw_pwd.replace(' ', '') if preset_key == 'gmail' else raw_pwd

    if verify:
        err = _verify_imap_login(resolved_imap_host, resolved_imap_port, addr, normalized_pwd)
        if err:
            return None, err

    encrypted = crypto.encrypt_credentials({'password': normalized_pwd})
    account, _ = ConnectedAccount.objects.update_or_create(
        user=user,
        provider='imap_email',
        account_email=addr,
        defaults={
            'display_name': (display_name or addr)[:160],
            'scopes': ['imap.read', 'smtp.send'],
            'credentials_encrypted': encrypted,
            'config_json': {
                'preset': preset_key,
                'imap_host': resolved_imap_host,
                'imap_port': resolved_imap_port,
                'smtp_host': resolved_smtp_host,
                'smtp_port': resolved_smtp_port,
                'mailbox': 'INBOX',
            },
            'is_active': True,
            'last_sync_at': timezone.now(),
            'last_error': '',
        },
    )
    return account, None


def test_connected_account(account: ConnectedAccount) -> dict[str, Any]:
    """Run a live health check on a single ConnectedAccount and persist status."""
    if account.provider == 'imap_email':
        cfg = account.config_json or {}
        creds = crypto.decrypt_credentials(account.credentials_encrypted)
        err = _verify_imap_login(
            cfg.get('imap_host', 'imap.gmail.com'),
            int(cfg.get('imap_port', 993)),
            account.account_email,
            str(creds.get('password') or ''),
        )
        if err:
            account.last_error = err[:300]
            account.save(update_fields=['last_error', 'updated_at'])
            return {'ok': False, 'error': err, 'account': serialize_connected_account(account)}
        account.last_sync_at = timezone.now()
        account.last_error = ''
        account.save(update_fields=['last_sync_at', 'last_error', 'updated_at'])
        return {'ok': True, 'message': f'Conexión IMAP verificada para {account.account_email}.', 'account': serialize_connected_account(account)}

    # Google OAuth check
    token = _refresh_google_token_for_account(account)
    if not token:
        return {'ok': False, 'error': 'No se pudo obtener un token activo de Google. Reconecta tu cuenta.', 'account': serialize_connected_account(account)}
    req = Request(
        'https://www.googleapis.com/oauth2/v2/userinfo',
        headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'},
    )
    try:
        with urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            resp.read()
        account.last_sync_at = timezone.now()
        account.last_error = ''
        account.save(update_fields=['last_sync_at', 'last_error', 'updated_at'])
        return {'ok': True, 'message': f'Cuenta Google {account.account_email} conectada y operativa.', 'account': serialize_connected_account(account)}
    except (HTTPError, URLError, TimeoutError) as exc:
        err = f'Google rechazó la verificación ({type(exc).__name__}). Vuelve a conectar.'
        account.last_error = err
        account.save(update_fields=['last_error', 'updated_at'])
        return {'ok': False, 'error': err, 'account': serialize_connected_account(account)}


def disconnect_account(account: ConnectedAccount) -> dict[str, Any]:
    """Best-effort revoke Google token and permanently remove the ConnectedAccount."""
    summary = {'id': str(account.id), 'provider': account.provider, 'account_email': account.account_email}
    if account.provider == 'google':
        creds = crypto.decrypt_credentials(account.credentials_encrypted)
        token_to_revoke = creds.get('refresh_token') or creds.get('access_token')
        if token_to_revoke:
            try:
                req = Request(
                    'https://oauth2.googleapis.com/revoke',
                    data=urlencode({'token': token_to_revoke}).encode('utf-8'),
                    headers={'Content-Type': 'application/x-www-form-urlencoded'},
                    method='POST',
                )
                urlopen(req, timeout=5).read()
            except Exception:  # noqa: BLE001
                pass
    account.delete()
    return summary


# ---------------------------------------------------------------------------
# Status & Discovery
# ---------------------------------------------------------------------------


def get_connectors_status(user=None, request=None) -> dict[str, Any]:
    """Return non-sensitive per-user readiness info + connected accounts list."""
    user_accounts = list_user_accounts(user)
    google_accounts = [a for a in user_accounts if a.provider == 'google']
    imap_accounts = [a for a in user_accounts if a.provider == 'imap_email']

    allow_env_fallback = _is_env_fallback_owner(user)
    has_env_google = allow_env_fallback and bool(
        environ.get('GOOGLE_OAUTH_ACCESS_TOKEN', '').strip()
        or (
            environ.get('GOOGLE_CLIENT_ID', '').strip()
            and environ.get('GOOGLE_CLIENT_SECRET', '').strip()
            and environ.get('GOOGLE_OAUTH_REFRESH_TOKEN', '').strip()
        )
    )
    has_env_imap = allow_env_fallback and bool(
        environ.get('GMAIL_IMAP_USER', '').strip() and environ.get('GMAIL_APP_PASSWORD', '').strip()
    )
    has_gemini = bool(environ.get('GEMINI_API_KEY', '').strip())

    calendar_configured = bool(google_accounts) or has_env_google
    mail_configured = bool(imap_accounts) or bool(google_accounts) or has_env_imap or has_env_google

    mail_mode = (
        'user_google_oauth'
        if google_accounts and not imap_accounts
        else (
            'user_imap_smtp'
            if imap_accounts
            else ('imap_app_password' if has_env_imap else ('oauth2_rest' if has_env_google else 'unconfigured'))
        )
    )

    return {
        'google_oauth_app_configured': is_google_oauth_app_configured(),
        'google_redirect_uri': get_google_redirect_uri(request),
        'email_presets': EMAIL_PROVIDER_PRESETS,
        'accounts': [serialize_connected_account(a) for a in user_accounts],
        'google_calendar': {
            'configured': calendar_configured,
            'mode': 'user_google_oauth' if google_accounts else ('oauth2_rest' if has_env_google else 'unconfigured'),
            'account_email': google_accounts[0].account_email if google_accounts else '',
            'calendar_id': (google_accounts[0].config_json or {}).get('calendar_id', 'primary') if google_accounts else (environ.get('GOOGLE_CALENDAR_ID', 'primary') or 'primary'),
        },
        'gmail': {
            'configured': mail_configured,
            'mode': mail_mode,
            'account_email': (imap_accounts[0].account_email if imap_accounts else (google_accounts[0].account_email if google_accounts else '')),
        },
        'gemini_live_voice': {
            'configured': has_gemini,
            'model': environ.get('GEMINI_LIVE_MODEL', 'gemini-4-live'),
            'fallback': 'web_speech_duplex',
        },
    }


# ---------------------------------------------------------------------------
# Google Calendar: Read & Create Events (Per-User)
# ---------------------------------------------------------------------------


def read_calendar_today(
    user=None,
    *,
    days_ahead: int = 1,
    tz_name: str = 'America/Santiago',
    account_id: str | None = None,
) -> dict[str, Any]:
    """Read upcoming events from the user's connected Google Calendar."""
    days = max(1, min(int(days_ahead or 1), 14))
    try:
        tz = ZoneInfo(tz_name) if tz_name else dt_timezone.utc
    except (ZoneInfoNotFoundError, ValueError):
        tz = dt_timezone.utc

    now_local = datetime.now(tz)
    start_of_day = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    end_window = start_of_day + timedelta(days=days)

    token, account, raw_cal_id = _resolve_google_context(user, account_id=account_id)
    if not token:
        return {
            'ok': True,
            'configured': False,
            'connected': False,
            'date': start_of_day.date().isoformat(),
            'days': days,
            'events': [],
            'summary': (
                'Tu cuenta de Google Calendar aún no está conectada. '
                'Abre la pestaña «Conectores» en KEISON y pulsa «Conectar con Google» para vincular tu agenda.'
            ),
        }

    calendar_id = quote(raw_cal_id or 'primary', safe='')
    query = urlencode({
        'timeMin': start_of_day.isoformat(),
        'timeMax': end_window.isoformat(),
        'singleEvents': 'true',
        'orderBy': 'startTime',
        'maxResults': 25,
    })
    url = f'https://www.googleapis.com/calendar/v3/calendars/{calendar_id}/events?{query}'
    req = Request(url, headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'})

    try:
        with urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            payload = json.loads(resp.read().decode('utf-8'))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning('Google Calendar read failed (%s).', type(exc).__name__)
        return {
            'ok': False,
            'configured': True,
            'connected': False,
            'date': start_of_day.date().isoformat(),
            'events': [],
            'error': f'No se pudo consultar Google Calendar ({type(exc).__name__}).',
        }

    if account is not None:
        account.last_sync_at = timezone.now()
        account.last_error = ''
        account.save(update_fields=['last_sync_at', 'last_error', 'updated_at'])

    events = []
    for item in payload.get('items', []):
        if not isinstance(item, dict):
            continue
        start_obj = item.get('start') or {}
        end_obj = item.get('end') or {}
        events.append({
            'id': item.get('id', ''),
            'summary': item.get('summary') or '(Sin título)',
            'start': start_obj.get('dateTime') or start_obj.get('date') or '',
            'end': end_obj.get('dateTime') or end_obj.get('date') or '',
            'location': item.get('location') or '',
            'html_link': item.get('htmlLink') or '',
        })

    summary = (
        f'Tienes {len(events)} evento(s) en los próximos {days} día(s): '
        + '; '.join(e['summary'] for e in events[:5])
        if events
        else f'Agenda libre: no hay eventos registrados para los próximos {days} día(s).'
    )
    return {
        'ok': True,
        'configured': True,
        'connected': True,
        'account_email': account.account_email if account else '',
        'date': start_of_day.date().isoformat(),
        'days': days,
        'events': events,
        'summary': summary,
    }


def create_calendar_event(
    user,
    *,
    summary: str,
    start_iso: str,
    duration_minutes: int = 60,
    description: str = '',
    location: str = '',
    tz_name: str = 'America/Santiago',
    account_id: str | None = None,
) -> dict[str, Any]:
    """Create a real event in the user's connected Google Calendar."""
    title = (summary or '').strip()[:200]
    if not title:
        return {'ok': False, 'error': 'Indica el título del evento.'}

    token, account, raw_cal_id = _resolve_google_context(user, account_id=account_id)
    if not token:
        return {
            'ok': False,
            'configured': False,
            'error': 'Conecta tu cuenta de Google en la pestaña «Conectores» para crear eventos en tu calendario.',
        }

    try:
        tz = ZoneInfo(tz_name) if tz_name else dt_timezone.utc
    except (ZoneInfoNotFoundError, ValueError):
        tz = dt_timezone.utc

    try:
        cleaned_iso = start_iso.strip().replace('Z', '+00:00')
        start_dt = datetime.fromisoformat(cleaned_iso)
        if start_dt.tzinfo is None:
            start_dt = start_dt.replace(tzinfo=tz)
    except ValueError:
        return {'ok': False, 'error': 'Fecha/hora inválida. Usa formato ISO (ej. 2026-12-25T10:00).'}

    mins = max(15, min(int(duration_minutes or 60), 720))
    end_dt = start_dt + timedelta(minutes=mins)

    event_body = {
        'summary': title,
        'description': (description or '').strip()[:1500],
        'location': (location or '').strip()[:250],
        'start': {'dateTime': start_dt.isoformat(), 'timeZone': tz_name or 'UTC'},
        'end': {'dateTime': end_dt.isoformat(), 'timeZone': tz_name or 'UTC'},
    }
    calendar_id = quote(raw_cal_id or 'primary', safe='')
    url = f'https://www.googleapis.com/calendar/v3/calendars/{calendar_id}/events'
    req = Request(
        url,
        data=json.dumps(event_body).encode('utf-8'),
        headers={
            'Authorization': f'Bearer {token}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        },
        method='POST',
    )
    try:
        with urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            created = json.loads(resp.read().decode('utf-8'))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning('Google Calendar create failed (%s).', type(exc).__name__)
        return {'ok': False, 'error': f'No se pudo crear el evento en Google Calendar ({type(exc).__name__}).'}

    return {
        'ok': True,
        'account_email': account.account_email if account else '',
        'event': {
            'id': created.get('id', ''),
            'summary': created.get('summary', title),
            'start': (created.get('start') or {}).get('dateTime', start_dt.isoformat()),
            'end': (created.get('end') or {}).get('dateTime', end_dt.isoformat()),
            'html_link': created.get('htmlLink', ''),
        },
        'summary': f'Evento «{title}» agendado en Google Calendar para {start_dt.strftime("%d/%m %H:%M")}.',
    }


# ---------------------------------------------------------------------------
# Email / Gmail: Read Inbox & Send Email (Per-User IMAP/SMTP or Google OAuth)
# ---------------------------------------------------------------------------


def _summarize_imap_credentials(
    *,
    email_user: str,
    password: str,
    host: str,
    port: int,
    mailbox: str,
    limit: int,
    unread_only: bool,
    mode: str,
) -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    conn = None
    try:
        conn = imaplib.IMAP4_SSL(host, port=port, timeout=HTTP_TIMEOUT_SECONDS)
        conn.login(email_user, password)
        conn.select(mailbox, readonly=True)
        criteria = 'UNSEEN' if unread_only else 'ALL'
        status, data = conn.search(None, criteria)
        if status != 'OK' or not data or not data[0]:
            return {
                'ok': True,
                'configured': True,
                'connected': True,
                'mode': mode,
                'account_email': email_user,
                'count': 0,
                'urgent_count': 0,
                'items': [],
                'summary': f'Bandeja limpia ({email_user}): no hay correos pendientes con ese criterio.',
            }
        msg_ids = data[0].split()[-limit:]
        for msg_id in reversed(msg_ids):
            f_status, f_data = conn.fetch(msg_id, '(BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])')
            if f_status != 'OK' or not f_data or not isinstance(f_data[0], tuple):
                continue
            msg = email.message_from_bytes(f_data[0][1])
            subject = _decode_mime_header(msg.get('Subject')) or '(Sin asunto)'
            sender = _decode_mime_header(msg.get('From'))
            date_str = _decode_mime_header(msg.get('Date'))
            is_urgent = any(kw in subject.lower() for kw in URGENT_KEYWORDS)
            items.append({
                'id': msg_id.decode('ascii', errors='ignore'),
                'subject': subject[:180],
                'from': sender[:140],
                'date': date_str[:64],
                'priority': 'high' if is_urgent else 'normal',
                'account_email': email_user,
            })
    except Exception as exc:  # noqa: BLE001
        logger.warning('IMAP inbox read failed (%s).', type(exc).__name__)
        return {
            'ok': False,
            'configured': True,
            'connected': False,
            'mode': mode,
            'account_email': email_user,
            'items': [],
            'error': f'No se pudo leer {email_user} vía IMAP ({type(exc).__name__}).',
        }
    finally:
        if conn is not None:
            try:
                conn.logout()
            except Exception:  # noqa: BLE001
                pass

    urgent_count = sum(1 for i in items if i['priority'] == 'high')
    summary = (
        f'Se encontraron {len(items)} correo(s) en {email_user} ({urgent_count} prioritario/s): '
        + '; '.join(i['subject'] for i in items[:4])
        if items
        else f'Bandeja limpia ({email_user}): sin correos pendientes.'
    )
    return {
        'ok': True,
        'configured': True,
        'connected': True,
        'mode': mode,
        'account_email': email_user,
        'count': len(items),
        'urgent_count': urgent_count,
        'items': items,
        'summary': summary,
    }


def _summarize_gmail_oauth_token(token: str, account_email: str, limit: int, unread_only: bool) -> dict[str, Any]:
    q = 'is:unread' if unread_only else 'in:inbox'
    list_url = f'https://gmail.googleapis.com/gmail/v1/users/me/messages?{urlencode({"q": q, "maxResults": limit})}'
    req = Request(list_url, headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'})
    try:
        with urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            listing = json.loads(resp.read().decode('utf-8'))
        items = []
        for entry in (listing.get('messages') or [])[:limit]:
            mid = entry.get('id')
            if not mid:
                continue
            detail_url = (
                f'https://gmail.googleapis.com/gmail/v1/users/me/messages/{mid}'
                '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date'
            )
            d_req = Request(detail_url, headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'})
            with urlopen(d_req, timeout=HTTP_TIMEOUT_SECONDS) as d_resp:
                detail = json.loads(d_resp.read().decode('utf-8'))
            headers = {
                h['name'].lower(): h['value']
                for h in detail.get('payload', {}).get('headers', [])
                if isinstance(h, dict) and 'name' in h and 'value' in h
            }
            subject = headers.get('subject', '(Sin asunto)')[:180]
            is_urgent = any(kw in subject.lower() for kw in URGENT_KEYWORDS)
            items.append({
                'id': mid,
                'subject': subject,
                'from': headers.get('from', '')[:140],
                'date': headers.get('date', '')[:64],
                'priority': 'high' if is_urgent else 'normal',
                'account_email': account_email,
            })
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning('Gmail REST read failed (%s).', type(exc).__name__)
        return {
            'ok': False,
            'configured': True,
            'connected': False,
            'mode': 'user_google_oauth',
            'account_email': account_email,
            'items': [],
            'error': f'No se pudo leer Gmail ({type(exc).__name__}).',
        }

    urgent_count = sum(1 for i in items if i['priority'] == 'high')
    label = f' en {account_email}' if account_email else ''
    summary = (
        f'Se encontraron {len(items)} correo(s){label} ({urgent_count} prioritario/s): '
        + '; '.join(i['subject'] for i in items[:4])
        if items
        else f'Bandeja limpia{label}: sin correos pendientes.'
    )
    return {
        'ok': True,
        'configured': True,
        'connected': True,
        'mode': 'user_google_oauth',
        'account_email': account_email,
        'count': len(items),
        'urgent_count': urgent_count,
        'items': items,
        'summary': summary,
    }


def summarize_inbox(
    user=None,
    *,
    limit: int = 8,
    unread_only: bool = True,
    account_id: str | None = None,
) -> dict[str, Any]:
    """Summarize recent/unread emails for `user` via their connected Google or IMAP account."""
    bounded_limit = max(1, min(int(limit or 8), 20))

    # 1. Explicit account_id or user's personal connected accounts first
    if user is not None and getattr(user, 'is_authenticated', False):
        target_account = None
        if account_id:
            try:
                target_account = ConnectedAccount.objects.filter(
                    user=user, id=uuid.UUID(str(account_id)), is_active=True
                ).first()
            except ValueError:
                target_account = None
        if target_account is None:
            target_account = (
                _pick_account(user, 'google')
                or _pick_account(user, 'imap_email')
            )

        if target_account is not None:
            if target_account.provider == 'google':
                token = _refresh_google_token_for_account(target_account)
                if token:
                    res = _summarize_gmail_oauth_token(token, target_account.account_email, bounded_limit, unread_only)
                    if res.get('ok'):
                        target_account.last_sync_at = timezone.now()
                        target_account.last_error = ''
                        target_account.save(update_fields=['last_sync_at', 'last_error', 'updated_at'])
                    return res
            else:
                cfg = target_account.config_json or {}
                creds = crypto.decrypt_credentials(target_account.credentials_encrypted)
                res = _summarize_imap_credentials(
                    email_user=target_account.account_email,
                    password=str(creds.get('password') or ''),
                    host=cfg.get('imap_host', 'imap.gmail.com'),
                    port=int(cfg.get('imap_port', 993)),
                    mailbox=cfg.get('mailbox', 'INBOX'),
                    limit=bounded_limit,
                    unread_only=unread_only,
                    mode='user_imap_smtp',
                )
                if res.get('ok'):
                    target_account.last_sync_at = timezone.now()
                    target_account.last_error = ''
                    target_account.save(update_fields=['last_sync_at', 'last_error', 'updated_at'])
                return res

    # 2. Legacy global server env fallback (owner/admin only — never leaked to other users)
    if _is_env_fallback_owner(user):
        if environ.get('GMAIL_IMAP_USER', '').strip() and environ.get('GMAIL_APP_PASSWORD', '').strip():
            return _summarize_imap_credentials(
                email_user=environ.get('GMAIL_IMAP_USER', '').strip(),
                password=environ.get('GMAIL_APP_PASSWORD', '').strip(),
                host=environ.get('GMAIL_IMAP_HOST', 'imap.gmail.com').strip() or 'imap.gmail.com',
                port=993,
                mailbox=environ.get('GMAIL_IMAP_MAILBOX', 'INBOX').strip() or 'INBOX',
                limit=bounded_limit,
                unread_only=unread_only,
                mode='imap_app_password',
            )

        env_token = _resolve_env_google_access_token()
        if env_token:
            return _summarize_gmail_oauth_token(env_token, '', bounded_limit, unread_only)

    return {
        'ok': True,
        'configured': False,
        'connected': False,
        'count': 0,
        'items': [],
        'summary': (
            'Aún no has conectado tu correo en KEFAI. '
            'Abre la pestaña «Conectores» de KEISON para vincular tu Gmail, Outlook, iCloud o cuenta de Google.'
        ),
    }


def send_email(
    user,
    *,
    to: str,
    subject: str,
    body: str,
    account_id: str | None = None,
) -> dict[str, Any]:
    """Send an email from the user's connected Google OAuth or IMAP/SMTP account."""
    recipient = (to or '').strip()
    subj = (subject or '').strip()[:200]
    text_body = (body or '').strip()[:8000]
    if not EMAIL_RE.match(recipient):
        return {'ok': False, 'error': 'Indica un correo de destinatario válido.'}
    if not subj or not text_body:
        return {'ok': False, 'error': 'Completa el asunto y el mensaje antes de enviar.'}

    target_account = None
    if account_id:
        try:
            target_account = ConnectedAccount.objects.filter(
                user=user, id=uuid.UUID(str(account_id)), is_active=True
            ).first()
        except ValueError:
            target_account = None
    if target_account is None:
        target_account = _pick_account(user, 'google') or _pick_account(user, 'imap_email')

    if target_account is None:
        return {
            'ok': False,
            'configured': False,
            'error': 'Conecta primero tu correo o cuenta Google en la pestaña «Conectores» para enviar correos.',
        }

    msg = EmailMessage()
    msg['From'] = target_account.account_email
    msg['To'] = recipient
    msg['Subject'] = subj
    msg.set_content(text_body)

    if target_account.provider == 'google':
        token = _refresh_google_token_for_account(target_account)
        if not token:
            return {'ok': False, 'error': 'Sesión de Google vencida. Reconecta tu cuenta en Conectores.'}
        raw_b64 = base64.urlsafe_b64encode(msg.as_bytes()).decode('ascii')
        req = Request(
            'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
            data=json.dumps({'raw': raw_b64}).encode('utf-8'),
            headers={
                'Authorization': f'Bearer {token}',
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            method='POST',
        )
        try:
            with urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
                sent = json.loads(resp.read().decode('utf-8'))
            return {
                'ok': True,
                'mode': 'user_google_oauth',
                'from': target_account.account_email,
                'to': recipient,
                'message_id': sent.get('id', ''),
                'summary': f'Correo enviado desde {target_account.account_email} hacia {recipient}.',
            }
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
            logger.warning('Gmail API send failed (%s).', type(exc).__name__)
            return {'ok': False, 'error': f'No se pudo enviar el correo vía Gmail ({type(exc).__name__}).'}

    # SMTP STARTTLS / SSL send for user's connected IMAP/SMTP account
    cfg = target_account.config_json or {}
    creds = crypto.decrypt_credentials(target_account.credentials_encrypted)
    smtp_host = cfg.get('smtp_host', 'smtp.gmail.com')
    smtp_port = int(cfg.get('smtp_port', 587))
    pwd = str(creds.get('password') or '')

    try:
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=HTTP_TIMEOUT_SECONDS) as server:
                server.login(target_account.account_email, pwd)
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=HTTP_TIMEOUT_SECONDS) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(target_account.account_email, pwd)
                server.send_message(msg)
        return {
            'ok': True,
            'mode': 'user_imap_smtp',
            'from': target_account.account_email,
            'to': recipient,
            'summary': f'Correo enviado desde {target_account.account_email} hacia {recipient}.',
        }
    except Exception as exc:  # noqa: BLE001
        logger.warning('SMTP user send failed (%s).', type(exc).__name__)
        return {'ok': False, 'error': f'No se pudo enviar el correo por SMTP ({type(exc).__name__}).'}


# ---------------------------------------------------------------------------
# Gemini 4 Live Voice Session Descriptor
# ---------------------------------------------------------------------------


def create_live_voice_session_descriptor() -> dict[str, Any]:
    """Mint a short-lived Gemini 4 Live ephemeral token if GEMINI_API_KEY is active."""
    api_key = environ.get('GEMINI_API_KEY', '').strip()
    live_model = environ.get('GEMINI_LIVE_MODEL', 'gemini-4-live').strip() or 'gemini-4-live'
    voice_name = environ.get('GEMINI_LIVE_VOICE', 'Aoede').strip() or 'Aoede'

    if not api_key:
        return {
            'ok': True,
            'mode': 'browser_duplex',
            'model': 'web-speech-duplex',
            'voice': 'es-CL',
            'geminiLiveConfigured': False,
            'message': 'Modo voz bidireccional del navegador activo (agrega GEMINI_API_KEY en Railway para Gemini 4 Live).',
        }

    try:
        from google import genai

        client = genai.Client(api_key=api_key, http_options={'api_version': 'v1beta'})
        expires_at = (datetime.now(dt_timezone.utc) + timedelta(minutes=15)).isoformat().replace('+00:00', 'Z')
        token_obj = client.auth_tokens.create(
            config={
                'uses': 1,
                'expire_time': expires_at,
                'live_connect_constraints': {
                    'model': live_model,
                    'config': {
                        'response_modalities': ['AUDIO'],
                        'speech_config': {'voice_config': {'prebuilt_voice_config': {'voice_name': voice_name}}},
                    },
                },
            }
        )
        token_name = getattr(token_obj, 'name', None)
        if token_name:
            return {
                'ok': True,
                'mode': 'gemini_live_ephemeral',
                'model': live_model,
                'voice': voice_name,
                'ephemeralToken': token_name,
                'expiresAt': expires_at,
                'geminiLiveConfigured': True,
                'message': f'Sesión efímera de {live_model} lista.',
            }
    except Exception as exc:  # noqa: BLE001
        logger.info('Gemini Live ephemeral token unavailable (%s); using browser duplex voice.', type(exc).__name__)

    return {
        'ok': True,
        'mode': 'browser_duplex',
        'model': live_model,
        'voice': voice_name,
        'geminiLiveConfigured': True,
        'message': 'Modo voz bidireccional activo con motor Jarvis + síntesis de voz.',
    }
