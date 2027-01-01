"""Tests for KEFAI Jarvis dynamic architecture, allowlisted tools, auth, and audits."""

import json
import os
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from . import connectors, crypto, jarvis, quick_add
from .models import (
    AssistantMemory,
    AutomationFlow,
    CommandLog,
    ConnectedAccount,
    DynamicSection,
    DynamicWidget,
    QuickAddToken,
    WorkspaceDocument,
)

User = get_user_model()


class JarvisDynamicApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username='jarvis_owner',
            email='jarvis@example.test',
            password='Strong-Password-2026!',
        )
        self.other = User.objects.create_user(
            username='jarvis_other',
            email='other@example.test',
            password='Strong-Password-9999!',
        )
        self.raw_token, prefix, key_hash = quick_add.generate_token()
        QuickAddToken.objects.create(
            user=self.user,
            key_hash=key_hash,
            prefix=prefix,
            timezone='America/Santiago',
        )
        self.auth_headers = {'HTTP_AUTHORIZATION': f'Bearer {self.raw_token}'}
        self.client = APIClient()

    def test_system_health_public_and_no_secret_leak(self):
        res = self.client.get('/api/system/health')
        self.assertEqual(res.status_code, 200)
        body = json.loads(res.content)
        self.assertEqual(body['status'], 'ok')
        self.assertEqual(body['app'], 'KEFAI')
        self.assertTrue(body['database']['ok'])
        self.assertIn('gemini', body)
        self.assertNotIn('GEMINI_API_KEY', json.dumps(body))

    def test_mutable_endpoints_require_authentication(self):
        self.assertEqual(self.client.post('/api/assistant/command', {'input': 'estado'}, format='json').status_code, 401)
        self.assertEqual(self.client.get('/api/sections').status_code, 401)
        self.assertEqual(self.client.post('/api/sections', {'title': 'X'}, format='json').status_code, 401)
        self.assertEqual(self.client.post('/api/automations/run', {'slug': 'daily-briefing'}, format='json').status_code, 401)
        self.assertEqual(self.client.post('/api/system/audit', {}, format='json').status_code, 401)

    def test_sections_and_widgets_crud_with_destructive_confirmation_guard(self):
        create_res = self.client.post(
            '/api/sections',
            {'title': 'Finanzas Personales', 'icon': 'wallet', 'layout_json': {'columns': 2}},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(create_res.status_code, 201)
        section = json.loads(create_res.content)['section']
        slug = section['slug']
        self.assertEqual(slug, 'finanzas-personales')

        # Upsert widget
        widget_res = self.client.post(
            f'/api/sections/{slug}/widgets',
            {'type': 'kpi', 'title': 'Presupuesto Mensual', 'config_json': {'currency': 'CLP'}},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(widget_res.status_code, 201)
        self.assertEqual(DynamicWidget.objects.filter(user=self.user).count(), 1)

        # Patch section
        patch_res = self.client.patch(
            f'/api/sections/{slug}',
            {'title': 'Finanzas 2026', 'sort_order': 3},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(json.loads(patch_res.content)['section']['title'], 'Finanzas 2026')

        # Delete without confirm -> 409 confirmation_required, section preserved!
        del_unconfirmed = self.client.delete(f'/api/sections/{slug}', **self.auth_headers)
        self.assertEqual(del_unconfirmed.status_code, 409)
        self.assertTrue(json.loads(del_unconfirmed.content)['confirmation_required'])
        self.assertTrue(DynamicSection.objects.filter(user=self.user, slug=slug).exists())

        # Delete with confirm=true -> 200 deleted
        del_confirmed = self.client.delete(f'/api/sections/{slug}?confirm=true', **self.auth_headers)
        self.assertEqual(del_confirmed.status_code, 200)
        self.assertFalse(DynamicSection.objects.filter(user=self.user, slug=slug).exists())

    @mock.patch.dict(os.environ, {'GEMINI_API_KEY': ''}, clear=False)
    def test_assistant_command_creates_section_memory_and_guards_delete(self):
        WorkspaceDocument.objects.create(
            user=self.user,
            document={'sections': [], 'tasks': [], 'months': []},
            revision=1,
        )
        res = self.client.post(
            '/api/assistant/command',
            {'input': 'crea sección Salud y Gimnasio'},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(res.status_code, 200)
        data = json.loads(res.content)
        self.assertTrue(data['ok'])
        self.assertTrue(DynamicSection.objects.filter(user=self.user, slug='salud-y-gimnasio').exists())
        self.assertEqual(CommandLog.objects.filter(user=self.user).count(), 1)

        # Save memory
        mem_res = self.client.post(
            '/api/assistant/command',
            {'input': 'recuerda que mi enfoque principal es KEFAI OS'},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(mem_res.status_code, 200)
        self.assertEqual(AssistantMemory.objects.filter(user=self.user).count(), 1)

        # Destructive command without confirm returns confirmationRequired
        del_cmd = self.client.post(
            '/api/assistant/command',
            {'input': 'elimina sección Salud y Gimnasio'},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(del_cmd.status_code, 200)
        del_data = json.loads(del_cmd.content)
        self.assertTrue(del_data['confirmationRequired'])
        self.assertTrue(DynamicSection.objects.filter(user=self.user, slug='salud-y-gimnasio').exists())

        # Destructive command with confirm=True deletes it
        del_confirm = self.client.post(
            '/api/assistant/command',
            {'input': 'elimina sección Salud y Gimnasio', 'confirm': True},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(del_confirm.status_code, 200)
        self.assertTrue(json.loads(del_confirm.content)['ok'])
        self.assertFalse(DynamicSection.objects.filter(user=self.user, slug='salud-y-gimnasio').exists())

    def test_automations_one_button_run_and_system_audit(self):
        list_res = self.client.get('/api/automations', **self.auth_headers)
        self.assertEqual(list_res.status_code, 200)
        flows = json.loads(list_res.content)['automations']
        self.assertGreaterEqual(len(flows), 3)

        run_res = self.client.post(
            '/api/automations/run',
            {'slug': 'quick-inbox-section'},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(run_res.status_code, 200)
        self.assertTrue(DynamicSection.objects.filter(user=self.user, slug='centro-jarvis').exists())
        self.assertEqual(AutomationFlow.objects.get(user=self.user, slug='quick-inbox-section').status, 'completed')

        audit_res = self.client.post('/api/system/audit', {}, format='json', **self.auth_headers)
        self.assertEqual(audit_res.status_code, 200)
        audit = json.loads(audit_res.content)
        self.assertTrue(audit['ok'])
        self.assertIn('score', audit)
        self.assertEqual(audit['metrics']['dynamic_sections'], 1)

    def test_allowlist_rejects_unregistered_tools(self):
        result = jarvis.execute_allowlisted_tool(self.user, 'drop_all_tables', {})
        self.assertFalse(result['ok'])
        self.assertIn('no permitida', result['error'])

    @mock.patch.dict(os.environ, {'KEFAI_ACTION_TOKEN': 'test-action-secret-token-1234', 'KEFAI_ACTION_USER': 'jarvis_owner'})
    def test_action_token_authenticates_ios_shortcut_commands(self):
        res = self.client.post(
            '/api/assistant/command',
            {'input': 'estado del proyecto'},
            format='json',
            HTTP_AUTHORIZATION='Bearer test-action-secret-token-1234',
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(json.loads(res.content)['ok'])

    @mock.patch.dict(os.environ, {'GEMINI_API_KEY': '', 'GOOGLE_OAUTH_ACCESS_TOKEN': '', 'GMAIL_IMAP_USER': ''}, clear=False)
    def test_connectors_status_calendar_gmail_and_voice_session(self):
        status_res = self.client.get('/api/connectors/status', **self.auth_headers)
        self.assertEqual(status_res.status_code, 200)
        connectors_data = json.loads(status_res.content)['connectors']
        self.assertIn('google_calendar', connectors_data)
        self.assertIn('gmail', connectors_data)
        self.assertIn('gemini_live_voice', connectors_data)

        cal_res = self.client.post(
            '/api/assistant/command',
            {'input': 'revisa mi agenda de hoy'},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(cal_res.status_code, 200)
        self.assertEqual(json.loads(cal_res.content)['executedTools'][0]['tool'], 'read_calendar_today')

        mail_res = self.client.post(
            '/api/assistant/command',
            {'input': 'resume mis correos en gmail'},
            format='json',
            **self.auth_headers,
        )
        self.assertEqual(mail_res.status_code, 200)
        self.assertEqual(json.loads(mail_res.content)['executedTools'][0]['tool'], 'summarize_inbox')

        voice_res = self.client.post('/api/assistant/voice-session', {}, format='json', **self.auth_headers)
        self.assertEqual(voice_res.status_code, 200)
        voice_data = json.loads(voice_res.content)
        self.assertTrue(voice_data['ok'])
        self.assertEqual(voice_data['mode'], 'browser_duplex')


class PasswordResetFlowTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username='tomas_kefai',
            email='makowbrao@gmail.com',
            password='Old-Safe-Password-2026!',
        )
        self.client = APIClient(enforce_csrf_checks=True)
        csrf_res = self.client.get('/api/auth/csrf/')
        self.csrf = json.loads(csrf_res.content)['csrfToken']

    def test_password_reset_sends_branded_html_email_and_resets_password_once(self):
        from urllib.parse import parse_qs, urlparse
        from django.core import mail

        with self.settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'):
            req_res = self.client.post(
                '/api/auth/password-reset/',
                {'email': 'makowbrao@gmail.com'},
                format='json',
                HTTP_X_CSRFTOKEN=self.csrf,
            )
            self.assertEqual(req_res.status_code, 200)
            self.assertEqual(len(mail.outbox), 1)
            sent = mail.outbox[0]
            self.assertEqual(sent.to, ['makowbrao@gmail.com'])
            self.assertIn('KEFAI', sent.subject)
            self.assertEqual(len(sent.alternatives), 1)
            html_body, mimetype = sent.alternatives[0]
            self.assertEqual(mimetype, 'text/html')
            self.assertIn('#f5865f', html_body)
            self.assertIn('icon-192.png', html_body)
            self.assertIn('Crear nueva contraseña', html_body)

            # Extract uid + token from the emailed link
            link_line = next(line.strip() for line in sent.body.splitlines() if 'reset_uid=' in line)
            qs = parse_qs(urlparse(link_line).query)
            uid = qs['reset_uid'][0]
            token = qs['reset_token'][0]

        # Confirm reset with new password
        confirm_res = self.client.post(
            '/api/auth/password-reset/confirm/',
            {'uid': uid, 'token': token, 'newPassword': 'Brand-New-Strong-2026!'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf,
        )
        self.assertEqual(confirm_res.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('Brand-New-Strong-2026!'))

        # Token is single-use: replaying it must fail
        replay_res = self.client.post(
            '/api/auth/password-reset/confirm/',
            {'uid': uid, 'token': token, 'newPassword': 'Another-Password-2026!'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf,
        )
        self.assertEqual(replay_res.status_code, 400)

    def test_unknown_email_does_not_enumerate_and_sends_no_mail(self):
        from django.core import mail

        with self.settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'):
            res = self.client.post(
                '/api/auth/password-reset/',
                {'email': 'nobody@example.test'},
                format='json',
                HTTP_X_CSRFTOKEN=self.csrf,
            )
            self.assertEqual(res.status_code, 200)
            self.assertEqual(len(mail.outbox), 0)


class JarvisBrowserSessionCsrfE2ETests(TestCase):
    """QA Tester E2E verification of EVERY KEFAI Command button via real browser Session + CSRF."""

    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username='browser_owner',
            email='browser@example.test',
            password='Browser-Strong-Password-2026!',
        )
        WorkspaceDocument.objects.create(
            user=self.user,
            document={
                'sections': [
                    {'id': 'sec-whitedog', 'parentId': None, 'title': 'Whitedog', 'x': 0, 'y': 0, 'width': 300}
                ],
                'tasks': [],
                'months': [],
            },
            revision=1,
        )
        self.client = APIClient(enforce_csrf_checks=True)
        csrf_res = self.client.get('/api/auth/csrf/')
        self.csrf = json.loads(csrf_res.content)['csrfToken']
        login_res = self.client.post(
            '/api/auth/login/',
            {'username': 'browser_owner', 'password': 'Browser-Strong-Password-2026!', 'remember': True},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf,
        )
        self.assertEqual(login_res.status_code, 200)
        # Re-read CSRF token rotated after Django login()
        self.csrf = self.client.cookies['csrftoken'].value

    def test_browser_session_rejects_missing_csrf_on_mutating_jarvis_endpoint(self):
        res = self.client.post('/api/assistant/command', {'input': 'estado del proyecto'}, format='json')
        self.assertEqual(res.status_code, 403)

    @mock.patch.dict(os.environ, {'GEMINI_API_KEY': ''}, clear=False)
    def test_full_kefai_command_ui_flow_with_session_and_csrf(self):
        hdr = {'HTTP_X_CSRFTOKEN': self.csrf}

        # 1. Command: create module via natural Spanish ("crea módulo ...")
        cmd_sec = self.client.post('/api/assistant/command', {'input': 'crea módulo Finanzas QA'}, format='json', **hdr)
        self.assertEqual(cmd_sec.status_code, 200)
        self.assertTrue(json.loads(cmd_sec.content)['ok'])

        # 2. Command: add task targeted to existing category ("en Whitedog")
        cmd_task = self.client.post(
            '/api/assistant/command',
            {'input': 'añade tarea Revisar leads en Whitedog'},
            format='json',
            **hdr,
        )
        self.assertEqual(cmd_task.status_code, 200)
        task_payload = json.loads(cmd_task.content)
        self.assertTrue(task_payload['workspaceUpdated'])
        self.assertIn('Whitedog', task_payload['reply'])

        # 3. Widget creation & persistent checklist checkbox toggle
        w_res = self.client.post(
            '/api/sections/finanzas-qa/widgets',
            {
                'type': 'checklist',
                'title': 'Checklist QA',
                'config_json': {'items': ['Paso 1', 'Paso 2'], 'completed': []},
            },
            format='json',
            **hdr,
        )
        self.assertEqual(w_res.status_code, 201)
        widget_id = json.loads(w_res.content)['widget']['id']

        toggle_res = self.client.post(
            '/api/sections/finanzas-qa/widgets',
            {
                'widget_id': widget_id,
                'type': 'checklist',
                'title': 'Checklist QA',
                'config_json': {'items': ['Paso 1', 'Paso 2'], 'completed': ['Paso 1']},
            },
            format='json',
            **hdr,
        )
        self.assertEqual(toggle_res.status_code, 200)
        self.assertEqual(json.loads(toggle_res.content)['widget']['config_json']['completed'], ['Paso 1'])

        # 4. Recent command logs endpoint
        logs_res = self.client.get('/api/assistant/command')
        self.assertEqual(logs_res.status_code, 200)
        self.assertGreaterEqual(len(json.loads(logs_res.content)['logs']), 2)

        # 5. One-tap automations (daily-briefing) + connectors + voice session + system audit
        auto_res = self.client.post('/api/automations/run', {'slug': 'daily-briefing'}, format='json', **hdr)
        self.assertEqual(auto_res.status_code, 200)
        self.assertGreaterEqual(len(json.loads(auto_res.content)['steps']), 3)

        conn_res = self.client.get('/api/connectors/status')
        self.assertEqual(conn_res.status_code, 200)

        voice_res = self.client.post('/api/assistant/voice-session', {}, format='json', **hdr)
        self.assertEqual(voice_res.status_code, 200)

        audit_res = self.client.post('/api/system/audit', {}, format='json', **hdr)
        self.assertEqual(audit_res.status_code, 200)
        self.assertTrue(json.loads(audit_res.content)['ok'])

        # 6. Safe delete module with confirm=true via session+CSRF
        del_res = self.client.delete('/api/sections/finanzas-qa?confirm=true', {'confirm': True}, format='json', **hdr)
        self.assertEqual(del_res.status_code, 200)
        self.assertFalse(DynamicSection.objects.filter(user=self.user, slug='finanzas-qa').exists())


class MultiUserGoogleAndEmailConnectorTests(TestCase):
    """QA E2E tests for per-user encrypted Google OAuth 2.0 + IMAP/SMTP management."""

    def setUp(self):
        cache.clear()
        self.user_a = User.objects.create_user(
            username='alice_kefai',
            email='alice@example.test',
            password='Alice-Strong-Password-2026!',
        )
        self.user_b = User.objects.create_user(
            username='bob_kefai',
            email='bob@example.test',
            password='Bob-Strong-Password-2026!',
        )
        self.client_a = APIClient(enforce_csrf_checks=True)
        csrf_a = json.loads(self.client_a.get('/api/auth/csrf/').content)['csrfToken']
        self.client_a.post(
            '/api/auth/login/',
            {'username': 'alice_kefai', 'password': 'Alice-Strong-Password-2026!'},
            format='json',
            HTTP_X_CSRFTOKEN=csrf_a,
        )
        self.csrf_a = self.client_a.cookies['csrftoken'].value

        self.client_b = APIClient(enforce_csrf_checks=True)
        csrf_b = json.loads(self.client_b.get('/api/auth/csrf/').content)['csrfToken']
        self.client_b.post(
            '/api/auth/login/',
            {'username': 'bob_kefai', 'password': 'Bob-Strong-Password-2026!'},
            format='json',
            HTTP_X_CSRFTOKEN=csrf_b,
        )
        self.csrf_b = self.client_b.cookies['csrftoken'].value

    def test_imap_email_connect_encrypts_at_rest_and_enforces_user_isolation(self):
        with mock.patch.object(connectors, '_verify_imap_login', return_value=None):
            res = self.client_a.post(
                '/api/connectors/email/connect',
                {
                    'preset': 'gmail',
                    'email': 'alice.work@gmail.com',
                    'password': 'abcd efgh ijkl mnop',
                },
                format='json',
                HTTP_X_CSRFTOKEN=self.csrf_a,
            )
        self.assertEqual(res.status_code, 201)
        body = json.loads(res.content)
        self.assertTrue(body['ok'])
        acc_id = body['account']['id']
        # Never expose plaintext password in JSON or DB
        self.assertNotIn('abcdefghijklmnop', res.content.decode('utf-8'))
        db_row = ConnectedAccount.objects.get(id=acc_id)
        self.assertNotIn('abcdefghijklmnop', db_row.credentials_encrypted)
        self.assertEqual(crypto.decrypt_credentials(db_row.credentials_encrypted)['password'], 'abcdefghijklmnop')

        # User B cannot see, test, or disconnect User A's account
        list_b = json.loads(self.client_b.get('/api/connectors/accounts').content)['accounts']
        self.assertEqual(len(list_b), 0)
        self.assertEqual(
            self.client_b.post(f'/api/connectors/accounts/{acc_id}/test', {}, format='json', HTTP_X_CSRFTOKEN=self.csrf_b).status_code,
            404,
        )
        self.assertEqual(
            self.client_b.delete(f'/api/connectors/accounts/{acc_id}', {}, format='json', HTTP_X_CSRFTOKEN=self.csrf_b).status_code,
            404,
        )

        # User A can send email (mocked SMTP) and Jarvis send_email enforces confirm=True
        unconfirmed = jarvis.execute_allowlisted_tool(
            self.user_a,
            'send_email',
            {'to': 'client@example.test', 'subject': 'Hola', 'body': 'Prueba'},
            confirm=False,
        )
        self.assertTrue(unconfirmed['confirmation_required'])

        with mock.patch('workspace_app.connectors.smtplib.SMTP') as smtp_cls:
            send_res = self.client_a.post(
                '/api/connectors/email/send',
                {'to': 'client@example.test', 'subject': 'Propuesta', 'body': 'Adjunto resumen.'},
                format='json',
                HTTP_X_CSRFTOKEN=self.csrf_a,
            )
            self.assertEqual(send_res.status_code, 200)
            self.assertTrue(json.loads(send_res.content)['ok'])
            smtp_cls.return_value.__enter__.return_value.send_message.assert_called_once()

        # User A disconnects cleanly
        del_res = self.client_a.delete(f'/api/connectors/accounts/{acc_id}', {}, format='json', HTTP_X_CSRFTOKEN=self.csrf_a)
        self.assertEqual(del_res.status_code, 200)
        self.assertFalse(ConnectedAccount.objects.filter(id=acc_id).exists())

    @mock.patch.dict(
        os.environ,
        {
            'GOOGLE_CLIENT_ID': 'test-google-client-id',
            'GOOGLE_CLIENT_SECRET': 'test-google-client-secret',
            'FRONTEND_BASE_URL': 'https://kefai-app-production.up.railway.app',
        },
        clear=False,
    )
    def test_google_oauth_start_callback_and_calendar_event_creation(self):
        from urllib.parse import parse_qs, urlparse

        start_res = self.client_a.get('/api/connectors/google/start')
        self.assertEqual(start_res.status_code, 200)
        auth_url = json.loads(start_res.content)['authUrl']
        state = parse_qs(urlparse(auth_url).query)['state'][0]

        class _FakeResp:
            def __init__(self, data):
                self._raw = json.dumps(data).encode('utf-8')
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
            def read(self):
                return self._raw

        def _fake_urlopen(req, timeout=10):
            url = req.full_url
            if 'oauth2.googleapis.com/token' in url:
                return _FakeResp({'access_token': 'ya29.fake-access', 'refresh_token': '1//fake-refresh', 'expires_in': 3600})
            if 'userinfo' in url:
                return _FakeResp({'email': 'alice.google@gmail.com', 'name': 'Alice G'})
            if '/calendar/v3/calendars/' in url and req.get_method() == 'POST':
                return _FakeResp({'id': 'evt-1', 'summary': 'Demo KEFAI', 'start': {'dateTime': '2026-12-25T10:00:00-03:00'}, 'end': {'dateTime': '2026-12-25T11:00:00-03:00'}, 'htmlLink': 'https://calendar.google.com/event?eid=1'})
            return _FakeResp({'items': []})

        with mock.patch('workspace_app.connectors.urlopen', side_effect=_fake_urlopen):
            cb_res = self.client_a.get(f'/api/connectors/google/callback?code=auth-code-123&state={state}')
            self.assertEqual(cb_res.status_code, 302)
            self.assertIn('kefai_connected=google', cb_res['Location'])
            self.assertIn('alice.google%40gmail.com', cb_res['Location'])

            # Encrypted Google account saved for Alice
            acc = ConnectedAccount.objects.get(user=self.user_a, provider='google', account_email='alice.google@gmail.com')
            self.assertNotIn('1//fake-refresh', acc.credentials_encrypted)

            # Create calendar event via API using Alice's own Google token
            evt_res = self.client_a.post(
                '/api/connectors/calendar/events',
                {'summary': 'Demo KEFAI', 'start_iso': '2026-12-25T10:00', 'duration_minutes': 60},
                format='json',
                HTTP_X_CSRFTOKEN=self.csrf_a,
            )
            self.assertEqual(evt_res.status_code, 201)
            self.assertEqual(json.loads(evt_res.content)['event']['summary'], 'Demo KEFAI')

        # Tampered OAuth state must be rejected cleanly
        bad_cb = self.client_a.get('/api/connectors/google/callback?code=x&state=tampered-invalid-state')
        self.assertEqual(bad_cb.status_code, 302)
        self.assertIn('kefai_connect_error=', bad_cb['Location'])


class SmartShortcutsNlpTests(TestCase):
    """QA tests ensuring iPhone Shortcut voice/text commands perform real useful actions."""

    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username='siri_owner',
            email='siri@example.test',
            password='Siri-Strong-Password-2026!',
        )
        WorkspaceDocument.objects.create(
            user=self.user,
            document={
                'sections': [
                    {'id': 'sec-whitedog', 'parentId': None, 'title': 'Whitedog', 'x': 0, 'y': 0, 'width': 300},
                    {'id': 'sec-cat2', 'parentId': None, 'title': 'Categoría 2', 'x': 360, 'y': 0, 'width': 300},
                ],
                'tasks': [],
                'months': [],
            },
            revision=1,
        )
        self.raw_token, prefix, key_hash = quick_add.generate_token()
        QuickAddToken.objects.create(user=self.user, key_hash=key_hash, prefix=prefix, timezone='America/Santiago')
        self.hdr = {'HTTP_AUTHORIZATION': f'Bearer {self.raw_token}'}
        self.client = APIClient()

    @mock.patch.dict(os.environ, {'GEMINI_API_KEY': ''}, clear=False)
    def test_open_kefai_and_open_section_never_create_junk_tasks(self):
        res = self.client.post('/api/assistant/command', {'input': 'Muéstrame KEFAI'}, format='json', **self.hdr)
        self.assertEqual(res.status_code, 200)
        data = json.loads(res.content)
        self.assertTrue(data['openApp'])
        self.assertTrue(data['openUrl'].startswith('https://'))
        self.assertFalse(data['workspaceUpdated'])
        doc = WorkspaceDocument.objects.get(user=self.user).document
        self.assertEqual(len(doc['tasks']), 0)
        self.assertEqual(len(doc['sections']), 2)

        sec_res = self.client.post('/api/assistant/command', {'input': 'Abre white dog'}, format='json', **self.hdr)
        sec_data = json.loads(sec_res.content)
        self.assertTrue(sec_data['openApp'])
        self.assertIn('?section=sec-whitedog', sec_data['openUrl'])

    @mock.patch.dict(os.environ, {'GEMINI_API_KEY': ''}, clear=False)
    def test_fuzzy_add_list_and_complete_tasks_in_existing_sections(self):
        # 1. Fuzzy add with space ("white dog") + tomorrow due date
        r1 = self.client.post(
            '/api/assistant/command',
            {'input': 'agrega llamar a Juan a white dog mañana'},
            format='json',
            **self.hdr,
        )
        d1 = json.loads(r1.content)
        self.assertTrue(d1['ok'])
        self.assertIn('Whitedog', d1['reply'])
        self.assertFalse(d1['openApp'])

        # 2. Prefix syntax without accent ("en categoria 2 pon comprar cafe")
        r2 = self.client.post(
            '/api/assistant/command',
            {'input': 'en categoria 2 pon comprar café'},
            format='json',
            **self.hdr,
        )
        d2 = json.loads(r2.content)
        self.assertIn('Categoría 2', d2['reply'])

        # 3. Colon shorthand ("Whitedog: revisar contrato")
        r3 = self.client.post(
            '/api/assistant/command',
            {'input': 'Whitedog: revisar contrato'},
            format='json',
            **self.hdr,
        )
        self.assertIn('Whitedog', json.loads(r3.content)['reply'])

        # No extra "Bandeja de entrada" section was created!
        doc = WorkspaceDocument.objects.get(user=self.user).document
        self.assertEqual(len(doc['sections']), 2)
        self.assertEqual(len(doc['tasks']), 3)

        # 4. List pending tasks in Whitedog
        list_res = self.client.post(
            '/api/assistant/command',
            {'input': 'qué tengo pendiente en Whitedog'},
            format='json',
            **self.hdr,
        )
        list_data = json.loads(list_res.content)
        self.assertIn('2 pendiente(s)', list_data['reply'])
        self.assertIn('llamar a Juan', list_data['reply'])

        # 5. Complete task by voice
        comp_res = self.client.post(
            '/api/assistant/command',
            {'input': 'completa llamar a Juan'},
            format='json',
            **self.hdr,
        )
        comp_data = json.loads(comp_res.content)
        self.assertTrue(comp_data['workspaceUpdated'])
        self.assertIn('Tarea completada', comp_data['reply'])
        updated_doc = WorkspaceDocument.objects.get(user=self.user).document
        done_tasks = [t for t in updated_doc['tasks'] if t['status'] == 'done']
        self.assertEqual(len(done_tasks), 1)
        self.assertEqual(done_tasks[0]['title'], 'llamar a Juan')


class InBriefingApiE2ETests(TestCase):
    """End-to-end persistence, CSRF, and Bearer token tests for /api/inbriefing."""

    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username='tomas-inb',
            email='tomas-inb@example.test',
            password='SafeTestPassword123!',
        )
        self.anon = APIClient()
        self.client_sess = APIClient(enforce_csrf_checks=True)
        csrf_resp = self.client_sess.get('/api/auth/csrf/')
        self.csrf = csrf_resp.cookies['csrftoken'].value
        self.client_sess.post(
            '/api/auth/login/',
            {'username': 'tomas-inb', 'password': 'SafeTestPassword123!'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf,
        )
        self.csrf = self.client_sess.cookies['csrftoken'].value
        self.raw_token, prefix, key_hash = quick_add.generate_token()
        QuickAddToken.objects.create(
            user=self.user,
            key_hash=key_hash,
            prefix=prefix,
            timezone='America/Edmonton',
        )

    def test_unauthenticated_rejected_with_401(self):
        self.assertEqual(self.anon.get('/api/inbriefing').status_code, 401)
        self.assertEqual(self.anon.put('/api/inbriefing', {'kab': {}}, format='json').status_code, 401)

    def test_session_put_requires_csrf_and_persists(self):
        # Missing CSRF -> 403
        bad = self.client_sess.put('/api/inbriefing', {'kab': {'periods': []}}, format='json')
        self.assertEqual(bad.status_code, 403)

        # Valid CSRF -> 200 and persisted across GET
        payload = {
            'briefing': {'date': '2026-12-31', 'checks': {'top-1': True}},
            'kab': {
                'worker_name': 'Tomas Riveros',
                'periods': [{'id': '2026-12-28_2027-01-10', 'shifts': [{'date': '2026-12-31', 'hours': 10}]}],
            },
        }
        put_res = self.client_sess.put(
            '/api/inbriefing',
            payload,
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf,
        )
        self.assertEqual(put_res.status_code, 200)
        self.assertTrue(json.loads(put_res.content)['ok'])

        get_res = self.client_sess.get('/api/inbriefing')
        self.assertEqual(get_res.status_code, 200)
        body = json.loads(get_res.content)
        self.assertEqual(body['briefing']['checks']['top-1'], True)
        self.assertEqual(body['kab']['periods'][0]['shifts'][0]['hours'], 10)

    def test_bearer_token_put_for_automations(self):
        res = self.anon.put(
            '/api/inbriefing',
            {'briefing': {'date': '2027-01-01', 'greeting': 'Feliz año'}},
            format='json',
            HTTP_AUTHORIZATION=f'Bearer {self.raw_token}',
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(json.loads(res.content)['briefing']['greeting'], 'Feliz año')


class MultiUserIsolationTests(TestCase):
    """Ensure brand-new users (e.g. Tony) are strictly isolated from owner data & env fallbacks."""

    def setUp(self):
        cache.clear()
        self.owner = User.objects.create_user(
            username='tomas',
            email='makowbrao@gmail.com',
            password='OwnerSafePassword123!',
            is_superuser=True,
        )
        WorkspaceDocument.objects.create(
            user=self.owner,
            revision=1,
            document={
                'version': 2,
                'workspace': {'id': 'ws-owner', 'name': 'Tomás Private'},
                'sections': [{'id': 'sec-wd', 'parentId': None, 'title': 'Whitedog', 'x': 0, 'y': 0, 'width': 300}],
                'tasks': [{'id': 't-owner', 'sectionId': 'sec-wd', 'parentId': None, 'title': 'Secreto', 'status': 'not_started'}],
                'trash': [],
                'settings': {},
                'view': {},
                'filters': {},
            },
        )
        self.tony_client = APIClient(enforce_csrf_checks=True)
        csrf_resp = self.tony_client.get('/api/auth/csrf/')
        self.csrf = csrf_resp.cookies['csrftoken'].value

    def test_new_user_registration_is_isolated_from_owner_and_env_fallbacks(self):
        reg = self.tony_client.post(
            '/api/auth/register/',
            {'username': 'tony', 'email': 'tony@example.test', 'password': 'TonySafePassword123!'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf,
        )
        self.assertEqual(reg.status_code, 201)
        self.csrf = self.tony_client.cookies['csrftoken'].value

        # 1. Tony's workspace is empty (never sees Tomás's Whitedog section)
        ws = self.tony_client.get('/api/workspace/')
        self.assertEqual(ws.status_code, 200)
        ws_data = ws.json()
        self.assertIsNone(ws_data['document'])
        self.assertEqual(ws_data['revision'], 0)

        # 2. Tony's inBriefing starts cleanly empty
        inb = self.tony_client.get('/api/inbriefing')
        self.assertEqual(inb.status_code, 200)
        inb_data = json.loads(inb.content)
        self.assertEqual(inb_data['briefing'], {})
        self.assertEqual(inb_data['kab'], {})

        # 3. Even if global owner env vars exist, Tony NEVER inherits owner's Gmail/Calendar
        with mock.patch.dict(
            os.environ,
            {
                'GMAIL_IMAP_USER': 'makowbrao@gmail.com',
                'GMAIL_APP_PASSWORD': 'fake-owner-app-password',
                'GOOGLE_OAUTH_ACCESS_TOKEN': 'fake-owner-token',
            },
            clear=False,
        ):
            st = json.loads(self.tony_client.get('/api/connectors/status').content)['connectors']
            self.assertFalse(st['gmail']['configured'])
            self.assertFalse(st['google_calendar']['configured'])

            inbox = json.loads(self.tony_client.get('/api/connectors/inbox').content)
            self.assertFalse(inbox['configured'])
            cal = json.loads(self.tony_client.get('/api/connectors/calendar').content)
            self.assertFalse(cal['configured'])

            # Owner still keeps env fallback readiness when no per-user ConnectedAccount exists
            owner_client = APIClient()
            owner_client.force_authenticate(user=self.owner)
            owner_client.force_login(self.owner)
            owner_st = json.loads(owner_client.get('/api/connectors/status').content)['connectors']
            self.assertTrue(owner_st['gmail']['configured'])
            self.assertTrue(owner_st['google_calendar']['configured'])

        # 4. Tony's KEISON help & task commands never leak owner's "Whitedog"
        help_res = self.tony_client.post(
            '/api/assistant/command',
            {'input': 'hola'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf,
        )
        self.assertEqual(help_res.status_code, 200)
        self.assertNotIn('Whitedog', json.loads(help_res.content)['reply'])

        add_res = self.tony_client.post(
            '/api/assistant/command',
            {'input': 'agrega comprar café en Casa'},
            format='json',
            HTTP_X_CSRFTOKEN=self.csrf,
        )
        self.assertEqual(add_res.status_code, 200)
        self.assertTrue(json.loads(add_res.content)['workspaceUpdated'])

        # Owner's workspace remains untouched
        owner_doc = WorkspaceDocument.objects.get(user=self.owner).document
        self.assertEqual(len(owner_doc['sections']), 1)
        self.assertEqual(owner_doc['sections'][0]['title'], 'Whitedog')
