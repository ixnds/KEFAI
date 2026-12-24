# KEFAI — Master Context (Single Source of Truth)

**Última actualización:** 2026-12-24  
**Versión:** `2.0.0-jarvis`  
**Repositorio GitHub activo:** `https://github.com/ixnds/KEFAI` (privado, migrado standalone desde `Sai1ss/KEFAI`)  
**Producción nueva (Railway):** `https://kefai-app-production.up.railway.app`  
**Railway Project ID:** `b7aed589-8e6a-4251-98eb-e75a95cc4298` (`kefai` / `production`)  
**Producción legacy (a reemplazar):** `https://kefai-task.up.railway.app` (`surprising-strength`, conectada al antiguo `Sai1ss/KEFAI`)  
**Google Drive Hub:** `PROYECTOS ANTIGRAVITY/KEFAI_HUB` (`1k1nIZjsf5ZVP2Chco8P9op2Ll7xB4dTS`)

---

## 1. Stack Tecnológico Verificado

- **Backend / API:** Python 3.12 · Django 5.2 · Django REST Framework 3.16 · Gunicorn · WhiteNoise
- **Base de Datos:** PostgreSQL 18 en Railway (`Postgres` online, SSL, volumen persistente) · SQLite en desarrollo local
- **Motor IA (Jarvis):** Google GenAI SDK (`google-genai >= 3.8.0`, Interactions API) · Modelo por defecto: `gemini-4-hydrogen` · Validación estricta con Pydantic v2 (`pydantic >= 2.10`) · Fallback determinista local si falta `GEMINI_API_KEY`
- **Frontend / PWA:** React 18 · Vite 5 · Tailwind CSS 3 · `lucide` · `vite-plugin-pwa` (Workbox `autoUpdate`)
- **Despliegue:** Multi-stage Docker (`Dockerfile.api` + `railway.json`) donde Django + WhiteNoise sirven tanto `/api/*` como `frontend/dist` bajo un único dominio HTTPS

---

## 2. Arquitectura y Mapa de Componentes

### Backend (`backend/workspace_app/`)
- `models.py`:
  - **Core existente (preservado):** `WorkspaceDocument` (lienzo JSON por usuario con control optimista de revisiones), `WorkspaceSnapshot` (historial automático en la nube), `QuickAddToken` (claves SHA-256 `kefai_*` para Atajos de iOS), más modelos legacy `Workspace`, `Section`, `Tag`, `Task`.
  - **Capa Jarvis (`0005_jarvis_dynamic_os`):**
    - `DynamicSection` (`kefai_dynamic_sections`): secciones schema-driven (`slug`, `title`, `icon`, `layout_json`, `sort_order`, `is_enabled`, `metadata_json`)
    - `DynamicWidget` (`kefai_dynamic_widgets`): widgets modulares (`type`, `config_json`, `data_source_config`, `refresh_policy`)
    - `AssistantMemory` (`kefai_assistant_memory`): memoria persistente por categoría/clave con nivel de confianza
    - `AutomationFlow` (`kefai_automation_flows`): pipelines JSON de 1 botón (`daily-briefing`, `sync-context`, `quick-inbox-section`)
    - `CommandLog` (`kefai_command_logs`): bitácora auditada de comandos, herramientas ejecutadas y latencia (cero secretos)
- `auth_helpers.py`: autenticación dual segura (sesión Django + CSRF para PWA, o `Authorization: Bearer` / `X-KEFAI-Token` con `QuickAddToken` o `KEFAI_ACTION_TOKEN` vía comparación en tiempo constante) + rate limiting.
- `jarvis.py`: orquestador Gemini Interactions API con allowlist de 8 herramientas (`create_section`, `update_section`, `delete_section`, `upsert_widget`, `save_memory`, `trigger_automation`, `get_project_status`, `add_workspace_task`), guardián de confirmación explícita / dry-run para acciones destructivas, reintentos exponenciales y timeouts acotados.
- `jarvis_views.py` + `views.py`: endpoints REST de KEFAI clásico y Jarvis.

### Frontend (`frontend/src/`)
- `App.jsx`: lienzo visual interactivo, Sidebar, Inspector, Pomodoro, ShoppingMode, Settings (`QuickAddShortcut`, `CloudHistory`, `AccountSection`).
- `components/jarvis/CommandPalette.jsx` + `styles/jarvis.css`: botón flotante **KEFAI Command** (`⌘J` / `Ctrl+J`) accesible desde cualquier vista con entrada de texto, dictado por voz (Web Speech API), acciones rápidas de un toque, confirmación interactiva para acciones destructivas y listado vivo de secciones dinámicas.
- `public/`: logo real KEFAI (`brand/kefai-mark.svg`, `kefai-horizontal.svg`, `kefai-wordmark.svg`) y set completo de iconos PWA/iOS (`apple-touch-icon.png` 180×180 RGB sólido, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `favicon.ico`, `favicon-32x32.png`).

---

## 3. Endpoints Principales

| Método | Ruta | Auth | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/system/health` (y `/api/health/`) | Público | Estado de app, DB, modelo Gemini y versión (healthcheck Railway/CI) |
| `POST` | `/api/system/audit` | Sesión / Bearer | Auditoría de conectividad DB, esquemas, errores recientes y score |
| `POST` / `GET` | `/api/assistant/command` | Sesión / Bearer | Ejecutar orden natural en Jarvis / consultar historial de comandos |
| `GET` / `POST` | `/api/assistant/memory` | Sesión / Bearer | Consultar o guardar memoria estructurada del asistente |
| `GET` / `POST` | `/api/sections` | Sesión / Bearer | Listar o crear secciones dinámicas (JSON schema-driven) |
| `GET` / `PATCH` / `DELETE` | `/api/sections/<id_or_slug>` | Sesión / Bearer | Detalle, edición o eliminación con confirmación explícita (`confirm=true`) |
| `POST` | `/api/sections/<id_or_slug>/widgets` | Sesión / Bearer | Crear/actualizar widget modular dentro de una sección |
| `GET` | `/api/automations` | Sesión / Bearer | Listar flujos de automatización de un botón |
| `POST` | `/api/automations/run` | Sesión / Bearer | Disparar un flujo por `slug` con un toque |
| `GET` / `PUT` | `/api/workspace/` | Sesión + CSRF | Sincronización de documento visual con control optimista de revisiones |
| `POST` / `GET` | `/api/quick/tasks/` | Bearer (`kefai_*`) | Captura rápida clásica desde Atajos de iPhone |

---

## 4. Estado de Deploy & Próximos Pasos Inmediatos

1. **Push del repositorio duplicado** (`ixnds/KEFAI`) desde el terminal local con credenciales de `ixnds` (`git push -u origin main`).
2. **Conectar `kefai-app` en Railway** (`b7aed589-8e6a-4251-98eb-e75a95cc4298`) al repo `ixnds/KEFAI` (rama `main`) y cargar las 3 variables secretas en Railway Variables: `DJANGO_SECRET_KEY`, `GEMINI_API_KEY`, `KEFAI_ACTION_TOKEN` (más `KEFAI_ACTION_USER` opcional).
3. **Verificación smoke check** en `https://kefai-app-production.up.railway.app/api/system/health` y configuración del Atajo de iOS siguiendo `02_AUTOMATIONS_AND_PROMPTS/ios_shortcuts_spec.md`.
