#!/usr/bin/env python3
"""KEFAI_HUB Sync Script — updates local docs/hub state and optionally syncs to Google Drive.

Usage:
  python scripts/sync_hub.py               # refresh KEFAI_STATE.json and run audit snapshot
  python scripts/sync_hub.py --push-drive  # also upload/update core files in Google Drive KEFAI_HUB
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HUB_DIR = ROOT / 'docs' / 'hub'

# Verified Google Drive Folder IDs under PROYECTOS ANTIGRAVITY/KEFAI_HUB
DRIVE_FOLDERS = {
    'KEFAI_HUB': '1k1nIZjsf5ZVP2Chco8P9op2Ll7xB4dTS',
    '00_CONTROL_CORE': '1HK2Y0FWeGNadmSUrViPtZlA3SdhFpldz',
    '01_ARCHITECTURE_AND_SCHEMAS': '1F2WqLYCDQold1rrxiRW18wURmf_-jBZk',
    '02_AUTOMATIONS_AND_PROMPTS': '1cjmEgkOc9bMa2RnRkrfJqHcPwpfuZYo1',
    '03_BACKUPS': '1H2E9-tgrKqQGuegYUdaTzuRRupARu8IF',
    'config_snapshots': '1TDYyS7mV5s6LeDkgzYisoZ_mr8w1aFDC',
    'db_schema_exports': '1RU2dE7j5SZMVuHXkKF9P-0TUJuWpieAY',
    '04_ASSETS_AND_BRAND': '1yQEy-5Ig_4iKottjXv1-33KfwEP5JYW6',
    'ios_pwa_icons': '1cMBvOiiFjit7BSGc6mBmWNUfeqrqIY7q',
    '05_AUDITS': '1HTCehZg9pCjwIDIHDXLQahY6fuyNl4bd',
    'audit_reports': '1-4N2Rw6M8-M_XnW3zmgUeHXNdqHbqr4x',
}


def _git_sha() -> str:
    proc = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=str(ROOT), capture_output=True, text=True)
    return proc.stdout.strip() if proc.returncode == 0 else 'unknown'


def _git_branch() -> str:
    proc = subprocess.run(['git', 'branch', '--show-current'], cwd=str(ROOT), capture_output=True, text=True)
    return proc.stdout.strip() if proc.returncode == 0 else 'main'


def build_state(audit_report: dict) -> dict:
    return {
        'project': 'KEFAI',
        'version': '2.0.0-jarvis',
        'synced_at': datetime.now(timezone.utc).isoformat(),
        'github': {
            'repo': 'ixnds/KEFAI',
            'url': 'https://github.com/ixnds/KEFAI',
            'branch': _git_branch(),
            'commit_sha': _git_sha(),
            'migrated_from': 'Sai1ss/KEFAI',
        },
        'railway': {
            'project_name': 'kefai',
            'project_id': 'b7aed589-8e6a-4251-98eb-e75a95cc4298',
            'environment': 'production',
            'environment_id': '218c8a60-3094-49ac-a9c3-16d76c66a865',
            'app_service_id': '11e0cb63-86e8-4520-9d77-6b52da21985e',
            'public_url': 'https://kefai-app-production.up.railway.app',
            'healthcheck_path': '/api/system/health/',
            'database_service': 'Postgres (PostgreSQL 18)',
        },
        'google_drive_hub': DRIVE_FOLDERS,
        'database_tables': [
            'workspace_app_workspacedocument',
            'workspace_app_workspacesnapshot',
            'workspace_app_quickaddtoken',
            'kefai_dynamic_sections',
            'kefai_dynamic_widgets',
            'kefai_assistant_memory',
            'kefai_automation_flows',
            'kefai_command_logs',
        ],
        'active_modules': [
            'visual-canvas-workspace',
            'cloud-snapshots-history',
            'pomodoro-focus-mode',
            'shopping-mode',
            'ios-quick-add-token',
            'jarvis-gemini-command-orchestrator',
            'dynamic-sections-widgets-crud',
            'one-button-automations',
            'continuous-audit-pipeline',
        ],
        'last_audit': audit_report,
    }


def _gdrive_upsert(local_path: Path, parent_id: str, remote_name: str | None = None) -> None:
    target_name = remote_name or local_path.name
    ls_proc = subprocess.run(
        ['gdrive', 'readonly', 'ls', parent_id, '--max', '100', '--json'],
        capture_output=True,
        text=True,
    )
    existing_id = None
    if ls_proc.returncode == 0 and ls_proc.stdout.strip():
        try:
            for item in json.loads(ls_proc.stdout):
                if item.get('name') == target_name:
                    existing_id = item.get('id')
                    break
        except json.JSONDecodeError:
            pass

    if existing_id:
        cmd = ['gdrive', 'mutate', 'update', existing_id, str(local_path)]
    else:
        cmd = ['gdrive', 'mutate', 'upload', str(local_path), '--parent', parent_id]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f'gdrive failed for {target_name}: {res.stderr.strip() or res.stdout.strip()}')
    print(f'[KEFAI_HUB] Synced {target_name} -> {parent_id}')
    time.sleep(0.35)


def main() -> int:
    parser = argparse.ArgumentParser(description='Sync KEFAI state and docs to KEFAI_HUB.')
    parser.add_argument('--push-drive', action='store_true', help='Upload core docs to Google Drive via gdrive CLI')
    args = parser.parse_args()

    sys.path.insert(0, str(ROOT / 'scripts'))
    import audit_kefai

    audit_report = audit_kefai.run_audit()
    state = build_state(audit_report)

    state_path = HUB_DIR / '00_CONTROL_CORE' / 'KEFAI_STATE.json'
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(state, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'Updated {state_path}')

    if args.push_drive:
        for fname in ('KEFAI_MASTER_CONTEXT.md', 'KEFAI_STATE.json', 'DECISIONS_ADR.md', 'CHANGELOG_SYNC.md'):
            fpath = HUB_DIR / '00_CONTROL_CORE' / fname
            if fpath.is_file():
                _gdrive_upsert(fpath, DRIVE_FOLDERS['00_CONTROL_CORE'])
        backlog = HUB_DIR / '05_AUDITS' / 'backlog_improvements.json'
        if backlog.is_file():
            _gdrive_upsert(backlog, DRIVE_FOLDERS['05_AUDITS'])

    return 0


if __name__ == '__main__':
    raise SystemExit(main())
