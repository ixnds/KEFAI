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
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import throttle
from .history import (
    create_snapshot,
    maybe_snapshot_before_save,
    prune_snapshots,
    snapshot_payload,
    validate_document,
)
from .models import WorkspaceDocument, WorkspaceSnapshot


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
