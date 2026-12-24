# KEFAI — Changelog Sync (GitHub <-> KEFAI_HUB)

## 2026-12-24 — v2.0.0-jarvis (Transformación Jarvis + Migración GitHub/Railway + KEFAI_HUB)
- **GitHub:** Clonado completo de `Sai1ss/KEFAI` (`9de1142`, 36 commits) y creación de repositorio privado independiente `https://github.com/ixnds/KEFAI` configurado como `origin`.
- **Railway:** Creado proyecto `kefai` (`b7aed589-8e6a-4251-98eb-e75a95cc4298`), desplegado PostgreSQL 18 (`Online`), creado servicio `kefai-app` (`11e0cb63-86e8-4520-9d77-6b52da21985e`) con dominio `https://kefai-app-production.up.railway.app` y variables base (`DATABASE_URL`, `DEBUG=0`, `GEMINI_MODEL=gemini-4-hydrogen`, `DJANGO_ALLOWED_HOSTS`, `ALLOWED_ORIGINS`).
- **Backend Jarvis:** Agregados modelos `DynamicSection`, `DynamicWidget`, `AssistantMemory`, `AutomationFlow` y `CommandLog` (migración `0005_jarvis_dynamic_os`), motor `jarvis.py` con `google-genai` Interactions API + Pydantic + allowlist + confirmación destructiva, autenticación dual (`auth_helpers.py`) y endpoints `/api/assistant/command`, `/api/assistant/memory`, `/api/sections`, `/api/automations/run`, `/api/system/health` y `/api/system/audit`.
- **Frontend One-Button UX:** Implementado botón flotante y panel `KEFAI Command` (`CommandPalette.jsx` + `jarvis.css`) con dictado por voz, acciones de un toque, confirmación destructiva y vista en vivo de secciones dinámicas.
- **PWA & Logo Real iOS:** Generados `favicon.ico`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` a partir del logo oficial KEFAI, verificado `apple-touch-icon.png` (180×180 RGB sólido), actualizado `manifest.webmanifest` (`name: "KEFAI"`) y meta tags Apple + `og:image`.
- **CI/CD & Auditoría:** Añadidos `.github/workflows/ci_verify.yml`, `.github/workflows/audit_and_sync.yml`, `scripts/audit_kefai.py`, `scripts/sync_hub.py`, actualizado `railway.json` (`/api/system/health/`) y `.env.example`.
- **Verificación:** `33/33` tests Django OK · `vite build` + Workbox PWA OK · `scripts/audit_kefai.py` score `100/100`.
- **Google Drive:** Creado y sincronizado `PROYECTOS ANTIGRAVITY/KEFAI_HUB` (`1k1nIZjsf5ZVP2Chco8P9op2Ll7xB4dTS`).
