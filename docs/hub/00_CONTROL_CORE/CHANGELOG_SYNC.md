# KEFAI — Changelog Sync (GitHub <-> KEFAI_HUB)

## 2026-12-31 — v3.4.0-multi-user-onboarding (Fase 13: Aislamiento Total Multi-Usuario, Brief Editable y Onboarding 1 Toque)
- **Cero fugas de datos privados del propietario a otros usuarios:**
  - `inbriefingData.js`, `InBriefingView.jsx`, `CommandPalette.jsx`, `keisonSync.js`, `Canvas.jsx` y `TopBar.jsx`: todos los presets personales de Tomás (`KAB Organization`, `Southgate HBC`, `White Dog`, `Antigravity`, links de Google Drive y `kaborganization1@gmail.com`) quedan restringidos exclusivamente a `isOwnerAccount(account)` y las claves de `localStorage` se aíslan por `account.id`.
  - `backend/workspace_app/connectors.py`: nuevo guardrail `_is_env_fallback_owner(user)` para que ningún otro usuario herede jamás credenciales globales de entorno (`GMAIL_IMAP_USER` / `GOOGLE_OAUTH_REFRESH_TOKEN`) del propietario.
  - `backend/workspace_app/jarvis.py`: prompt del sistema y mensajes de ayuda neutralizados para uso multi-usuario.
- **Experiencia útil desde el minuto 1 para nuevos usuarios (como Tony en Android):**
  - Brief diario personal (`Mi Brief Diario`) con saludo con su nombre, fecha real, **Top 3 editable inline** persistido en PostgreSQL, resumen vivo de su espacio, gestión de **Mis Proyectos & Metas**, acceso 1 toque a **Conectores** privados y **Registro de Horas / Timesheet PDF** personalizable (nombre, empresa y correo propios).
  - **Botón 1 toque «Crear tablero inicial»** tanto en Brief como en Tablero vacío (móvil y escritorio) y **`ViewErrorBoundary`** alrededor de vistas lazy para prevenir pantallas en blanco tras actualizaciones PWA.
- **QA:** `46/46` tests Django en verde (incl. `MultiUserIsolationTests`) · Entry JS `237.9 KB` (`<260 KB`) · Entry CSS `202.3 KB` (`<210 KB`) · Auditoría `100/100` (`0` hallazgos) · Guardrails Fase 13 en `scripts/qa_e2e_verify.py`.

## 2026-12-31 — v3.3.0-smart-shortcuts-nlp (Fase 12: Comandos Útiles para Atajos iOS & Siri)
- **Abrir KEFAI o una categoría automáticamente (`open_kefai` + `openUrl` + `?section=`):** Decir «Muéstrame KEFAI», «Abre KEFAI» o «Abre Whitedog» ya nunca crea tareas basura en «Bandeja de entrada»; devuelve `openApp: true` y `openUrl` (con deep-link `?section=<id>` que además cambia automáticamente de `Brief` a `Tablero` en `App.jsx`).
- **Coincidencia inteligente de categorías (`quick_add.py`):** Tolerante a tildes, mayúsculas y espacios (`"white dog"` → `"Whitedog"`, `"categoria 2"` → `"Categoría 2"`), entendiendo formas naturales como `"agrega X a Whitedog mañana"`, `"en Whitedog pon X"` y `"Whitedog: X"`.
- **Nuevas herramientas útiles en el día a día (`jarvis.py`):**
  - `list_workspace_tasks`: consulta «¿Qué tengo pendiente?» o «¿Qué hay en Whitedog?» sin crear ninguna sección.
  - `complete_workspace_task`: marca tareas como completadas por texto/atajo («Completa llamar a Juan»).
- **QA:** `45/45` tests Django en verde + auditoría `100/100`.

## 2026-12-31 — v3.2.0-crimson-ink-brand (Fase 11: Identidad Editorial Crimson Ink — Carbón Mate + Carmesí)
- **Identidad de marca insignia (`Nothing OS / Leica / Swiss Editorial`):**
  - Predeterminado oscuro **`KEFAI`**: **Crimson Ink `#e63950`** + Titanio `#8c95a6` + Latón `#d49b4b` sobre **Carbón Mate `#111113`** (`data-scheme="dark"` desde `index.html` y `useAppearance.js`).
  - Alternativa clara **`KEFAI Claro`**: **Carmesí Tinta `#c8233c`** sobre papel algodón **`#f6f4f0`**. Añadido también preset **`Cobalto`** (`#254edb`).
  - **`THEME_REVISION = 4`** en `constants.js`/`storage.js`: migra automáticamente cualquier cuenta/navegador en temas predeterminados antiguos (naranja, salvia o `Noche` heredado) a **Crimson Ink Oscuro**.
- **Brand SVGs & Iconos PWA / iPhone recoloreados:**
  - Actualizados `kefai-mark.svg`, `kefai-wordmark.svg`, `kefai.svg` y regenerados `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `pwa-*.png`, `favicon-32x32.png` y `favicon.ico` a **Carbón Mate `#111113` + Carmesí `#E63950`** con anti-aliasing limpio.
- **`inBriefing`, `KEISON` y polish móvil:**
  - Actualizados `inbriefing.css`, `InBriefingView.jsx`, `jarvis.css`, `keisonSync.js`, `CommandPalette.jsx` y `celebrate.js` a **Crimson Ink / Titanio / Latón** con texto blanco de alto contraste en botones activos.
  - Corregido el overflow de la flecha `▼` del `<select>` mensual en la barra compacta móvil (`390 px`).
- **QA:** `43/43` tests Django OK · Entry JS `235.2 KB` (`<260 KB`) · Entry CSS `202.3 KB` (`<210 KB`) · Auditoría `100/100` (`0` hallazgos) · Guardrail Crimson Ink en `scripts/qa_e2e_verify.py`.

## 2026-12-31 — v3.1.0-brief-pinboard-tech (Fase 10: Brief Central, Tabla con Secciones y Pinchos & Estética Plana Granulada)
- **Brief como inicio central (`App.jsx`, `TopBar.jsx`):**
  - `inBriefingOpen` inicia ahora en `true`: al abrir KEFAI (PC e iPhone) entra directo al **Brief diario + Turnos KAB** sin barras innecesarias.
  - Nuevo switcher segmentado en `TopBar`: **`Brief | Tablero`** (y en la barra inferior móvil de 5 pestañas: **`Brief`** ahora es tab #1 y **`Tablero`** tab #2).
  - En `Brief`, el TopBar oculta los controles exclusivos del lienzo y añade acceso directo a `Personalizar`.
- **Workspace rediseñado como Tabla con Secciones y Pinchos (`Canvas.jsx`, `SectionCard.jsx`, `smooth-polish.css`):**
  - Nuevo modo predeterminado en escritorio **`pinboard` (`Tabla de Secciones`)** con grilla estructurada de **Mis Secciones** a la izquierda y carril exclusivo **`KEISON · Automático`** (con botón directo `Sincronizar cuadros KEISON` y punto de telemetría vivo) a la derecha.
  - Cada tarjeta raíz incorpora un **pincho táctil 3D (`.card-pin`)**, ligera inclinación orgánica que se endereza al pasar el cursor, marcas de registro arquitectónicas `+` y toggle 1 clic **`Tablero | Lienzo libre`** (el lienzo infinito sigue 100% disponible).
- **Sistema gráfico plano creativo-tecnológico (cero degradados de color):**
  - Eliminados degradados radiales y auroras en `palette.css`, `performance.css`, `brand.css`, `jarvis.css`, `inbriefing.css` e `index.html`.
  - Sustituidos por superficies mate sólidas, **textura de granulado mineral SVG estática (`0 ms/frame`)**, matriz de puntos técnica de dibujo (`22px × 22px`) y micro-animaciones fluidas (`kefai-view-in`, `kefai-pin-drop`, `kefai-live-pulse`).
- **QA:** `43/43` tests Django OK · Entry JS `235.2 KB` (`<260 KB`) · Entry CSS `202.1 KB` (`<210 KB`) · Chunks lazy intactos · Auditoría `100/100` · Guardrails Fase 10 en `scripts/qa_e2e_verify.py`.

## 2026-12-31 — v3.0.0-keison-comfy (Fase 9: KEISON OS, Cuadros Automáticos Separados, Radar Antigravity & Paleta Salvia Calm-Tech)
- **Renombre `Jarvis` → `KEISON` y eliminación total de tareas por voz:**
  - Actualizado en `TopBar`, barra compacta móvil, `CommandPalette`, `ConnectorsHub` y mensajes de backend (`jarvis.py`, `connectors.py`, `password_reset.py`).
  - Retirado `Voz Live`, `SpeechRecognition`, `speechSynthesis`, `createVoiceSession` y tarjeta `Gemini 4 Live Voice` (manteniendo endpoints `/api/assistant/*` compatibles con la suite de 43 tests Django).
  - Nueva pestaña **`Proyectos` (Radar Antigravity)** con estado, último paso completado, siguiente acción, botón `+ Al lienzo (KEISON)` y registro rápido de nuevos proyectos.
  - Nuevas **Acciones inteligentes de lienzo** en pestaña `Centro` (100% funcionales en local y nube): **Sincronizar cuadros KEISON**, **Triage inteligente hoy** y **Separar y ordenar lienzo**.
- **Carril automático KEISON estrictamente separado ("que no se mezclen"):**
  - Nuevo motor puro `keisonSync.js` con campos preservados `origin: 'keison'`, `keisonKey` y `keisonItemKey` en `document.js`/`storage.js`.
  - Sincronización idempotente de 3 cuadros (`Pendientes de Hoy`, `Proyectos Antigravity`, `KAB & Leads White Dog`) que preserva tareas manuales y checks completados.
  - `layout.js` (`computeArrangement`), `Canvas.jsx` (`resolveLayout` + banner `Zona KEISON · Automático` + divisor móvil), `Sidebar.jsx` y `SectionCard.jsx` (badge `KEISON`) garantizan separación visual y espacial permanente entre cuadros del usuario (izquierda) y cuadros KEISON (carril derecho).
- **Rediseño cromático Calm-Tech Salvia & Lino Cálido (reemplaza naranja `#f5865f`):**
  - Nueva paleta predeterminada 60-30-10 WCAG AA/AAA: **`KEFAI`** (`#3b6b56` / `#4a768c` / `#b88346` / `#f5f3ee`), **`KEFAI Noche`** (`#7fb095` / `#7ca8c2` / `#d4a46a` / `#131614`) y nuevo preset **`Pizarra`**.
  - Actualizados `tokens.css`, `palette.css`, `jarvis.css`, `smooth-polish.css`, `celebrate.js`, `useAppearance.js`, `index.html` y los 3 SVGs de marca (`kefai-mark.svg`, `kefai-wordmark.svg`, `kefai.svg`).
  - `THEME_REVISION` subido a `3` con migración automática en `storage.js` desde el antiguo naranja `#f5865f` hacia Salvia.
- **QA:** `43/43` tests Django OK · Entry JS `229.5 KB` (`<260 KB`) · Entry CSS `195.6 KB` (`<210 KB`) · Auditoría `100/100` · Guardrails Fase 9 en `scripts/qa_e2e_verify.py`.

## 2026-12-31 — v2.6.0-inbriefing-kab-qa (Fase 8: inBriefing + Turnos KAB Integrados, Fix Visual Total & Agente QA)
- **Vista nativa `inBriefing` + `Turnos KAB` dentro de KEFAI (`InBriefingView.jsx`, `inbriefing.css`, carga diferida `React.lazy`):**
  - Estética *Warm Comfy Studio* (modo oscuro `#121311` + claro *Warm Oat Paper* `#F6F2EA`), isotipo oficial blanco de KEFAI y animaciones 60fps.
  - Briefing diario (Top 3 con anillo interactivo, mini-widget KAB, Gmail, Calendar, Pipeline White Dog, Micro-Inglés con audio y salud técnica) + módulo quincenal completo de **KAB Organization** (registro rápido, nuevos períodos 14 días + viernes de pago, PDF oficial Letter de 1 página con logo/marca de agua real, correo pre-armado a `kaborganization1@gmail.com` y enlaces directos a Google Drive).
- **Backend persistente (`InBriefingState` + migración `0007_inbriefing_state`):** Endpoint `GET/PUT /api/inbriefing` con paridad Session + CSRF (`403` sin token, `401` sin auth) y soporte Bearer `QuickAddToken` para automatizaciones matutinas.
- **Fix completo de 9 defectos de botones y modales ("cero letras corridas"):**
  - TopBar `palette-trigger-keys` (`Ctrl`+`K` alineados en 1 línea, nunca apilados) y `.topbar-jarvis-kbd` (`Ctrl+J`).
  - Toolbar `.toolbar-link` uniforme (`30px`, incl. `Conectar cuenta`), breadcrumb de 1 línea truncado y `<select>` mensual de 1 línea en móvil `390px`.
  - Modal `Personalización` acotado a `min(86dvh, 700px)` con footer `Listo` sticky (sin recortes en `720px`/`844px`).
  - Pestañas de `KEFAI Command` (`Jarvis`) en 1 línea con scroll horizontal limpio + input a ancho completo en móvil.
  - Barra inferior móvil con 5 pestañas limpias (`Lienzo`, `Estructura`, `Detalles`, `Briefing`, `Enfoque`) y `Enfoque` sin resaltado permanente cuando está inactivo.
- **Skills y Agente QA:** Creada skill global **`software-integrity-audit-protocol`** (local + regla global + espejo Drive), actualizada **`kefai-qa-tester`** (Sección 1.5 geometría visual) y registrado **`kefai-qa-agent`**. Ampliado `scripts/qa_e2e_verify.py` con guardrails de geometría y verificación `401` en `/api/inbriefing`.
- **QA:** `43/43` tests Django OK · Entry JS `220.0 KB` (`<260 KB`) · Entry CSS `192.9 KB` (`<210 KB`) · Chunks lazy `CommandPalette` e `InBriefingView` · Auditoría `100/100`.

## 2026-12-24 — v2.5.0-multi-user-google-mail (Fase 7: Cuentas Google y Correo Multi-Usuario Cifradas por Perfil)
- **Bóveda cifrada por usuario (`ConnectedAccount` + migración `0006_connected_accounts` + `crypto.py`):** Cada usuario de KEFAI puede conectar una o más cuentas propias de **Google (Calendar + Gmail vía OAuth 2.0 1 clic)** y/o **Correo IMAP/SMTP (Gmail, Outlook, iCloud, Yahoo o servidor personalizado)** con credenciales cifradas en reposo mediante Fernet (AES-128-CBC + HMAC-SHA256) y aislamiento estricto por usuario.
- **API multi-usuario completa (`jarvis_views.py` + `connectors.py`):**
  - `GET /api/connectors/accounts`, `POST /api/connectors/accounts/<id>/test`, `DELETE /api/connectors/accounts/<id>`.
  - `GET /api/connectors/google/start` y `GET /api/connectors/google/callback` (con `state` firmado de 10 minutos anti-CSRF).
  - `POST /api/connectors/email/connect` (verificación IMAP SSL en vivo antes de guardar).
  - `GET /api/connectors/inbox`, `POST /api/connectors/email/send`, `GET /api/connectors/calendar`, `POST /api/connectors/calendar/events`.
- **Herramientas Jarvis actualizadas (`jarvis.py`):** Todas las herramientas de calendario/correo operan ahora sobre las cuentas del usuario activo; añadidas `create_calendar_event` y `send_email` (con confirmación explícita obligatoria antes de enviar por chat/voz).
- **UI Autoservicio (`ConnectorsHub.jsx`):** Pestaña **Conectores** renovada dentro de KEFAI Jarvis para conectar cuentas Google/Correo, probar/desconectar, leer bandeja, redactar/enviar correos y ver/crear eventos en Google Calendar en vivo.
- **QA:** `40/40` tests Django en verde (incl. aislamiento multi-usuario, cifrado en reposo, OAuth callback, envío SMTP y creación de eventos Calendar).

## 2026-12-24 — v2.4.0-ux-qa (Fase 6: UX Pulida, KEFAI Command Integrado 100% Funcional & Skill QA Tester)
- **Eliminada la franja/botón flotante inferior:** Retirado `.kefai-command-fab` (que generaba ruido visual inferior y tapaba «Papelera» en el Inspector). `KEFAI Command` (`Ctrl+J` / `⌘J`) ahora vive integrado nativamente en `TopBar` (escritorio) y en la barra compacta móvil (`Jarvis`), abriendo el modal vía `React.createPortal` directo en `document.body` con cero impacto en `.workspace-app`.
- **Pulido visual UX y jerarquía de botones:**
  - Barra superior compactada (`72px → 58px`) y toolbar (`54px → 46px`) con menú limpio **Respaldo** (Exportar/Importar) para liberar espacio real al lienzo.
  - Panel izquierdo (`Progreso`): tarjetas KPI proporcionadas que eliminan el truncamiento `Completad...` (ahora `Pendientes`, `Completadas` y `Vencidas` se leen completos).
  - Inspector derecho: paleta de 13 colores reorganizada en grilla simétrica de 7 columnas (`7 + 6`, sin 2 puntos huérfanos), ejemplos de `Comportamiento` en píldoras nítidas y tarjeta impar final (`Lista de compras`) ocupando el ancho completo.
- **KEFAI Command 100% funcional (cero botones a medias):**
  - Checklists en `DynamicWidgetCard` ahora persisten en PostgreSQL vía `upsertDynamicWidget` (antes solo vivían en estado local).
  - Pestaña **Módulos**: CRUD completo con botón **+ Widget** (`checklist`, `kpi`, `notes`, `status`, `quick_actions`) y **Eliminar** con confirmación en 2 pasos.
  - Pestaña **Comandos & Voz**: historial de comandos recientes clicables (`GET /api/assistant/command`), resumen real de pasos en `Rutina diaria KEFAI`, soporte de comandos en español `crea módulo/categoría` y `añade tarea ... en <Categoría>`, y chequeo de salud disponible incluso en modo local.
  - Añadida suite `JarvisBrowserSessionCsrfE2ETests` (`38/38` tests Django OK con sesión real + CSRF).
- **Nueva Skill QA Tester + Espejo Multi-IA en Google Drive:** Creada `kefai-qa-tester` + script `scripts/qa_e2e_verify.py` (tests, Vite build, presupuesto `<260 KB` JS / `<210 KB` CSS, auditoría `100/100`, guardrails 60fps y smoke test en vivo en Railway). Subidas todas las skills (`kefai-qa-tester.md`, `kefai-release-and-hub-protocol.md`, `google-drive-structure.md`) a `KEFAI_HUB/06_SKILLS_AND_AGENTS/`.

## 2026-12-24 — v2.3.0-fluid-perf (Fase 5: Fluidez 60fps, Carga Rápida & Skill de Release/Respaldos)
- **Rendimiento 60fps sin perder animaciones:** Restaurado `backdrop-filter: none` en chrome fijo (`.topbar`, `.sidebar`, `.inspector`, `.workspace-toolbar`, `.mobile-workspace-nav`) para eliminar repintados GPU por fotograma sobre la aurora; añadido `contain: layout style paint` en tarjetas raíz; mantenidas intactas todas las animaciones de marca, celebraciones y modales spring con blur ligero (`6px`) solo en backdrops efímeros.
- **Code-Splitting y Carga Rápida:** Separado `vendor-react` (`141.8 KB` cacheable) y carga diferida (`React.lazy`) para `PomodoroPanel`, `CommandPalette`, `BehaviorEditor`, `QuickAddShortcut` y `ShoppingMode` → bundle principal reducido de **412.7 KB → 220.3 KB (-46.6%)**.
- **Arranque instantáneo:** Google Fonts `Inter` pasado a `preload` no bloqueante (`display=swap`) y boot splash agilizado de `650 ms` a `220 ms` (conservando el isotipo corriendo).
- **Skill permanente creada:** `kefai-release-and-hub-protocol` instalada globalmente para automatizar ramas `phase/*`, tags `v*`, auditorías, respaldos en Drive `KEFAI_HUB` y smoke checks en Railway en cada fase futura.

## 2026-12-24 — v2.2.0-jarvis (Recuperación de Contraseña Branded por Correo)
- **Backend (`password_reset.py`):** Flujo completo de restablecimiento con token criptográfico de un solo uso (HMAC-SHA256, caducidad 60 min, rate limit 5/15min, anti-enumeración) en `POST /api/auth/password-reset/` y `POST /api/auth/password-reset/confirm/`.
- **Email HTML profesional KEFAI:** Diseño responsive con CSS inline para Gmail/Apple Mail/Outlook: paleta `#fbf7f4` / `#f5865f`, logotipo real de KEFAI, CTA destacado, aviso de seguridad de un solo uso y enlace fallback en texto plano. Soporta Gmail SMTP y Resend HTTPS API (`RESEND_API_KEY`).
- **Frontend (`AuthGate.jsx`):** Enlace «¿Olvidaste tu contraseña?», formulario de recuperación y detección automática de `?reset_uid=...&reset_token=...` para definir nueva clave.

## 2026-12-24 — v2.1.0-jarvis (Escalado: Lucide -90%, Calendar/Gmail, Voz Bidireccional, Widgets & UI Smooth)
- **Rendimiento PWA (`IMP-001`):** Reemplazado import wildcard `lucide` (767.46 KB) por `iconCatalog.js` curado y tree-shaken (79.12 KB, **-90%**), eliminando warnings de chunk y reduciendo el precaché PWA en 672 KiB.
- **Conectores externos (`IMP-002`):** Añadido `backend/workspace_app/connectors.py` con herramientas allowlisted `read_calendar_today` (Google Calendar OAuth2 REST) y `summarize_inbox` (Gmail IMAP App Password / OAuth2 REST), endpoint `GET /api/connectors/status` y rutina `daily-briefing` enriquecida.
- **Voz bidireccional (`IMP-003`):** Añadido `POST /api/assistant/voice-session` (tokens efímeros `gemini-4-live` + fallback dúplex del navegador) y modo manos libres STT + TTS con onda animada en `CommandPalette.jsx`.
- **Renderizador de Widgets (`IMP-004`):** Añadido `DynamicWidgetCard.jsx` y pestaña **Módulos** en KEFAI Jarvis para renderizar y crear en vivo widgets `status`, `kpi`, `checklist`, `notes` y `quick_actions`.
- **UI Smooth:** Añadido `smooth-polish.css` y actualizado `jarvis.css` con tokens dark/light nativos, glassmorphism con `backdrop-filter`, elevación suave y transiciones spring `cubic-bezier(0.22, 1, 0.36, 1)`.

## 2026-12-24 — v2.0.0-jarvis (Transformación Jarvis + Migración GitHub/Railway + KEFAI_HUB)
- **GitHub:** Clonado completo de `Sai1ss/KEFAI` (`9de1142`, 36 commits) y creación de repositorio privado independiente `https://github.com/ixnds/KEFAI` configurado como `origin`.
- **Railway:** Creado proyecto `kefai` (`b7aed589-8e6a-4251-98eb-e75a95cc4298`), desplegado PostgreSQL 18 (`Online`), creado servicio `kefai-app` (`11e0cb63-86e8-4520-9d77-6b52da21985e`) con dominio `https://kefai-app-production.up.railway.app` y variables base (`DATABASE_URL`, `DEBUG=0`, `GEMINI_MODEL=gemini-4-hydrogen`, `DJANGO_ALLOWED_HOSTS`, `ALLOWED_ORIGINS`).
- **Backend Jarvis:** Agregados modelos `DynamicSection`, `DynamicWidget`, `AssistantMemory`, `AutomationFlow` y `CommandLog` (migración `0005_jarvis_dynamic_os`), motor `jarvis.py` con `google-genai` Interactions API + Pydantic + allowlist + confirmación destructiva, autenticación dual (`auth_helpers.py`) y endpoints `/api/assistant/command`, `/api/assistant/memory`, `/api/sections`, `/api/automations/run`, `/api/system/health` y `/api/system/audit`.
- **Frontend One-Button UX:** Implementado botón flotante y panel `KEFAI Command` (`CommandPalette.jsx` + `jarvis.css`) con dictado por voz, acciones de un toque, confirmación destructiva y vista en vivo de secciones dinámicas.
- **PWA & Logo Real iOS:** Generados `favicon.ico`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` a partir del logo oficial KEFAI, verificado `apple-touch-icon.png` (180×180 RGB sólido), actualizado `manifest.webmanifest` (`name: "KEFAI"`) y meta tags Apple + `og:image`.
- **CI/CD & Auditoría:** Añadidos `.github/workflows/ci_verify.yml`, `.github/workflows/audit_and_sync.yml`, `scripts/audit_kefai.py`, `scripts/sync_hub.py`, actualizado `railway.json` (`/api/system/health/`) y `.env.example`.
- **Verificación:** `33/33` tests Django OK · `vite build` + Workbox PWA OK · `scripts/audit_kefai.py` score `100/100`.
- **Google Drive:** Creado y sincronizado `PROYECTOS ANTIGRAVITY/KEFAI_HUB` (`1k1nIZjsf5ZVP2Chco8P9op2Ll7xB4dTS`).
