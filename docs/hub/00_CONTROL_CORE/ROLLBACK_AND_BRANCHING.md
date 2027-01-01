# KEFAI — Estrategia de Ramas por Fases y Rollback Seguro

Esta arquitectura garantiza que siempre puedas volver en segundos a cualquier hito estable si un cambio futuro introduce un problema.

## Mapa Oficial de Ramas de Fases y Tags

| Fase | Rama estable | Tag inmutable | Commit base | Contenido verificado |
| :--- | :--- | :--- | :--- | :--- |
| **Fase 0** | `phase/0-legacy-baseline` | `v1.0.0-legacy` | `9de1142` | Copia exacta original de `Sai1ss/KEFAI` (36 commits previos, sin Jarvis). |
| **Fase 1** | `phase/1-jarvis-core-pwa` | `v2.0.0-jarvis-core` | `5fc089b` | 5 modelos Jarvis, Gemini Interactions API, KEFAI Command UX e iconos PWA reales + `favicon.ico`. |
| **Fase 2** | `phase/2-devops-audit-hub` | `v2.0.1-devops-hub` | `1c58f81` | Workflows CI/CD (`ci_verify.yml`, `audit_and_sync.yml`), auditoría continua y espejo `KEFAI_HUB`. |
| **Fase 3** | `phase/3-scale-voice-widgets-ui` | `v2.1.0-scale-ui` | `0a1c1cd` | Lucide -90%, conectores Calendar/Gmail, Voz Bidireccional Live, renderizador `DynamicWidget` y UI glassmorphism smooth. |
| **Fase 4** | `phase/4-branded-password-reset` | `v2.2.0-password-reset` | `bbd58cf` | Sistema de recuperación de contraseña con correo HTML profesional KEFAI y UI en `AuthGate`. |
| **Fase 5** | `phase/5-fluid-60fps-perf` | `v2.3.0-fluid-perf` | `3d3dc9a` | Fluidez 60fps sin blur GPU en chrome fijo, code-splitting (`-46.6%` JS inicial), fuentes no bloqueantes y splash rápido. |
| **Fase 6** | `phase/6-ux-polish-qa-tester` | `v2.4.0-ux-qa` | `62ab9d8` | TopBar+Portal KEFAI Command (sin franja inferior), pulido UX completo, widgets persistentes, CRUD módulos, skill `kefai-qa-tester` y skills en Drive. |
| **Fase 7** | `phase/7-multi-user-google-mail` | `v2.5.0-multi-user-google-mail` | `a565c94` | Cuentas Google (OAuth 2.0 1 clic) y Correo IMAP/SMTP cifradas por usuario (`ConnectedAccount`), gestión en vivo de Bandeja/Envío y Google Calendar. |
| **Fase 8** | `phase/8-inbriefing-kab-qa` | `v2.6.0-inbriefing-kab-qa` | `main` (v2.6) | Vista integrada `inBriefing` + `Turnos KAB` (migración `0007`, PostgreSQL + modo local), fix completo de 9 defectos de botones/modales ("cero letras corridas"), skill global `software-integrity-audit-protocol` y agente `kefai-qa-agent`. |
| **Fase 9** | `phase/9-keison-comfy-canvas` | `v3.0.0-keison-comfy` | `main` (v3.0) | Renombre total `Jarvis` → **KEISON** (sin tareas de voz), **Radar de Proyectos Antigravity** (último y siguiente paso), **cuadros automáticos KEISON en carril derecho separado** (sin mezclar con cuadros manuales) y nueva paleta **Calm-Tech Salvia & Lino Cálido** (`THEME_REVISION = 3`, migración automática desde `#f5865f`). |
| **Fase 10** | `phase/10-brief-pinboard-tech` | `v3.1.0-brief-pinboard-tech` | `main` (v3.1) | **Brief como inicio central**, navegación segmentada `Brief | Tablero`, **Tabla de Secciones con pinchos 3D (`pinboard`)** + toggle `Lienzo libre`, y sistema gráfico plano creativo-tecnológico con **granulado mineral estático** (cero degradados). |
| **Fase 11** | `phase/11-crimson-ink-brand` | `v3.2.0-crimson-ink-brand` | `main` (v3.2) | Nueva identidad editorial **Crimson Ink** (`#e63950` sobre **Carbón Mate** `#111113` por defecto + opción **`KEFAI Claro`** `#c8233c` / `#f6f4f0` y **`Cobalto`**), `THEME_REVISION = 4` (auto-migración desde naranja/salvia/`Noche`), SVGs y todos los iconos PWA/iPhone recoloreados a Carbón + Carmesí, y ajuste del `<select>` mensual móvil. |
| **Fase 12** | `phase/12-smart-shortcuts-nlp` | `v3.3.0-smart-shortcuts-nlp` | `7f85c26` | Comandos útiles para Atajos iOS/Siri: abrir KEFAI o categoría directo (`openUrl` + `?section=`), añadir tareas a categorías existentes con matching tolerante, consultar pendientes y completar tareas. |
| **Fase 13** | `phase/13-multi-user-onboarding` | `v3.4.0-multi-user-onboarding` | `main` (v3.4) | Aislamiento estricto multi-usuario (cero datos privados de Tomás/KAB/White Dog/env-connectors visibles para otros usuarios), Brief diario personal editable + Registro de Horas genérico, onboarding de tablero en 1 toque y `ViewErrorBoundary` anti pantalla en blanco. |
| **Producción** | `main` | — | Última fase estable | Rama conectada al despliegue automático en Railway (`kefai-app`). |

---

## Cómo hacer Rollback en menos de 30 segundos

### Opción A — Rollback instantáneo en Railway (recomendado en emergencias)
1. Abre <https://railway.com/project/b7aed589-8e6a-4251-98eb-e75a95cc4298> → **`kefai-app`** → pestaña **Deployments**.
2. En el despliegue anterior marcado como **SUCCESS**, toca `⋯` → **Rollback**. En ~10 segundos Railway vuelve a esa imagen exacta sin reconstruir.

### Opción B — Volver a una fase específica en GitHub (`main`)
```powershell
cd "C:\Users\tomas\OneDrive\Desktop\IA PROJECTS\KEFAI"
git checkout main
git reset --hard phase/3-scale-voice-widgets-ui   # o cualquier rama phase/*
git push --force-with-lease origin main
```

### Regla para futuros cambios (Fase 5 en adelante)
1. Desarrollar siempre cada fase nueva sobre una rama `phase/N-nombre` (o `feature/nombre`).
2. Verificar con `python manage.py test`, `npm run build` y `python scripts/audit_kefai.py`.
3. Mergear a `main` y crear su tag `v2.X.0-...` para congelar el punto de retorno.
