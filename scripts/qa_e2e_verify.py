#!/usr/bin/env python3
"""KEFAI QA Tester Agent — Automated End-to-End Verification Gate.

Enforces the KEFAI "zero half-working buttons" & 60fps fluidity contract:
1. Full Django backend test suite (including Session+CSRF Jarvis E2E & Password Reset).
2. Frontend production Vite build + strict main-chunk size budget (< 260 KB raw).
3. Static repository security/PWA/schema audit (scripts/audit_kefai.py == 100/100).
4. CSS 60fps performance & layout guardrails (no bottom FAB regression, no persistent blur).
5. Optional live Railway production smoke check (--live-url https://kefai-app-production.up.railway.app).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / 'backend'
FRONTEND_DIR = ROOT / 'frontend'
DIST_ASSETS = FRONTEND_DIR / 'dist' / 'assets'

MAX_MAIN_JS_BYTES = 260 * 1024  # 260 KB raw budget for fast mobile/desktop load
MAX_MAIN_CSS_BYTES = 210 * 1024  # 210 KB raw (~32 KB gzip) CSS budget


def _run(cmd: list[str], cwd: Path, label: str) -> tuple[bool, str]:
    proc = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True)
    combined = (proc.stdout + '\n' + proc.stderr).strip()
    if proc.returncode != 0:
        print(f'[FAIL] {label}')
        print(combined[-2000:])
        return False, combined
    print(f'[PASS] {label}')
    return True, combined


def check_backend_tests() -> bool:
    py = BACKEND_DIR / '.venv' / 'Scripts' / 'python.exe'
    if not py.exists():
        py = Path(sys.executable)
    ok, output = _run([str(py), 'manage.py', 'test', 'workspace_app', '-v', '1'], BACKEND_DIR, 'Django test suite (workspace_app)')
    if ok:
        m = re.search(r'Ran (\d+) tests?', output)
        if m:
            print(f'       -> {m.group(1)} backend tests passed (incl. Session+CSRF Jarvis E2E & Password Reset).')
    return ok


def check_frontend_build_and_budgets() -> bool:
    npm = 'npm.cmd' if os.name == 'nt' else 'npm'
    ok, _ = _run([npm, 'run', 'build'], FRONTEND_DIR, 'Frontend Vite production build')
    if not ok:
        return False

    index_js = sorted(DIST_ASSETS.glob('index-*.js'))
    index_css = sorted(DIST_ASSETS.glob('index-*.css'))
    cmd_js = sorted(DIST_ASSETS.glob('CommandPalette-*.js'))
    inb_js = sorted(DIST_ASSETS.glob('InBriefingView-*.js'))
    if not index_js or not index_css:
        print('[FAIL] Missing index-*.js or index-*.css in frontend/dist/assets')
        return False

    js_size = index_js[0].stat().st_size
    css_size = index_css[0].stat().st_size
    print(f'       -> Entry JS: {index_js[0].name} ({js_size / 1024:.1f} KB / budget {MAX_MAIN_JS_BYTES / 1024:.0f} KB)')
    print(f'       -> Entry CSS: {index_css[0].name} ({css_size / 1024:.1f} KB / budget {MAX_MAIN_CSS_BYTES / 1024:.0f} KB)')
    print(f'       -> Lazy CommandPalette chunk present: {bool(cmd_js)}')
    print(f'       -> Lazy InBriefingView chunk present: {bool(inb_js)}')

    if js_size > MAX_MAIN_JS_BYTES:
        print(f'[FAIL] Entry JS exceeded budget ({js_size} > {MAX_MAIN_JS_BYTES})')
        return False
    if css_size > MAX_MAIN_CSS_BYTES:
        print(f'[FAIL] Entry CSS exceeded budget ({css_size} > {MAX_MAIN_CSS_BYTES})')
        return False
    if not cmd_js:
        print('[FAIL] CommandPalette must remain code-split as a lazy chunk for fast initial load')
        return False
    if not inb_js:
        print('[FAIL] InBriefingView must remain code-split as a lazy chunk for fast initial load')
        return False

    print('[PASS] Bundle size & lazy-loading budgets')
    return True


def check_static_audit() -> bool:
    py = BACKEND_DIR / '.venv' / 'Scripts' / 'python.exe'
    if not py.exists():
        py = Path(sys.executable)
    ok, output = _run([str(py), 'scripts/audit_kefai.py'], ROOT, 'Static security/PWA/schema audit (audit_kefai.py)')
    if not ok:
        return False
    try:
        report = json.loads(output)
    except json.JSONDecodeError:
        print('[FAIL] audit_kefai.py did not return valid JSON')
        return False
    score = report.get('score', 0)
    print(f'       -> Audit score: {score}/100, findings: {len(report.get("findings", []))}')
    if score < 100:
        print('[FAIL] Audit score must be 100/100')
        return False
    return True


def check_ui_and_perf_guardrails() -> bool:
    jarvis_css = (FRONTEND_DIR / 'src' / 'styles' / 'jarvis.css').read_text(encoding='utf-8')
    smooth_css = (FRONTEND_DIR / 'src' / 'styles' / 'smooth-polish.css').read_text(encoding='utf-8')
    cmd_jsx = (FRONTEND_DIR / 'src' / 'components' / 'jarvis' / 'CommandPalette.jsx').read_text(encoding='utf-8')
    widget_jsx = (FRONTEND_DIR / 'src' / 'components' / 'jarvis' / 'DynamicWidgetCard.jsx').read_text(encoding='utf-8')

    issues = []
    if '.kefai-command-fab' in jarvis_css or 'kefai-command-fab' in cmd_jsx:
        issues.append('Floating bottom .kefai-command-fab must not exist (KEFAI Command belongs in TopBar + Portal).')
    if 'createPortal' not in cmd_jsx:
        issues.append('CommandPalette must mount via React createPortal into document.body.')
    if 'onToggleChecklist' not in widget_jsx:
        issues.append('DynamicWidgetCard checklist must persist toggles via onToggleChecklist.')
    if 'backdrop-filter: none' not in smooth_css:
        issues.append('smooth-polish.css must preserve backdrop-filter: none on persistent panels for 60fps fluidity.')
    # Visual button/typography geometry guardrails (Phase 8 QA gate)
    if 'palette-trigger-keys' not in smooth_css or 'display: inline-flex' not in smooth_css:
        issues.append('palette-trigger-keys must use inline-flex so Ctrl+K never stacks vertically.')
    if 'white-space: nowrap' not in jarvis_css:
        issues.append('kefai-cmd-tab must enforce white-space: nowrap to prevent uneven wrapping on mobile.')
    if '.settings-dialog' not in smooth_css or 'max-height:' not in smooth_css:
        issues.append('settings-dialog must constrain max-height inside 720px/844px viewports.')
    if '.month-select select' not in smooth_css:
        issues.append('month-select select must prevent 2-line wrapping on mobile.')

    # Phase 9 guardrails: KEISON rename, zero voice UI, calm sage non-orange default palette
    topbar_jsx = (FRONTEND_DIR / 'src' / 'components' / 'TopBar.jsx').read_text(encoding='utf-8')
    constants_js = (FRONTEND_DIR / 'src' / 'lib' / 'constants.js').read_text(encoding='utf-8')
    if 'Voz Live' in cmd_jsx or 'SpeechRecognition' in cmd_jsx:
        issues.append('CommandPalette (KEISON) must not contain voice task UI (Voz Live / SpeechRecognition).')
    if 'KEFAI Jarvis' in cmd_jsx or 'KEISON' not in topbar_jsx:
        issues.append('Assistant must be branded as KEISON in TopBar and CommandPalette.')
    if "name: 'KEFAI', primary: '#e63950'" not in constants_js:
        issues.append('Default KEFAI theme must use the flagship Crimson Ink dark palette (#e63950 / #111113).')

    # Phase 10 guardrails: Brief-first home, tactile Pinboard with pushpins, zero gradient blobs
    app_jsx = (FRONTEND_DIR / 'src' / 'App.jsx').read_text(encoding='utf-8')
    canvas_jsx = (FRONTEND_DIR / 'src' / 'components' / 'Canvas.jsx').read_text(encoding='utf-8')
    card_jsx = (FRONTEND_DIR / 'src' / 'components' / 'SectionCard.jsx').read_text(encoding='utf-8')
    inb_css = (FRONTEND_DIR / 'src' / 'styles' / 'inbriefing.css').read_text(encoding='utf-8')
    if 'useState(true)' not in app_jsx or 'const [inBriefingOpen, setInBriefingOpen] = useState(true)' not in app_jsx:
        issues.append('App.jsx must default inBriefingOpen to true so Brief is the central home view.')
    if 'card-pin' not in card_jsx or 'is-pinboard' not in canvas_jsx:
        issues.append('Workspace must render the tactile Pinboard Table (is-pinboard) with pushpins (card-pin).')
    if 'radial-gradient(' in inb_css:
        issues.append('inbriefing.css must not contain radial-gradient color blobs (use flat matte + grain).')

    # Phase 13 guardrails: Multi-user isolation & crash-proof ViewErrorBoundary
    inb_data_js = (FRONTEND_DIR / 'src' / 'lib' / 'inbriefingData.js').read_text(encoding='utf-8')
    connectors_py = (BACKEND_DIR / 'workspace_app' / 'connectors.py').read_text(encoding='utf-8')
    if 'isOwnerAccount' not in inb_data_js or 'createPersonalBriefing' not in inb_data_js:
        issues.append('inbriefingData.js must gate owner defaults via isOwnerAccount and provide createPersonalBriefing.')
    if 'ViewErrorBoundary' not in app_jsx:
        issues.append('App.jsx must wrap lazy views in ViewErrorBoundary to prevent blank screens on mobile.')
    if '_is_env_fallback_owner' not in connectors_py:
        issues.append('connectors.py must gate server env fallbacks via _is_env_fallback_owner.')

    if issues:
        print('[FAIL] UI / 60fps performance guardrails:')
        for item in issues:
            print(f'       - {item}')
        return False
    print('[PASS] UI layout, persistence & 60fps performance guardrails')
    return True


def _http_get(url: str, timeout: int = 15) -> tuple[int, bytes]:
    req = urllib.request.Request(url, headers={'User-Agent': 'KEFAI-QA-Tester/2.4'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def _http_post_json(url: str, payload: dict, timeout: int = 15) -> tuple[int, bytes]:
    data = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(
        url,
        data=data,
        method='POST',
        headers={'Content-Type': 'application/json', 'User-Agent': 'KEFAI-QA-Tester/2.4'},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def check_live_deployment(live_url: str) -> bool:
    base = live_url.rstrip('/')
    print(f'[INFO] Running live Railway QA smoke checks against {base} ...')

    # 1. Health endpoint
    code, body = _http_get(f'{base}/api/system/health')
    if code != 200:
        print(f'[FAIL] GET /api/system/health returned {code}')
        return False
    health = json.loads(body.decode('utf-8'))
    if health.get('status') != 'ok' or not health.get('database', {}).get('ok'):
        print(f'[FAIL] Unhealthy /api/system/health payload: {health}')
        return False
    print(f'[PASS] Live healthcheck OK (version={health.get("version")}, db={health["database"]["engine"]})')

    # 2. Index HTML + hashed JS/CSS assets
    code, html_bytes = _http_get(f'{base}/')
    if code != 200:
        print(f'[FAIL] GET / returned {code}')
        return False
    html = html_bytes.decode('utf-8', errors='replace')
    assets = re.findall(r'(?:src|href)="(/assets/[^"]+)"', html)
    if not assets:
        print('[FAIL] No /assets/* references found in live index.html')
        return False
    for asset_path in assets:
        acode, _ = _http_get(f'{base}{asset_path}')
        if acode != 200:
            print(f'[FAIL] Live asset {asset_path} returned {acode}')
            return False
    print(f'[PASS] Live index.html and {len(assets)} hashed asset(s) returned 200 OK')

    # 3. PWA icons & manifest
    for pwa_path in ('/apple-touch-icon.png', '/icon-192.png', '/manifest.webmanifest'):
        pcode, _ = _http_get(f'{base}{pwa_path}')
        if pcode != 200:
            print(f'[FAIL] Live PWA asset {pwa_path} returned {pcode}')
            return False
    print('[PASS] Live PWA icons & manifest returned 200 OK')

    # 4. Security check: unauthenticated mutable/private endpoints must reject with 401
    ucode, _ = _http_post_json(f'{base}/api/assistant/command', {'input': 'estado'})
    if ucode != 401:
        print(f'[FAIL] Unauthenticated POST /api/assistant/command returned {ucode} (expected 401)')
        return False
    icode, _ = _http_get(f'{base}/api/inbriefing')
    if icode != 401:
        print(f'[FAIL] Unauthenticated GET /api/inbriefing returned {icode} (expected 401)')
        return False
    print('[PASS] Live auth guards verified (Jarvis POST -> 401, inBriefing GET -> 401)')
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description='KEFAI QA Tester Verification Gate')
    parser.add_argument('--live-url', default='', help='Optional live Railway URL for post-deploy smoke checks')
    parser.add_argument('--live-only', action='store_true', help='Run only live smoke checks')
    args = parser.parse_args()

    checks: list[bool] = []
    if not args.live_only:
        checks.append(check_backend_tests())
        checks.append(check_frontend_build_and_budgets())
        checks.append(check_static_audit())
        checks.append(check_ui_and_perf_guardrails())
    if args.live_url:
        checks.append(check_live_deployment(args.live_url))

    if all(checks):
        print('\n=== KEFAI QA TESTER: ALL CHECKS PASSED (100%) ===')
        return 0
    print('\n=== KEFAI QA TESTER: FAILED ===')
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
