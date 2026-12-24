"""Tests for KEFAI Jarvis dynamic architecture, allowlisted tools, auth, and audits."""

import json
import os
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from . import jarvis, quick_add
from .models import (
    AssistantMemory,
    AutomationFlow,
    CommandLog,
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
