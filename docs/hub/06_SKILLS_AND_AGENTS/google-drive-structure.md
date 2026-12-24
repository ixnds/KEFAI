---
name: google-drive-structure
description: >-
  Enforce Tomás's official Google Drive folder taxonomy, naming conventions (clean UPPERCASE folders, date-prefixed deliverables, shortcuts instead of duplicates), and safety rules whenever creating folders, uploading project files, storing client demos, or organizing assets in Google Drive. Use this skill proactively for any task involving Google Drive file or project organization.
---

# Google Drive — Estructura Maestra y Reglas de Organización (Tomás / White Dog Studio)

Sigue siempre esta guía maestra (sincronizada con `PROYECTOS ANTIGRAVITY/00_GUIA_DE_NOMBRES_Y_ESTRUCTURA.md`) cada vez que crees carpetas, subas archivos de proyectos, respaldos de código o entregables/demos en el Google Drive de Tomás (`tomasriveroscc@gmail.com`).

## 1. Mapa Oficial de Carpetas Raíz (IDs Verificados)

| Sección Raíz | Folder ID | Propósito |
| :--- | :--- | :--- |
| `ARCHIVO MENSUAL` | `1Eg89mGocGH55eJ_De7DUcXk2EQ3eOcVL` | Histórico cronológico (`2024/`, `2025/`, `2026/`) |
| `CLIENTES` | `17RqNwSPEtCcB0unG6jynJw3gKYxwiRtH` | Gestión integral por marca externa (`MARCAS/`, `ACCESOS DIRECTOS/`, `ENTREGABLES GENERALES/`) |
| `FOTO & VIDEO` | `1bpgFYMk1AWjQwX7wlny9l3rIwZvG2Z5m` | Producción audiovisual general (`FOTOGRAFIA/`, `VIDEOS & CLIPS/`, `VIDEOS IA/`, `AUDIO & SFX/`) |
| `GRAPHIC DESIGN` | `1r3G3aaLiNbSvmZkivyBYGJVeNOr0g_1g` | Diseño gráfico, Adobe/PSDs, PNGs de diseño, logos, formatos y tipografías |
| `PERSONAL & CARRERA` | `1nt1D3PqvC0kJDkHsWJrwivRXTDQHTQ_H` | Documentación personal (`TRABAJO & FACTURACION/`, `FINANZAS & RESERVAS/`, `CANADA & INGLES/`) |
| `PROYECTOS ANTIGRAVITY` | `1gGd9EJC_1tKJlMn2XCKIrTs3k2KlKzGr` | Hub central de proyectos de software, IA y automatización (`ENGLISHFLOW/`, `WHITE DOG RADAR/`, `IA & AUTOMATIZACION/`, `PROYECTOS PREVIOS/`) |
| `WHITE DOG STUDIO` | `1RosOVt0J-ojdh3HppvtTqCFs-fTLgKdV` | Hub unificado de la agencia y White Dog Labs (`POSTS & CONTENIDO/`, `SISTEMAS & IA/`, `TIPOGRAFIAS/` + accesos directos) |

### Subcarpetas Clave de Proyectos e IA
- `PROYECTOS ANTIGRAVITY/WHITE DOG CAPTACION HIGH TICKET`: `1tFdOpCuhgOMjdxfsmM64D1bWAmumtHQ1` *(Espacio maestro de captación diaria: `PLAYBOOK Y PASO A PASO/`, `PLANTILLAS DE MENSAJES/`, `POTENCIALES CLIENTES/YYYY-MM-DD/<EMPRESA>/`)*
- `PROYECTOS ANTIGRAVITY/WHITE DOG RADAR`: `1ivCkXCzwlC5Z2eW9k-3fg8NJbt2RlKaJ`
- `PROYECTOS ANTIGRAVITY/IA & AUTOMATIZACION`: `1il5rUfkU45fvBh7XEtVcpBLhM6Hr526X`
- `WHITE DOG STUDIO/SISTEMAS & IA`: `1EcZtWK1aWmBXFpnQvdN_J5s-SXQsSYO7`
- `00_GUIA_DE_NOMBRES_Y_ESTRUCTURA.md`: `1MVZcV0zj8grYDlKo8RhoCDpf-KuA7RH6`

---

## 2. Reglas Obligatorias de Nomenclatura

1. **Carpetas y Subcarpetas:** Siempre en **MAYÚSCULAS LIMPIAS**, concisas, **sin prefijos numéricos ni guiones bajos** (ej: `WHITE DOG RADAR`, `DEMOS CLIENTES`, `DOCUMENTACION`, `RESPALDO CODIGO`).
2. **Excepción única de prefijo `00_`:** Solo para archivos de control multi-IA en la raíz de `PROYECTOS ANTIGRAVITY` (`00_Progreso_y_Cambios_IA`, `00_Autorizaciones_y_Conexiones_IA`, `00_GUIA_DE_NOMBRES_Y_ESTRUCTURA.md`).
3. **Archivos de entregables, demos y respaldos:** Prefijo de fecha ISO `YYYY-MM-DD_` seguido de nombre descriptivo en minúsculas con guiones (`kebab-case`) y tipo de archivo:
   - Demos web: `YYYY-MM-DD_<nombre-cliente>_web-demo.html`
   - Documentación / blueprints: `YYYY-MM-DD_<nombre-proyecto>_blueprint.md`
   - Respaldos de código (siempre excluyendo `node_modules/`, `dist/`, `.git/`): `YYYY-MM-DD_<nombre-proyecto>_codigo-fuente.zip`
4. **Estructura estándar para cualquier proyecto nuevo de software/IA** dentro de `PROYECTOS ANTIGRAVITY/<NOMBRE PROYECTO>/`:
   - `DEMOS CLIENTES/YYYY-MM-DD/` (o `ENTREGABLES/YYYY-MM-DD/`)
   - `DOCUMENTACION/`
   - `RESPALDO CODIGO/`
5. **Accesos directos en vez de duplicados:** Si un proyecto de `PROYECTOS ANTIGRAVITY` pertenece a `WHITE DOG STUDIO`, crear un **shortcut** (`gdrive mutate create-shortcut <FOLDER_ID> 1EcZtWK1aWmBXFpnQvdN_J5s-SXQsSYO7`) en `WHITE DOG STUDIO/SISTEMAS & IA/` en lugar de duplicar archivos.
6. **Clientes nuevos externos:** Crear una sola carpeta en `CLIENTES/MARCAS/<NOMBRE MARCA>` y centralizar allí diseños, entregables, reels y proyectos DaVinci.

---

## 3. Reglas de Seguridad y Ejecución (`gdrive` CLI)

- **Regla de Oro:** **NUNCA borrar archivos ni carpetas** (`trash` / `empty-trash`) sin instrucción explícita de Tomás. Ante duplicados o dudas, mover a `_COPIAS_DUPLICADAS` o consultar primero.
- **Formato PC Local vs. Drive Web:** En Google Drive web se pueden usar archivos nativos de Google Docs/Sheets/Slides sin problema, pero **todos los archivos guardados localmente en el PC** deben entregarse en **`.html` (o `.pdf`)** con índice `00_ABRIR_AQUI_PANEL.html` para que Tomás pueda abrirlos con doble clic directo desde el Explorador de Archivos sin Word ni Excel.
- Usar siempre el CLI oficial `gdrive` (`readonly` primero para verificar si ya existe una carpeta antes de crearla; luego `mutate mkdir` / `mutate upload` / `mutate create-shortcut`).
- Si la API de Google Drive responde `RATE_LIMIT_EXCEEDED`, espaciar las llamadas unos segundos o agrupar con calma en lugar de disparar ráfagas simultáneas.
- Verificar siempre el resultado final listando la carpeta creada con `gdrive readonly ls <FOLDER_ID>`.
