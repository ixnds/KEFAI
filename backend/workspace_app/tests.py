import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .history import create_snapshot, prune_snapshots
from .models import WorkspaceDocument, WorkspaceSnapshot


class WorkspaceDocumentApiTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username='owner',
            email='owner@example.test',
            password='Safe-password-2468',
        )
        self.client = APIClient()

    def test_workspace_requires_authentication(self):
        response = self.client.get('/api/workspace/')
        self.assertEqual(response.status_code, 403)

    def test_user_can_create_and_update_only_their_document(self):
        self.client.force_authenticate(self.user)
        initial = self.client.get('/api/workspace/')
        self.assertEqual(initial.data['revision'], 0)
        created = self.client.put(
            '/api/workspace/',
            {'document': {'workspace': {'name': 'Privado'}}, 'expectedRevision': 0},
            format='json',
        )
        self.assertEqual(created.status_code, 200)
        self.assertEqual(created.data['revision'], 1)

        other = get_user_model().objects.create_user(
            username='other',
            email='other@example.test',
            password='Safe-password-1357',
        )
        self.client.force_authenticate(other)
        isolated = self.client.get('/api/workspace/')
        self.assertIsNone(isolated.data['document'])

    def test_stale_revision_returns_conflict_without_overwriting(self):
        WorkspaceDocument.objects.create(
            user=self.user,
            document={'workspace': {'name': 'Servidor'}},
            revision=3,
        )
        self.client.force_authenticate(self.user)
        response = self.client.put(
            '/api/workspace/',
            {'document': {'workspace': {'name': 'Dispositivo'}}, 'expectedRevision': 2},
            format='json',
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data['latest']['revision'], 3)
        self.assertEqual(
            WorkspaceDocument.objects.get(user=self.user).document['workspace']['name'],
            'Servidor',
        )

    def test_legacy_unscoped_workspace_endpoints_are_not_exposed(self):
        response = self.client.get('/api/workspaces/')
        self.assertEqual(response.status_code, 404)


class AccountApiTests(TestCase):
    def test_registration_requires_csrf_and_creates_a_private_session(self):
        client = APIClient(enforce_csrf_checks=True)
        csrf_response = client.get('/api/auth/csrf/')
        self.assertEqual(csrf_response.status_code, 200)
        token = json.loads(csrf_response.content)['csrfToken']
        response = client.post(
            '/api/auth/register/',
            {
                'username': 'new-user',
                'email': 'new@example.test',
                'password': 'Strong-Unique-Password-2468',
            },
            format='json',
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(json.loads(response.content)['user']['email'], 'new@example.test')
        self.assertEqual(client.get('/api/auth/me/').data['user']['username'], 'new-user')


class WorkspaceHistoryTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username='historian', email='h@example.test', password='Safe-password-2468'
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def _put(self, name, revision):
        return self.client.put(
            '/api/workspace/',
            {
                'document': {'workspace': {'name': name}, 'sections': [], 'tasks': []},
                'expectedRevision': revision,
            },
            format='json',
        )

    def test_first_overwrite_keeps_previous_version(self):
        self.assertEqual(self._put('v1', 0).status_code, 200)
        self.assertEqual(self._put('v2', 1).status_code, 200)
        snapshots = WorkspaceSnapshot.objects.filter(user=self.user)
        self.assertEqual(snapshots.count(), 1)
        self.assertEqual(snapshots.first().document['workspace']['name'], 'v1')

    def test_snapshots_are_throttled_to_one_per_interval(self):
        self._put('v1', 0)
        self._put('v2', 1)
        self._put('v3', 2)
        self.assertEqual(WorkspaceSnapshot.objects.filter(user=self.user).count(), 1)
        WorkspaceSnapshot.objects.update(created_at=timezone.now() - timedelta(minutes=20))
        self._put('v4', 3)
        self.assertEqual(WorkspaceSnapshot.objects.filter(user=self.user).count(), 2)

    def test_history_lists_and_restores_only_own_snapshots(self):
        self._put('original', 0)
        self._put('roto', 1)
        history = self.client.get('/api/workspace/history/')
        self.assertEqual(history.status_code, 200)
        entry = history.data['history'][0]
        self.assertEqual(entry['summary'], {'sections': 0, 'tasks': 0, 'months': 0})

        detail = self.client.get(f"/api/workspace/history/{entry['id']}/")
        self.assertEqual(detail.data['document']['workspace']['name'], 'original')

        restored = self.client.post(f"/api/workspace/history/{entry['id']}/restore/")
        self.assertEqual(restored.status_code, 200)
        self.assertEqual(restored.data['revision'], 3)
        self.assertEqual(restored.data['document']['workspace']['name'], 'original')
        before_restore = WorkspaceSnapshot.objects.get(user=self.user, reason='before_restore')
        self.assertEqual(before_restore.document['workspace']['name'], 'roto')

        intruder = get_user_model().objects.create_user(
            username='intruder', email='i@example.test', password='Safe-password-9753'
        )
        self.client.force_authenticate(intruder)
        self.assertEqual(self.client.get('/api/workspace/history/').data['history'], [])
        self.assertEqual(self.client.get(f"/api/workspace/history/{entry['id']}/").status_code, 404)
        self.assertEqual(
            self.client.post(f"/api/workspace/history/{entry['id']}/restore/").status_code, 404
        )

    def test_retention_keeps_latest_and_one_per_day(self):
        now = timezone.now()
        for index in range(40):
            snapshot = create_snapshot(self.user, index, {'n': index})
            WorkspaceSnapshot.objects.filter(pk=snapshot.pk).update(
                created_at=now - timedelta(hours=index * 6)
            )
        prune_snapshots(self.user)
        remaining = WorkspaceSnapshot.objects.filter(user=self.user)
        self.assertGreaterEqual(remaining.count(), 30)
        self.assertLess(remaining.count(), 40)
        newest_ids = {s.revision for s in remaining.order_by('-created_at')[:30]}
        self.assertEqual(newest_ids, set(range(30)))

    def test_invalid_documents_are_rejected(self):
        bad = self.client.put(
            '/api/workspace/', {'document': {'sections': 'nope'}, 'expectedRevision': 0}, format='json'
        )
        self.assertEqual(bad.status_code, 400)
        self.assertIn('sections', bad.data['error'])
        not_object = self.client.put(
            '/api/workspace/', {'document': [1], 'expectedRevision': 0}, format='json'
        )
        self.assertEqual(not_object.status_code, 400)


class AccountManagementTests(TestCase):
    password = 'Safe-password-2468'
    new_password = 'Another-Strong-Pass-1357'

    def setUp(self):
        cache.clear()
        self.user = get_user_model().objects.create_user(
            username='acct', email='acct@example.test', password=self.password
        )
        self.client = APIClient()
        self.client.login(username='acct', password=self.password)

    def test_change_password_keeps_session(self):
        wrong = self.client.post(
            '/api/auth/password/',
            {'currentPassword': 'nope', 'newPassword': self.new_password},
            format='json',
        )
        self.assertEqual(wrong.status_code, 400)
        response = self.client.post(
            '/api/auth/password/',
            {'currentPassword': self.password, 'newPassword': self.new_password},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get('/api/auth/me/').data['user']['username'], 'acct')
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(self.new_password))

    def test_delete_account_requires_password_and_removes_data(self):
        WorkspaceDocument.objects.create(user=self.user, document={'a': 1})
        create_snapshot(self.user, 1, {'a': 1})
        wrong = self.client.delete('/api/auth/account/', {'password': 'wrong'}, format='json')
        self.assertEqual(wrong.status_code, 400)
        response = self.client.delete('/api/auth/account/', {'password': self.password}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(get_user_model().objects.filter(username='acct').exists())
        self.assertEqual(WorkspaceDocument.objects.count(), 0)
        self.assertEqual(WorkspaceSnapshot.objects.count(), 0)
        self.assertIsNone(self.client.get('/api/auth/me/').data['user'])

    def test_export_downloads_own_data(self):
        WorkspaceDocument.objects.create(user=self.user, document={'workspace': {'name': 'Mío'}})
        response = self.client.get('/api/auth/export/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('attachment', response['Content-Disposition'])
        payload = json.loads(response.content)
        self.assertEqual(payload['account']['username'], 'acct')
        self.assertEqual(payload['workspace']['document']['workspace']['name'], 'Mío')

    def test_login_keeps_session_for_months_by_default(self):
        client = APIClient()
        response = client.post(
            '/api/auth/login/', {'username': 'acct', 'password': self.password}, format='json'
        )
        self.assertEqual(response.status_code, 200)
        cookie = response.cookies['sessionid']
        self.assertEqual(int(cookie['max-age']), 60 * 60 * 24 * 180)

    def test_login_without_remember_ends_with_the_browser(self):
        client = APIClient()
        response = client.post(
            '/api/auth/login/',
            {'username': 'acct', 'password': self.password, 'remember': False},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.cookies['sessionid']['max-age'], '')
        self.assertEqual(client.get('/api/auth/me/').data['user']['username'], 'acct')

    def test_login_accepts_email(self):
        client = APIClient()
        response = client.post(
            '/api/auth/login/', {'username': 'ACCT@example.test', 'password': self.password}, format='json'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.content)['user']['username'], 'acct')

    def test_active_session_is_renewed_once_a_day(self):
        client = APIClient()
        client.post('/api/auth/login/', {'username': 'acct', 'password': self.password}, format='json')
        self.assertNotIn('sessionid', client.get('/api/auth/me/').cookies)  # ya renovada hoy
        session = client.session
        session['renewed_on'] = '2000-01-01'  # última visita: otro día
        session.save()
        first = client.get('/api/auth/me/')
        self.assertEqual(int(first.cookies['sessionid']['max-age']), 60 * 60 * 24 * 180)
        second = client.get('/api/auth/me/')
        self.assertNotIn('sessionid', second.cookies)  # mismo día: sin escrituras extra

    def test_login_is_throttled_after_repeated_failures(self):
        client = APIClient()
        credentials = {'username': 'acct', 'password': 'bad'}
        for _ in range(8):
            response = client.post('/api/auth/login/', credentials, format='json')
            self.assertEqual(response.status_code, 400)
        credentials['password'] = self.password
        locked = client.post('/api/auth/login/', credentials, format='json')
        self.assertEqual(locked.status_code, 429)
        cache.clear()
        allowed = client.post('/api/auth/login/', credentials, format='json')
        self.assertEqual(allowed.status_code, 200)
