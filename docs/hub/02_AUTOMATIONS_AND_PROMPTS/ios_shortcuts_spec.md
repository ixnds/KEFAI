# KEFAI — Guía de Atajos de iOS (4 Pasos con Logo Real)

Usa este atajo de **un solo botón** (Pantalla de inicio, Botón de Acción o Siri: *"Oye Siri, KEFAI Command"*) para enviar cualquier orden en lenguaje natural a Jarvis, abrir KEFAI y mostrar el **logotipo oficial real de KEFAI**.

**Assets oficiales en Google Drive:**  
`PROYECTOS ANTIGRAVITY/KEFAI_HUB/04_ASSETS_AND_BRAND/ios_pwa_icons/`
- `apple-touch-icon-180x180.png` (180×180 fondo terracota sólido — ideal para iOS)
- `icon-512.png` (512×512 alta resolución)

---

## Configuración en 4 pasos

1. **Crear el Atajo y pedir la orden:**  
   Abre la app **Atajos (Shortcuts)** en tu iPhone → toca **+** → nómbralo **KEFAI Command**. Añade la acción **Pedir entrada** (tipo *Texto*, pregunta: *"¿Qué orden ejecuto en KEFAI?"*).

2. **Enviar la orden a `POST /api/assistant/command`:**  
   Añade **Obtener contenido de URL** con:
   - **URL:** `https://kefai-app-production.up.railway.app/api/assistant/command`
   - **Método:** `POST`
   - **Encabezados:** `Authorization` = `Bearer <TU_CLAVE_KEFAI_O_KEFAI_ACTION_TOKEN>` y `Content-Type` = `application/json`
   - **Cuerpo (JSON):** campo `input` = **Entrada proporcionada** (opcional: `context` = `{"source": "ios_shortcut"}`)

3. **Mostrar respuesta y abrir KEFAI:**  
   Añade **Obtener valor del diccionario** con clave `reply` → **Mostrar notificación** con ese valor → y (opcional) **Abrir URL** apuntando a `https://kefai-app-production.up.railway.app` para entrar directo a la PWA.

4. **Agregar a Pantalla de Inicio con el Logo Real de KEFAI:**  
   Guarda `icon-512.png` (o `apple-touch-icon-180x180.png`) desde Drive en tu carrete de Fotos → dentro del atajo toca el ícono **Compartir → Agregar a pantalla de inicio** → toca el ícono de vista previa → **Seleccionar foto** → elige el logo oficial de KEFAI → **Agregar**.

> **Tip PWA nativa:** Al abrir `https://kefai-app-production.up.railway.app` en Safari y tocar **Compartir → Agregar a pantalla de inicio**, iOS ya toma automáticamente `/apple-touch-icon.png` (180×180 RGB sólido) con el título **KEFAI** en modo `standalone`.
