# KEFAI_HUB — Protocolo Multi-IA de Lectura y Handoff

Cualquier IA que colabore en **KEFAI** (Antigravity, Gemini, Claude u otras) debe seguir este protocolo para mantener continuidad sin perder contexto ni exponer secretos.

## 1. Al iniciar una sesión
1. Leer `00_CONTROL_CORE/KEFAI_MASTER_CONTEXT.md` y `00_CONTROL_CORE/KEFAI_STATE.json`.
2. Revisar `05_AUDITS/backlog_improvements.json` para retomar la mejora de mayor prioridad (impacto/esfuerzo).
3. Consultar `00_CONTROL_CORE/DECISIONS_ADR.md` antes de proponer cambios de arquitectura que contradigan decisiones aceptadas.
4. Revisar también `PROYECTOS ANTIGRAVITY/00_Progreso_y_Cambios_IA` (`1UbZeuLq_LTBf0H_HbGfQQ42Ip65zjl2pT-bNeYxotH8`) para contexto transversal de Tomás.

## 2. Reglas de Seguridad (No Negociables)
- **Cero secretos:** Jamás escribir API keys, tokens, contraseñas o archivos `.env` en GitHub ni en `KEFAI_HUB`.
- **Cero borrados en Drive:** Nunca usar `trash` o `empty-trash` en Google Drive sin confirmación explícita de Tomás.
- **Migraciones reversibles:** Nunca eliminar datos de usuarios ni romper `WorkspaceDocument` / `QuickAddToken`.
- **Validación previa:** Ejecutar `python manage.py test`, `npm run build` y `python scripts/audit_kefai.py` antes de cerrar cada fase.

## 3. Al terminar una sesión o commit relevante
1. Ejecutar `python scripts/sync_hub.py --push-drive` (o actualizar manualmente los archivos de `00_CONTROL_CORE/`).
2. Actualizar `KEFAI_STATE.json` (versión, commit SHA, estado de tests, fecha de último audit), `CHANGELOG_SYNC.md` y `05_AUDITS/backlog_improvements.json`.
3. Registrar una entrada de resumen en `PROYECTOS ANTIGRAVITY/00_Progreso_y_Cambios_IA`.
