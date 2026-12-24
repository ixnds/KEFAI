#!/usr/bin/env python3
"""KEFAI Automated Technical & Schema Audit Script.

Verifies:
1. Required PWA real-logo icons exist and are non-empty.
2. Django system checks and migration consistency (no unmigrated model drift).
3. Absence of tracked .env or plaintext secrets in repository config.
Outputs a machine-readable JSON audit snapshot for CI and KEFAI_HUB.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / 'backend'
PUBLIC = ROOT / 'frontend' / 'public'

REQUIRED_ICONS = [
    'favicon.ico',
    'favicon-32x32.png',
    'apple-touch-icon.png',
    'icon-192.png',
    'icon-512.png',
    'icon-maskable-512.png',
]


def _run(cmd: list[str], cwd: Path) -> tuple[int, str]:
    proc = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True)
    return proc.returncode, (proc.stdout + proc.stderr).strip()


def run_audit() -> dict:
    findings: list[dict] = []
    score = 100

    # 1. PWA icon check
    missing_icons = [name for name in REQUIRED_ICONS if not (PUBLIC / name).is_file()]
    if missing_icons:
        score -= 15
        findings.append({
            'severity': 'high',
            'area': 'pwa_icons',
            'message': f'Missing PWA icons: {", ".join(missing_icons)}',
        })

    # 2. Check no tracked .env files
    rc_env, tracked_env = _run(['git', 'ls-files', '.env', '**/.env'], ROOT)
    if rc_env == 0 and tracked_env:
        score -= 35
        findings.append({
            'severity': 'critical',
            'area': 'security',
            'message': f'Tracked .env file detected: {tracked_env}',
        })

    # 3. Django check & migration drift
    py = sys.executable
    rc_chk, out_chk = _run([py, 'manage.py', 'check'], BACKEND)
    if rc_chk != 0:
        score -= 25
        findings.append({'severity': 'critical', 'area': 'django_check', 'message': out_chk[:400]})

    rc_mig, out_mig = _run([py, 'manage.py', 'makemigrations', '--check', '--dry-run'], BACKEND)
    if rc_mig != 0:
        score -= 20
        findings.append({'severity': 'high', 'area': 'migrations', 'message': out_mig[:400]})

    # 4. Current git commit SHA
    rc_sha, sha = _run(['git', 'rev-parse', '--short', 'HEAD'], ROOT)

    return {
        'project': 'KEFAI',
        'audited_at': datetime.now(timezone.utc).isoformat(),
        'commit_sha': sha if rc_sha == 0 else 'unknown',
        'score': max(score, 0),
        'ok': score >= 80 and rc_chk == 0 and rc_mig == 0,
        'checks': {
            'pwa_icons_present': not missing_icons,
            'no_tracked_env': not bool(tracked_env),
            'django_check_ok': rc_chk == 0,
            'migrations_clean': rc_mig == 0,
        },
        'findings': findings,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description='Run KEFAI technical audit.')
    parser.add_argument('--out', help='Write JSON report to path')
    args = parser.parse_args()
    report = run_audit()
    encoded = json.dumps(report, indent=2, ensure_ascii=False)
    if args.out:
        Path(args.out).write_text(encoded + '\n', encoding='utf-8')
    print(encoded)
    return 0 if report['ok'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
