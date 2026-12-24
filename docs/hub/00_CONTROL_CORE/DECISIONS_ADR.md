# KEFAI — Architecture Decision Records (ADR)

## ADR-001: Migración a repositorio standalone `ixnds/KEFAI` y nuevo proyecto Railway `kefai`
- **Fecha:** 2026-12-24
- **Estado:** Aceptado
- **Contexto:** La cuenta original de GitHub (`Sai1ss`) perdió acceso administrativo y el despliegue previo en Railway (`surprising-strength`) estaba acoplado a ese repositorio.
- **Decisión:** Duplicar el historial completo (36 commits base) en un nuevo repositorio privado independiente bajo `ixnds/KEFAI` y aprovisionar un nuevo proyecto Railway (`kefai`, con PostgreSQL 18 y servicio `kefai-app`) para desacoplar totalmente el ciclo de vida.
- **Consecuencias:** Control administrativo total de CI/CD, secretos, despliegues automáticos y ramas protegidas sin perder el historial previo.

## ADR-002: Persistencia híbrida (WorkspaceDocument preservado + tablas Jarvis schema-driven)
- **Fecha:** 2026-12-24
- **Estado:** Aceptado
- **Contexto:** KEFAI ya opera en producción con `WorkspaceDocument` (JSON con control de revisiones) y `WorkspaceSnapshot`. Romper ese contrato afectaría el cliente PWA offline-first.
- **Decisión:** Mantener 100% intactas las tablas y endpoints existentes, añadiendo 5 tablas normalizadas con campos JSON (`DynamicSection`, `DynamicWidget`, `AssistantMemory`, `AutomationFlow`, `CommandLog`) en la migración reversible `0005_jarvis_dynamic_os`. Al crear secciones/tareas desde Jarvis se sincroniza opcionalmente con el lienzo visual.
- **Consecuencias:** Cero regresiones (26/26 tests previos intactos + 7 nuevos tests Jarvis = 33/33) y base extensible para widgets y conectores futuros.

## ADR-003: Gemini Interactions API (`google-genai >= 3.8.0`) + validación Pydantic + guardián destructivo
- **Fecha:** 2026-12-24
- **Estado:** Aceptado
- **Contexto:** Se requiere orquestación por lenguaje natural segura sin confiar ciegamente en salidas del modelo.
- **Decisión:** Usar el SDK oficial `google-genai` con `client.interactions.create` y modelo `gemini-4-hydrogen`, allowlist estricta de herramientas, validación Pydantic v2 en cada parámetro, confirmación explícita obligatoria para `delete_section` y un router determinista local de respaldo cuando `GEMINI_API_KEY` no esté presente.
- **Consecuencias:** Resiliencia operativa en local/CI/producción y protección frente a borrados accidentales o herramientas alucinadas.

## ADR-004: Google Drive `PROYECTOS ANTIGRAVITY/KEFAI_HUB` como memoria compartida multi-IA
- **Fecha:** 2026-12-24
- **Estado:** Aceptado
- **Contexto:** La taxonomía maestra de Drive de Tomás mantiene la raíz limpia (7 carpetas raíz) y centraliza proyectos de software/IA en `PROYECTOS ANTIGRAVITY`.
- **Decisión:** Crear `KEFAI_HUB` dentro de `PROYECTOS ANTIGRAVITY` (`1k1nIZjsf5ZVP2Chco8P9op2Ll7xB4dTS`) con la estructura exacta `00_CONTROL_CORE`..`05_AUDITS`, manteniendo un espejo versionado en `docs/hub/` y sincronizando mediante `scripts/sync_hub.py`.
