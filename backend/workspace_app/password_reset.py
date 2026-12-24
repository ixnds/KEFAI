"""Branded KEFAI Password Reset system (one-time HMAC tokens + Gmail-grade HTML email).

Delivery priority:
1. Resend HTTPS API (`RESEND_API_KEY`) — ideal on cloud platforms over HTTPS 443.
2. Standard SMTP (`EMAIL_HOST_USER`/`EMAIL_HOST_PASSWORD` or `GMAIL_IMAP_USER`/`GMAIL_APP_PASSWORD`).
3. Django console backend in local development when no provider is configured.
"""

from __future__ import annotations

import html
import json
import logging
from os import environ
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core.cache import cache
from django.core.mail import EmailMultiAlternatives
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

logger = logging.getLogger('kefai.password_reset')
User = get_user_model()

RESET_RATE_LIMIT = 5
RESET_RATE_WINDOW = 15 * 60  # 15 minutes


def client_ip(request) -> str:
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', 'unknown')


def is_reset_rate_limited(request, email_address: str) -> bool:
    ip = client_ip(request)
    for key in (f'pwreset:ip:{ip}', f'pwreset:email:{email_address.lower()}'):
        if cache.add(key, 1, RESET_RATE_WINDOW):
            continue
        try:
            count = cache.incr(key)
        except ValueError:
            cache.set(key, 1, RESET_RATE_WINDOW)
            continue
        if count > RESET_RATE_LIMIT:
            return True
    return False


def build_reset_link(request, user) -> str:
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    base_url = environ.get('FRONTEND_BASE_URL', '').strip().rstrip('/')
    if not base_url:
        public_domain = environ.get('RAILWAY_PUBLIC_DOMAIN', '').strip()
        if public_domain:
            base_url = f'https://{public_domain}'
        else:
            scheme = 'https' if request.is_secure() else request.scheme
            base_url = f'{scheme}://{request.get_host()}'
    query = urlencode({'reset_uid': uid, 'reset_token': token})
    return f'{base_url}/?{query}'


def verify_reset_token(uidb64: str, token: str):
    """Return User if uid + token are valid and unexpired, else None."""
    if not uidb64 or not token:
        return None
    try:
        uid = force_str(urlsafe_base64_decode(uidb64))
        user = User.objects.filter(pk=uid, is_active=True).first()
    except (TypeError, ValueError, OverflowError):
        return None
    if user is None:
        return None
    if not default_token_generator.check_token(user, token):
        return None
    return user


def render_reset_email(user, reset_url: str, *, base_url: str) -> tuple[str, str, str]:
    """Return `(subject, plain_text, branded_html)` for Gmail, Apple Mail, and Outlook."""
    display_name = user.get_username()
    safe_name = html.escape(display_name)
    safe_url = html.escape(reset_url, quote=True)
    logo_url = html.escape(f'{base_url.rstrip("/")}/icon-192.png', quote=True)
    year = 2026

    subject = 'Restablece tu contraseña de KEFAI'

    plain_text = (
        f'Hola, {display_name}\n\n'
        'Recibimos una solicitud para restablecer la contraseña de tu cuenta en KEFAI.\n\n'
        'Abre este enlace seguro para crear una nueva contraseña (válido por 60 minutos y de un solo uso):\n'
        f'{reset_url}\n\n'
        'Si no solicitaste este cambio, puedes ignorar este mensaje: tu cuenta y tus datos siguen protegidos.\n\n'
        '— Equipo KEFAI · Tu espacio personal visual\n'
    )

    branded_html = f"""<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{subject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#fbf7f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;color:#1d2034;-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
      Usa este enlace seguro de un solo uso para crear una nueva contraseña en KEFAI (caduca en 60 minutos).
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#fbf7f4;padding:36px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border-radius:20px;border:1px solid #efe4dc;overflow:hidden;box-shadow:0 12px 32px rgba(76,58,140,0.08);">
            <!-- Brand Accent Bar -->
            <tr>
              <td style="height:5px;background:linear-gradient(90deg,#f5865f 0%,#d98a3d 55%,#2f8f8a 100%);font-size:0;line-height:0;">&nbsp;</td>
            </tr>
            <!-- Header -->
            <tr>
              <td style="padding:32px 36px 20px 36px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:12px;">
                      <img src="{logo_url}" alt="KEFAI" width="42" height="42" style="display:block;border-radius:11px;border:0;" />
                    </td>
                    <td style="vertical-align:middle;">
                      <div style="font-size:19px;font-weight:700;letter-spacing:-0.02em;color:#1d2034;line-height:1.1;">KEFAI</div>
                      <div style="font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#f5865f;margin-top:2px;">Seguridad de cuenta</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <!-- Body -->
            <tr>
              <td style="padding:8px 36px 28px 36px;">
                <h1 style="margin:0 0 12px 0;font-size:24px;font-weight:700;letter-spacing:-0.025em;line-height:1.25;color:#1d2034;">
                  Restablece tu contraseña
                </h1>
                <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#4a4d62;">
                  Hola <strong style="color:#1d2034;">{safe_name}</strong>, recibimos una solicitud para crear una nueva contraseña en tu espacio personal de <strong style="color:#1d2034;">KEFAI</strong>.
                </p>
                <p style="margin:0 0 26px 0;font-size:15px;line-height:1.6;color:#4a4d62;">
                  Haz clic en el siguiente botón para elegir una nueva contraseña de forma segura:
                </p>

                <!-- Primary CTA -->
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 26px 0;">
                  <tr>
                    <td align="center" bgcolor="#f5865f" style="border-radius:12px;background-color:#f5865f;">
                      <a href="{safe_url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px;letter-spacing:-0.01em;">
                        Crear nueva contraseña &rarr;
                      </a>
                    </td>
                  </tr>
                </table>

                <!-- Security Notice Box -->
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#fbf7f4;border:1px solid #f1e6dd;border-radius:14px;">
                  <tr>
                    <td style="padding:14px 18px;font-size:13px;line-height:1.55;color:#5a5552;">
                      <strong style="color:#1d2034;">Enlace de un solo uso:</strong> por tu seguridad, este acceso caduca automáticamente en <strong>60 minutos</strong> y se invalida apenas guardes tu nueva contraseña.
                    </td>
                  </tr>
                </table>

                <!-- Raw Link Fallback -->
                <p style="margin:22px 0 6px 0;font-size:12px;line-height:1.5;color:#7b7d8e;">
                  Si el botón no abre en tu correo, copia y pega este enlace en tu navegador:
                </p>
                <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#c85a32;">
                  <a href="{safe_url}" target="_blank" rel="noopener noreferrer" style="color:#c85a32;text-decoration:underline;">{safe_url}</a>
                </p>
              </td>
            </tr>
            <!-- Footer -->
            <tr>
              <td style="padding:20px 36px 26px 36px;border-top:1px solid #f3ece6;background-color:#fdfbfa;">
                <p style="margin:0 0 6px 0;font-size:12px;line-height:1.5;color:#7b7d8e;">
                  Si no solicitaste restablecer tu contraseña, puedes ignorar este correo con tranquilidad: tu contraseña actual no cambiará.
                </p>
                <p style="margin:0;font-size:11.5px;color:#9b9dad;">
                  &copy; {year} KEFAI &middot; Espacio de trabajo visual &amp; Jarvis Personal OS
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""

    return subject, plain_text, branded_html


def _send_via_resend(*, to_email: str, subject: str, text_body: str, html_body: str) -> bool:
    api_key = environ.get('RESEND_API_KEY', '').strip()
    if not api_key:
        return False
    from_addr = getattr(settings, 'DEFAULT_FROM_EMAIL', 'KEFAI <onboarding@resend.dev>')
    payload = json.dumps({
        'from': from_addr,
        'to': [to_email],
        'subject': subject,
        'html': html_body,
        'text': text_body,
    }).encode('utf-8')
    req = Request(
        'https://api.resend.com/emails',
        data=payload,
        headers={
            'Authorization': f'Bearer {api_key}',
            'Content-Type': 'application/json',
        },
        method='POST',
    )
    with urlopen(req, timeout=10) as resp:
        return 200 <= resp.status < 300


def send_password_reset_email(request, user) -> dict:
    """Build and send the branded KEFAI password reset email."""
    reset_url = build_reset_link(request, user)
    base_url = reset_url.split('/?', 1)[0]
    subject, plain_text, branded_html = render_reset_email(user, reset_url, base_url=base_url)

    # 1. Resend HTTPS API if configured
    if environ.get('RESEND_API_KEY', '').strip():
        try:
            _send_via_resend(
                to_email=user.email,
                subject=subject,
                text_body=plain_text,
                html_body=branded_html,
            )
            return {'delivered': True, 'transport': 'resend'}
        except (HTTPError, URLError, TimeoutError) as exc:
            logger.warning('Resend email delivery failed (%s); falling back to Django email backend.', type(exc).__name__)

    # 2. Django configured EmailBackend (SMTP or console/locmem in dev/tests)
    msg = EmailMultiAlternatives(
        subject=subject,
        body=plain_text,
        from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'KEFAI <no-reply@kefai.app>'),
        to=[user.email],
    )
    msg.attach_alternative(branded_html, 'text/html')
    msg.send(fail_silently=False)
    return {'delivered': True, 'transport': getattr(settings, 'EMAIL_BACKEND', 'smtp')}
