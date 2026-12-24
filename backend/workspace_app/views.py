import json

from django.contrib.auth import (
    authenticate,
    get_user_model,
    login,
    logout,
    password_validation,
    update_session_auth_hash,
)
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt, csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import password_reset, quick_add, throttle
from .history import (
    create_snapshot,
    maybe_snapshot_before_save,
    prune_snapshots,
    snapshot_payload,
    validate_document,
)
from .models import QuickAddToken, WorkspaceDocument, WorkspaceSnapshot


User = get_user_model()


def _body(request):
    try:
        value = json.loads(request.body or b'{}')
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return value if isinstance(value, dict) else None


def _user_payload(user):
    return {'id': user.pk, 'username': user.get_username(), 'email': user.email}


def _document_payload(record):
    if record is None:
        return {'document': None, 'revision': 0, 'updatedAt': None}
    return {
        'document': record.document,
        'revision': record.revision,
        'updatedAt': record.updated_at.isoformat(),
    }


class HealthView(View):
    def get(self, request):
        return JsonResponse({'status': 'ok'})


class CsrfView(View):
    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        return JsonResponse({'csrfToken': get_token(request)})


class AccountView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        if not request.user.is_authenticated:
            return Response({'user': None})
        return Response({'user': _user_payload(request.user)})


@method_decorator(csrf_protect, name='dispatch')
class RegisterView(View):
    def post(self, request):
        data = _body(request)
        if data is None:
            return JsonResponse({'error': 'El contenido debe ser JSON.'}, status=400)
        username = str(data.get('username', '')).strip()
        email = str(data.get('email', '')).strip().lower()
        password = data.get('password')
        if not username or not email or not isinstance(password, str):
            return JsonResponse({'error': 'Indica usuario, correo y contraseña.'}, status=400)
        if len(password) < 10:
            return JsonResponse({'error': 'La contraseña debe tener al menos 10 caracteres.'}, status=400)
        if User.objects.filter(username__iexact=username).exists():
            return JsonResponse({'error': 'Ese nombre de usuario ya está en uso.'}, status=400)
        if User.objects.filter(email__iexact=email).exists():
            return JsonResponse({'error': 'Ya existe una cuenta con ese correo.'}, status=400)
        user = User(username=username, email=email)
        user.set_password(password)
        try:
            password_validation.validate_password(password, user)
            user.full_clean(exclude=['password'])
            user.save()
        except (ValidationError, IntegrityError):
            return JsonResponse({'error': 'No se pudo crear la cuenta; revisa usuario, correo y contraseña.'}, status=400)
        login(request, user)
        return JsonResponse({'user': _user_payload(user)}, status=201)


@method_decorator(csrf_protect, name='dispatch')
class LoginView(View):
    def post(self, request):
        data = _body(request)
        if data is None:
            return JsonResponse({'error': 'El contenido debe ser JSON.'}, status=400)
        username = str(data.get('username', '')).strip()
        password = data.get('password')
        if not username or not isinstance(password, str):
            return JsonResponse({'error': 'Indica usuario y contraseña.'}, status=400)
        remember = data.get('remember', True) is not False
        if '@' in username:
            # También se puede entrar con el correo de la cuenta.
            account = User.objects.filter(email__iexact=username).first()
            if account is not None:
                username = account.get_username()
        if throttle.is_locked(request, username):
            return JsonResponse(
                {'error': 'Demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.'},
                status=429,
            )
        user = authenticate(request, username=username, password=password)
        if user is None:
            throttle.register_failure(request, username)
            return JsonResponse({'error': 'Usuario o contraseña incorrectos.'}, status=400)
        throttle.reset(request, username)
        login(request, user)
        if not remember:
            # Equipo compartido: la sesión termina al cerrar el navegador.
            request.session.set_expiry(0)
        return JsonResponse({'user': _user_payload(user)})


@method_decorator(csrf_protect, name='dispatch')
class LogoutView(View):
    def post(self, request):
        logout(request)
        return JsonResponse({'ok': True})


class WorkspaceDocumentView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        record = WorkspaceDocument.objects.filter(user=request.user).first()
        return Response(_document_payload(record))

    def put(self, request):
        document = request.data.get('document')
        expected_revision = request.data.get('expectedRevision')
        document_error = validate_document(document)
        if document_error:
            return Response({'error': document_error}, status=400)
        if not isinstance(expected_revision, int) or isinstance(expected_revision, bool) or expected_revision < 0:
            return Response({'error': 'Se requiere una revisión válida.'}, status=400)

        try:
            with transaction.atomic():
                record = (
                    WorkspaceDocument.objects.select_for_update()
                    .filter(user=request.user)
                    .first()
                )
                actual_revision = record.revision if record else 0
                if actual_revision != expected_revision:
                    return Response(
                        {
                            'error': 'El workspace cambió desde otro dispositivo.',
                            'latest': _document_payload(record),
                        },
                        status=status.HTTP_409_CONFLICT,
                    )
                if record is None:
                    record = WorkspaceDocument.objects.create(
                        user=request.user,
                        document=document,
                        revision=1,
                    )
                else:
                    maybe_snapshot_before_save(request.user, record)
                    record.document = document
                    record.revision += 1
                    record.save(update_fields=['document', 'revision', 'updated_at'])
        except IntegrityError:
            record = WorkspaceDocument.objects.filter(user=request.user).first()
            return Response(
                {
                    'error': 'El workspace se creó desde otra solicitud.',
                    'latest': _document_payload(record),
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(_document_payload(record))


class WorkspaceHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        snapshots = WorkspaceSnapshot.objects.filter(user=request.user).order_by('-created_at', '-id')
        return Response({'history': [snapshot_payload(snapshot) for snapshot in snapshots]})


class WorkspaceHistoryEntryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, snapshot_id):
        snapshot = get_object_or_404(WorkspaceSnapshot, pk=snapshot_id, user=request.user)
        return Response(snapshot_payload(snapshot, include_document=True))


class WorkspaceHistoryRestoreView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, snapshot_id):
        snapshot = get_object_or_404(WorkspaceSnapshot, pk=snapshot_id, user=request.user)
        with transaction.atomic():
            record = WorkspaceDocument.objects.select_for_update().filter(user=request.user).first()
            if record is None:
                record = WorkspaceDocument.objects.create(
                    user=request.user,
                    document=snapshot.document,
                    revision=1,
                )
            else:
                create_snapshot(request.user, record.revision, record.document, reason='before_restore')
                record.document = snapshot.document
                record.revision += 1
                record.save(update_fields=['document', 'revision', 'updated_at'])
            prune_snapshots(request.user)
        return Response(_document_payload(record))


@method_decorator(csrf_protect, name='dispatch')
class PasswordChangeView(View):
    def post(self, request):
        if not request.user.is_authenticated:
            return JsonResponse({'error': 'Inicia sesión para cambiar la contraseña.'}, status=403)
        data = _body(request)
        if data is None:
            return JsonResponse({'error': 'El contenido debe ser JSON.'}, status=400)
        current = data.get('currentPassword')
        new = data.get('newPassword')
        if not isinstance(current, str) or not isinstance(new, str):
            return JsonResponse({'error': 'Indica la contraseña actual y la nueva.'}, status=400)
        if not request.user.check_password(current):
            return JsonResponse({'error': 'La contraseña actual no es correcta.'}, status=400)
        if len(new) < 10:
            return JsonResponse({'error': 'La contraseña debe tener al menos 10 caracteres.'}, status=400)
        try:
            password_validation.validate_password(new, request.user)
        except ValidationError:
            return JsonResponse(
                {'error': 'La nueva contraseña es demasiado común o se parece a tus datos.'},
                status=400,
            )
        request.user.set_password(new)
        request.user.save(update_fields=['password'])
        update_session_auth_hash(request, request.user)
        return JsonResponse({'ok': True})


@method_decorator(csrf_protect, name='dispatch')
class PasswordResetRequestView(View):
    """POST /api/auth/password-reset/ — Envía un enlace branded de recuperación al correo."""

    GENERIC_MESSAGE = (
        'Si existe una cuenta registrada con ese correo, te enviamos un enlace seguro '
        'para crear una nueva contraseña (revisa también Spam o Promociones).'
    )

    def post(self, request):
        data = _body(request)
        if data is None:
            return JsonResponse({'error': 'El contenido debe ser JSON.'}, status=400)
        email_addr = str(data.get('email', '')).strip().lower()
        if not email_addr or '@' not in email_addr or len(email_addr) > 254:
            return JsonResponse({'error': 'Escribe un correo electrónico válido.'}, status=400)

        if password_reset.is_reset_rate_limited(request, email_addr):
            return JsonResponse(
                {'error': 'Has solicitado demasiados enlaces seguidos. Espera 15 minutos e inténtalo de nuevo.'},
                status=429,
            )

        user = User.objects.filter(email__iexact=email_addr, is_active=True).first()
        if user is not None:
            try:
                password_reset.send_password_reset_email(request, user)
            except Exception:  # noqa: BLE001
                password_reset.logger.exception('Failed to send password reset email.')
                return JsonResponse(
                    {
                        'error': (
                            'El servidor aún no tiene configurado el envío de correo (SMTP/Resend). '
                            'Configura EMAIL_HOST_USER y EMAIL_HOST_PASSWORD (o RESEND_API_KEY) en Railway.'
                        )
                    },
                    status=503,
                )

        return JsonResponse({'ok': True, 'message': self.GENERIC_MESSAGE}, json_dumps_params={'ensure_ascii': False})


@method_decorator(csrf_protect, name='dispatch')
class PasswordResetConfirmView(View):
    """POST /api/auth/password-reset/confirm/ — Verifica el token de un solo uso y guarda la nueva clave."""

    def post(self, request):
        data = _body(request)
        if data is None:
            return JsonResponse({'error': 'El contenido debe ser JSON.'}, status=400)
        uid = str(data.get('uid', '')).strip()
        token = str(data.get('token', '')).strip()
        new_password = data.get('newPassword')
        if not uid or not token or not isinstance(new_password, str):
            return JsonResponse({'error': 'Faltan datos del enlace o la nueva contraseña.'}, status=400)
        if len(new_password) < 10:
            return JsonResponse({'error': 'La nueva contraseña debe tener al menos 10 caracteres.'}, status=400)

        user = password_reset.verify_reset_token(uid, token)
        if user is None:
            return JsonResponse(
                {'error': 'Este enlace ya caducó o fue utilizado. Solicita uno nuevo desde «¿Olvidaste tu contraseña?».'},
                status=400,
            )

        try:
            password_validation.validate_password(new_password, user)
        except ValidationError:
            return JsonResponse(
                {'error': 'La contraseña es demasiado común o se parece a tus datos. Elige una más segura.'},
                status=400,
            )

        user.set_password(new_password)
        user.save(update_fields=['password'])
        throttle.reset(request, user.get_username())
        return JsonResponse(
            {
                'ok': True,
                'username': user.get_username(),
                'message': 'Tu contraseña se actualizó correctamente. Ya puedes iniciar sesión.',
            },
            json_dumps_params={'ensure_ascii': False},
        )


@method_decorator(csrf_protect, name='dispatch')
class AccountDeleteView(View):
    def delete(self, request):
        if not request.user.is_authenticated:
            return JsonResponse({'error': 'Inicia sesión para eliminar la cuenta.'}, status=403)
        data = _body(request)
        password = data.get('password') if data else None
        if not isinstance(password, str) or not request.user.check_password(password):
            return JsonResponse({'error': 'La contraseña no es correcta.'}, status=400)
        user = request.user
        logout(request)
        user.delete()
        return JsonResponse({'ok': True})


class AccountExportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        record = WorkspaceDocument.objects.filter(user=request.user).first()
        payload = {
            'account': {**_user_payload(request.user), 'dateJoined': request.user.date_joined.isoformat()},
            'workspace': _document_payload(record),
            'exportedAt': timezone.now().isoformat(),
        }
        response = JsonResponse(payload, json_dumps_params={'ensure_ascii': False, 'indent': 2})
        stamp = timezone.now().strftime('%Y-%m-%d')
        response['Content-Disposition'] = f'attachment; filename="kefai-datos-{stamp}.json"'
        return response


@method_decorator(csrf_protect, name='dispatch')
class QuickAddTokenView(View):
    """Clave personal del atajo de iPhone: consultar, crear/renovar y revocar."""

    def _guard(self, request):
        if not request.user.is_authenticated:
            return JsonResponse({'error': 'Inicia sesión para gestionar el atajo.'}, status=403)
        return None

    def get(self, request):
        denied = self._guard(request)
        if denied:
            return denied
        token = QuickAddToken.objects.filter(user=request.user).first()
        if token is None:
            return JsonResponse({'exists': False})
        return JsonResponse({
            'exists': True,
            'prefix': token.prefix,
            'createdAt': token.created_at.isoformat(),
            'lastUsedAt': token.last_used_at.isoformat() if token.last_used_at else None,
        })

    def post(self, request):
        denied = self._guard(request)
        if denied:
            return denied
        token, prefix, key_hash = quick_add.generate_token()
        data = _body(request) or {}
        QuickAddToken.objects.update_or_create(
            user=request.user,
            defaults={
                'key_hash': key_hash,
                'prefix': prefix,
                'last_used_at': None,
                'timezone': quick_add.valid_timezone(data.get('timezone')),
            },
        )
        # La clave completa solo se muestra en esta respuesta.
        return JsonResponse({'token': token, 'prefix': prefix}, status=201)

    def delete(self, request):
        denied = self._guard(request)
        if denied:
            return denied
        QuickAddToken.objects.filter(user=request.user).delete()
        return JsonResponse({'ok': True})


@method_decorator(csrf_exempt, name='dispatch')
class QuickAddTaskView(View):
    """Añade una tarea con la clave personal (sin sesión): para Atajos y Siri.

    POST JSON {"title": "...", "category": "opcional", "due": "AAAA-MM-DD | hoy | mañana"}
    o texto plano con el título. GET devuelve las categorías para elegir.
    """

    def _authenticate(self, request):
        raw = quick_add.bearer_token(request)
        if not raw.startswith(quick_add.TOKEN_PREFIX):
            return None, JsonResponse({'error': 'Falta la clave del atajo o no es válida.'}, status=401)
        key_hash = quick_add.hash_token(raw)
        token = QuickAddToken.objects.select_related('user').filter(key_hash=key_hash).first()
        if token is None or not token.user.is_active:
            return None, JsonResponse({'error': 'La clave del atajo no es válida o fue revocada.'}, status=401)
        return token, None

    def get(self, request):
        token, error = self._authenticate(request)
        if error:
            return error
        record = WorkspaceDocument.objects.filter(user=token.user).first()
        sections = record.document.get('sections', []) if record and isinstance(record.document, dict) else []
        titles = [s.get('title') for s in sections if isinstance(s, dict) and s.get('title')]
        return JsonResponse({'categories': titles})

    def post(self, request):
        token, error = self._authenticate(request)
        if error:
            return error
        if quick_add.rate_limited(token.key_hash):
            return JsonResponse({'error': 'Demasiadas tareas seguidas. Espera un minuto.'}, status=429)

        content_type = request.META.get('CONTENT_TYPE', '')
        if 'application/json' in content_type:
            data = _body(request)
            if data is None:
                return JsonResponse({'error': 'El contenido debe ser JSON.'}, status=400)
        else:
            text = request.body.decode('utf-8', errors='ignore') if request.body else ''
            data = {'title': text or request.POST.get('title', '')}
        title = str(data.get('title') or data.get('titulo') or '').strip()[: quick_add.MAX_TITLE]
        if not title:
            return JsonResponse({'error': 'Escribe el nombre de la tarea.'}, status=400)
        category = str(data.get('category') or data.get('categoria') or '').strip()
        due = quick_add.parse_due(data.get('due') or data.get('fecha'), quick_add.local_today(token.timezone))

        with transaction.atomic():
            record = WorkspaceDocument.objects.select_for_update().filter(user=token.user).first()
            document = record.document if record and isinstance(record.document, dict) else {}
            task, section = quick_add.add_task(document, title, category, due)
            document_error = validate_document(document)
            if document_error:
                return JsonResponse({'error': document_error}, status=400)
            if record is None:
                record = WorkspaceDocument.objects.create(user=token.user, document=document, revision=1)
            else:
                maybe_snapshot_before_save(token.user, record)
                record.document = document
                record.revision += 1
                record.save(update_fields=['document', 'revision', 'updated_at'])
            token.last_used_at = timezone.now()
            token.save(update_fields=['last_used_at'])

        return JsonResponse(
            {
                'ok': True,
                'message': f'Tarea añadida a «{section["title"]}»',
                'task': {'id': task['id'], 'title': task['title'], 'due': task['due']},
                'category': section['title'],
                'revision': record.revision,
            },
            status=201,
            json_dumps_params={'ensure_ascii': False},
        )
