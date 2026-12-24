"""External Connectors for KEFAI Jarvis (Google Calendar & Gmail).

All connectors are read-only by default, timeout-bounded, and never expose
secrets or credentials in responses or logs.
"""

from __future__ import annotations

import email
import imaplib
import json
import logging
from datetime import datetime, timedelta, timezone as dt_timezone
from email.header import decode_header
from os import environ
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

logger = logging.getLogger('kefai.connectors')

HTTP_TIMEOUT_SECONDS = 8
URGENT_KEYWORDS = ('urgente', 'vencimiento', 'factura', 'boleta', 'pago', 'reunión', 'meeting', 'invoice', 'alert')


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


def _resolve_google_access_token() -> str | None:
    """Resolve a Google OAuth2 access token from env or refresh token."""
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
        logger.warning('Google OAuth token refresh failed (%s).', type(exc).__name__)
        return None


def get_connectors_status() -> dict[str, Any]:
    """Return non-sensitive readiness info for external KEFAI connectors."""
    has_google_oauth = bool(
        environ.get('GOOGLE_OAUTH_ACCESS_TOKEN', '').strip()
        or (
            environ.get('GOOGLE_CLIENT_ID', '').strip()
            and environ.get('GOOGLE_CLIENT_SECRET', '').strip()
            and environ.get('GOOGLE_OAUTH_REFRESH_TOKEN', '').strip()
        )
    )
    has_gmail_imap = bool(
        environ.get('GMAIL_IMAP_USER', '').strip() and environ.get('GMAIL_APP_PASSWORD', '').strip()
    )
    has_gemini = bool(environ.get('GEMINI_API_KEY', '').strip())

    return {
        'google_calendar': {
            'configured': has_google_oauth,
            'mode': 'oauth2_rest' if has_google_oauth else 'unconfigured',
            'calendar_id': environ.get('GOOGLE_CALENDAR_ID', 'primary') or 'primary',
            'required_env': ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_OAUTH_REFRESH_TOKEN'],
        },
        'gmail': {
            'configured': has_gmail_imap or has_google_oauth,
            'mode': 'imap_app_password' if has_gmail_imap else ('oauth2_rest' if has_google_oauth else 'unconfigured'),
            'required_env': ['GMAIL_IMAP_USER', 'GMAIL_APP_PASSWORD'],
        },
        'gemini_live_voice': {
            'configured': has_gemini,
            'model': environ.get('GEMINI_LIVE_MODEL', 'gemini-4-live'),
            'fallback': 'web_speech_duplex',
            'required_env': ['GEMINI_API_KEY'],
        },
    }


def read_calendar_today(*, days_ahead: int = 1, tz_name: str = 'America/Santiago') -> dict[str, Any]:
    """Read upcoming events from Google Calendar via OAuth2 REST API."""
    days = max(1, min(int(days_ahead or 1), 14))
    try:
        tz = ZoneInfo(tz_name) if tz_name else dt_timezone.utc
    except (ZoneInfoNotFoundError, ValueError):
        tz = dt_timezone.utc

    now_local = datetime.now(tz)
    start_of_day = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    end_window = start_of_day + timedelta(days=days)

    token = _resolve_google_access_token()
    if not token:
        return {
            'ok': True,
            'configured': False,
            'connected': False,
            'date': start_of_day.date().isoformat(),
            'days': days,
            'events': [],
            'summary': (
                'Google Calendar aún no tiene credenciales OAuth2 en Railway. '
                'Configura GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y GOOGLE_OAUTH_REFRESH_TOKEN para leer tu agenda real.'
            ),
        }

    calendar_id = quote(environ.get('GOOGLE_CALENDAR_ID', 'primary').strip() or 'primary', safe='')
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
        'date': start_of_day.date().isoformat(),
        'days': days,
        'events': events,
        'summary': summary,
    }


def _summarize_gmail_imap(limit: int, unread_only: bool) -> dict[str, Any]:
    user = environ.get('GMAIL_IMAP_USER', '').strip()
    password = environ.get('GMAIL_APP_PASSWORD', '').strip()
    host = environ.get('GMAIL_IMAP_HOST', 'imap.gmail.com').strip() or 'imap.gmail.com'
    mailbox = environ.get('GMAIL_IMAP_MAILBOX', 'INBOX').strip() or 'INBOX'

    items: list[dict[str, Any]] = []
    conn = None
    try:
        conn = imaplib.IMAP4_SSL(host, timeout=HTTP_TIMEOUT_SECONDS)
        conn.login(user, password)
        conn.select(mailbox, readonly=True)
        criteria = 'UNSEEN' if unread_only else 'ALL'
        status, data = conn.search(None, criteria)
        if status != 'OK' or not data or not data[0]:
            return {
                'ok': True,
                'configured': True,
                'connected': True,
                'mode': 'imap_app_password',
                'count': 0,
                'items': [],
                'summary': 'Bandeja limpia: no hay correos pendientes con ese criterio.',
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
                'subject': subject[:180],
                'from': sender[:140],
                'date': date_str[:64],
                'priority': 'high' if is_urgent else 'normal',
            })
    except Exception as exc:  # noqa: BLE001
        logger.warning('Gmail IMAP read failed (%s).', type(exc).__name__)
        return {
            'ok': False,
            'configured': True,
            'connected': False,
            'mode': 'imap_app_password',
            'items': [],
            'error': f'No se pudo leer Gmail vía IMAP ({type(exc).__name__}).',
        }
    finally:
        if conn is not None:
            try:
                conn.logout()
            except Exception:  # noqa: BLE001
                pass

    urgent_count = sum(1 for i in items if i['priority'] == 'high')
    summary = (
        f'Se encontraron {len(items)} correo(s) ({urgent_count} prioritario/s): '
        + '; '.join(i['subject'] for i in items[:4])
        if items
        else 'Bandeja limpia: sin correos pendientes.'
    )
    return {
        'ok': True,
        'configured': True,
        'connected': True,
        'mode': 'imap_app_password',
        'count': len(items),
        'urgent_count': urgent_count,
        'items': items,
        'summary': summary,
    }


def summarize_inbox(*, limit: int = 8, unread_only: bool = True) -> dict[str, Any]:
    """Summarize recent/unread Gmail messages via IMAP App Password or OAuth2."""
    bounded_limit = max(1, min(int(limit or 8), 20))
    if environ.get('GMAIL_IMAP_USER', '').strip() and environ.get('GMAIL_APP_PASSWORD', '').strip():
        return _summarize_gmail_imap(bounded_limit, unread_only)

    token = _resolve_google_access_token()
    if not token:
        return {
            'ok': True,
            'configured': False,
            'connected': False,
            'count': 0,
            'items': [],
            'summary': (
                'Gmail aún no tiene credenciales configuradas en Railway. '
                'Añade GMAIL_IMAP_USER y GMAIL_APP_PASSWORD (o Google OAuth2) para resumir tu bandeja.'
            ),
        }

    q = 'is:unread' if unread_only else 'in:inbox'
    list_url = f'https://gmail.googleapis.com/gmail/v1/users/me/messages?{urlencode({"q": q, "maxResults": bounded_limit})}'
    req = Request(list_url, headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'})
    try:
        with urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            listing = json.loads(resp.read().decode('utf-8'))
        items = []
        for entry in (listing.get('messages') or [])[:bounded_limit]:
            mid = entry.get('id')
            if not mid:
                continue
            detail_url = f'https://gmail.googleapis.com/gmail/v1/users/me/messages/{mid}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date'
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
                'subject': subject,
                'from': headers.get('from', '')[:140],
                'date': headers.get('date', '')[:64],
                'priority': 'high' if is_urgent else 'normal',
            })
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning('Gmail REST read failed (%s).', type(exc).__name__)
        return {
            'ok': False,
            'configured': True,
            'connected': False,
            'mode': 'oauth2_rest',
            'items': [],
            'error': f'No se pudo leer Gmail ({type(exc).__name__}).',
        }

    urgent_count = sum(1 for i in items if i['priority'] == 'high')
    summary = (
        f'Se encontraron {len(items)} correo(s) ({urgent_count} prioritario/s): '
        + '; '.join(i['subject'] for i in items[:4])
        if items
        else 'Bandeja limpia: sin correos pendientes.'
    )
    return {
        'ok': True,
        'configured': True,
        'connected': True,
        'mode': 'oauth2_rest',
        'count': len(items),
        'urgent_count': urgent_count,
        'items': items,
        'summary': summary,
    }


def create_live_voice_session_descriptor() -> dict[str, Any]:
    """Mint a short-lived Gemini 4 Live ephemeral token if GEMINI_API_KEY is active.

    Always returns a safe descriptor without leaking GEMINI_API_KEY. When the key
    is absent or the tier doesn't support ephemeral tokens, returns a duplex
    browser-voice session descriptor so hands-free voice still works immediately.
    """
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
