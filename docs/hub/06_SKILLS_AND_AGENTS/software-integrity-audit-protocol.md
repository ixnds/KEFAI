---
name: software-integrity-audit-protocol
description: Mandatory global quality protocol for ALL of Tomás's projects and agents (KEFAI, inBriefing, EnglishFlow, CasaFlow, White Dog Studio, WhitedogCMR, and any future app). Whenever any implemented feature, button, endpoint, or UI element is half-working, buggy, misaligned, or broken, activate this skill to: (1) audit end-to-end, (2) report the exact root cause honestly, (3) present a clear range of solution options with pros/cons and a recommendation, and (4) fix, refactor, renew, or upgrade it to 100% working quality with verification.
---

# Software Integrity & Zero Half-Working Features Protocol

Aplica este protocolo de forma **obligatoria y proactiva en TODOS los proyectos** de Tomás (`KEFAI`, `inBriefing`, `EnglishFlow`, `CasaFlow`, `White Dog Studio`, `WhitedogCMR` y futuros proyectos).

> **Regla fundamental:** Si una funcionalidad ya implementada funciona a medias ("a medio dar"), está desalineada visualmente, engaña al usuario o directamente no funciona, **NUNCA se deja pasar, nunca se oculta y nunca se parchea superficialmente.**

---

## Ciclo Obligatorio de 4 Fases

### Fase 1 — Revisión & Auditoría Completa (End-to-End)
Revisa la funcionalidad afectada en todas sus capas antes de tocar código:
1. **UI & Geometría de botones:** texto que se corre o parte en 2 líneas, íconos desalineados, desbordamientos (`scrollWidth > clientWidth`, `scrollHeight > clientHeight`), modales recortados en `1280x720` o `390x844`, controles solapados y estados hover/focus/disabled.
2. **Cableado interactivo:** cada botón, formulario, selector, pestaña y enlace ejecuta un handler real (cero stubs, cero `console.log`, cero botones muertos).
3. **Red, Auth & Seguridad:** paridad real Session + CSRF (`403` sin token, `401` sin auth), manejo honesto de errores de red o conectores no configurados.
4. **Backend & Persistencia:** todo cambio esperado tras recargar debe guardarse en base de datos real (PostgreSQL/Supabase/JSON respaldado), sobrevivir refresh y no depender solo de estado efímero en memoria.
5. **Rendimiento & Responsividad:** 60fps en interacciones, carga rápida (code-splitting / sin blurs GPU pesados en chrome fijo) y experiencia limpia en iPhone/PWA (`390x844`) y escritorio (`1280x720`).

### Fase 2 — Informe Transparente del Error
Antes de ejecutar un arreglo mayor (o en el mismo reporte cuando el usuario ya pidió resolverlo de inmediato), comunica con total honestidad:
- **Qué está fallando o a medias** (selector/archivo/endpoint exacto).
- **Evidencia verificada** (medidas en píxeles, código HTTP, traceback o captura de navegador).
- **Causa raíz real** (no solo el síntoma superficial).
- **Impacto en el usuario** (ej: botón inaccesible en laptop, texto cortado en iPhone, pérdida de datos al recargar).

### Fase 3 — Abanico de Opciones de Solución
Presenta siempre un abanico claro y accionable (2–3 opciones concretas) para decidir el alcance óptimo:
- **Opción A — Corrección quirúrgica:** el cambio mínimo seguro para eliminar el fallo hoy con mínimo riesgo.
- **Opción B — Mejora integral *(Recomendada por defecto)*:** corrige la causa raíz, refuerza el diseño/UX, agrega persistencia o validaciones y añade un guardrail/test para que no regrese.
- **Opción C — Renovación / Rediseño completo:** replantea el flujo o módulo desde cero cuando el diseño actual es estructuralmente frágil o quedó obsoleto.

Indica brevemente pros, contras y cuál recomiendas según impacto y esfuerzo.

### Fase 4 — Ejecución & Verificación al 100%
Una vez definido o autorizado el camino, **arregla, modifica, renueva o mejora** hasta verificar objetivamente:
- **0 botones rotos o a medias.**
- **0 textos corridos, truncados o superpuestos** en escritorio (`1280x720`) y móvil (`390x844`).
- **Tests automatizados + build en verde** (y smoke test en vivo si está desplegado).
- **Respaldo & sincronización** en Google Drive (y planilla maestra `00_Progreso_y_Cambios_IA` cuando corresponda).

---

## Checklist Rápido Pre-Entrega
- [ ] ¿Se revisaron todas las pantallas/modales en `1280x720` y `390x844`?
- [ ] ¿Cada botón tiene altura consistente, texto en 1 línea limpia (o wrap intencional en tarjetas) e ícono alineado?
- [ ] ¿Las modales caben dentro del alto visible con footer/acciones accesibles?
- [ ] ¿Los datos sobreviven un reload completo y respetan auth/CSRF?
- [ ] ¿Quedó documentado el diagnóstico, opciones evaluadas y verificación real?
