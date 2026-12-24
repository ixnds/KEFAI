---
name: kefai-release-and-hub-protocol
description: >-
  Mandatory release, backup, rollback-branching, and Google Drive KEFAI_HUB
  synchronization workflow for every update to the KEFAI project. Activate
  proactively whenever modifying KEFAI code, deploying updates to Railway,
  backing up configs/schemas, or updating KEFAI documentation and Drive records.
---

# KEFAI — Release, Rollback, Backup & Google Drive Hub Protocol

Aplica siempre este protocolo completo cada vez que implementes una nueva fase, mejora, corrección o despliegue en **KEFAI**. Trabaja en conjunto con la skill `google-drive-structure`.

## 1. Identificadores Oficiales del Ecosistema KEFAI
- **Workspace local:** `c:\Users\tomas\OneDrive\Desktop\IA PROJECTS\KEFAI`
- **GitHub activo (standalone):** `ixnds/KEFAI` (`https://github.com/ixnds/KEFAI`, rama de producción `main`)
- **Railway:** Proyecto `kefai` (`b7aed589-8e6a-4251-98eb-e75a95cc4298`), entorno `production` (`218c8a60-3094-49ac-a9c3-16d76c66a865`), servicio `kefai-app` (`11e0cb63-86e8-4520-9d77-6b52da21985e`), base `Postgres` (`1c4aeb63-20b7-4fbf-8be4-91c59b894fab`)
- **Producción:** `https://kefai-app-production.up.railway.app` (healthcheck `/api/system/health`)
- **Google Drive Hub:** `PROYECTOS ANTIGRAVITY/KEFAI_HUB` (`1k1nIZjsf5ZVP2Chco8P9op2Ll7xB4dTS`)
  - `00_CONTROL_CORE`: `1HK2Y0FWeGNadmSUrViPtZlA3SdhFpldz`
  - `01_ARCHITECTURE_AND_SCHEMAS`: `1F2WqLYCDQold1rrxiRW18wURmf_-jBZk`
  - `02_AUTOMATIONS_AND_PROMPTS`: `1cjmEgkOc9bMa2RnRkrfJqHcPwpfuZYo1`
  - `03_BACKUPS/config_snapshots`: `1TDYyS7mV5s6LeDkgzYisoZ_mr8w1aFDC`
  - `03_BACKUPS/db_schema_exports`: `1RU2dE7j5SZMVuHXkKF9P-0TUJuWpieAY`
  - `04_ASSETS_AND_BRAND`: `1yQEy-5Ig_4iKottjXv1-33KfwEP5JYW6` (`ios_pwa_icons`: `1cMBvOiiFjit7BSGc6mBmWNUfeqrqIY7q`)
  - `05_AUDITS`: `1HTCehZg9pCjwIDIHDXLQahY6fuyNl4bd` (`audit_reports`: `1-4N2Rw6M8-M_XnW3zmgUeHXNdqHbqr4x`)
  - `06_SKILLS_AND_AGENTS`: `1tXe6WTx7X73Ti3dU04FHrNo6IaGKlySw` *(espejo oficial de todas las skills para colaboración multi-IA)*
- **Planilla global multi-IA:** `00_Progreso_y_Cambios_IA` (`1UbZeuLq_LTBf0H_HbGfQQ42Ip65zjl2pT-bNeYxotH8`)

---

## 2. Reglas Obligatorias Antes de Cada Release

1. **Verificación previa (Cero regresiones + Agente QA `kefai-qa-tester`):**
   - Ejecutar la puerta QA completa: `.\backend\.venv\Scripts\python.exe scripts\qa_e2e_verify.py` (valida 100% tests Django incl. Session+CSRF E2E, Vite build, presupuesto de bundle `<260 KB`, auditoría `100/100` y guardrails 60fps/UI).
   - Generar reporte de auditoría fechado: `backend\.venv\Scripts\python.exe scripts\audit_kefai.py --out docs\hub\05_AUDITS\audit_reports\YYYY-MM-DD_<slug>-audit.json` (`score >= 95`, `no_tracked_env: true`, `migrations_clean: true`).

2. **Ramas de Fase y Tags de Rollback (GitHub + Local):**
   - Toda fase/actualización nueva debe congelar una rama **`phase/<N>-<slug>`** y un tag inmutable **`v<major>.<minor>.<patch>-<slug>`** apuntando al commit exacto desplegado en `main`.
   - Actualizar siempre `docs/hub/00_CONTROL_CORE/ROLLBACK_AND_BRANCHING.md` con la nueva fila de fase.
   - Si el push por `git` interactivo no tiene credenciales en terminal no interactiva, usar `gh api` (Git Data API de `ixnds/KEFAI`) para crear el commit en `main`, la rama `phase/<N>-<slug>` y el tag `v*` sin imprimir ni manipular tokens.

3. **Respaldos Automáticos en Google Drive (`KEFAI_HUB/03_BACKUPS` y `05_AUDITS`):**
   - Subir con prefijo de fecha ISO (`YYYY-MM-DD_...`, siguiendo `google-drive-structure`):
     - Snapshot de configuración si cambió (`railway.json`, `vite.config.js`, `.env.example` — **cero secretos**).
     - Export SQL de migraciones nuevas (`manage.py sqlmigrate workspace_app <num>`) en `03_BACKUPS/db_schema_exports/`.
     - Reporte de auditoría JSON en `05_AUDITS/audit_reports/`.

4. **Sincronización Multi-IA (`KEFAI_HUB/00_CONTROL_CORE`, `06_SKILLS_AND_AGENTS` + `00_Progreso_y_Cambios_IA`):**
   - Actualizar y subir/reemplazar (`gdrive mutate update`) en `00_CONTROL_CORE`: `KEFAI_STATE.json`, `CHANGELOG_SYNC.md`, `ROLLBACK_AND_BRANCHING.md` (y `KEFAI_MASTER_CONTEXT.md` si cambió la arquitectura).
   - Si se creó o actualizó cualquier skill de KEFAI/Drive (`kefai-release-and-hub-protocol`, `kefai-qa-tester`, `google-drive-structure`), espejarla en `docs/hub/06_SKILLS_AND_AGENTS/` y subirla/actualizarla en Google Drive `KEFAI_HUB/06_SKILLS_AND_AGENTS/` para que cualquier otra IA pueda incorporarla.
   - Actualizar `05_AUDITS/backlog_improvements.json` marcando mejoras completadas y añadiendo nuevas oportunidades detectadas.
   - Agregar fila de changelog en `00_Progreso_y_Cambios_IA` (`01_CHANGELOG`) y actualizar estado de `PRJ-002 KEFAI` en `00_ESTADO_ACTUAL_IA`.
   - **Regla de Oro de Seguridad:** NUNCA borrar archivos en Drive (`trash`/`empty-trash`) ni subir `.env`, API keys, contraseñas o tokens.

5. **Verificación Post-Despliegue en Railway:**
   - Esperar a observar estado **`SUCCESS`** del deployment del nuevo commit SHA en `list-deployments`.
   - Ejecutar smoke test QA en vivo: `.\backend\.venv\Scripts\python.exe scripts\qa_e2e_verify.py --live-only --live-url https://kefai-app-production.up.railway.app` (verifica `/api/system/health`, `/`, assets JS/CSS hasheados, iconos PWA y bloqueo `401` sin auth).
