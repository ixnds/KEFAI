# KEFAI

Espacio de trabajo personal para organizar proyectos por meses, categorías, subcategorías y tareas en un lienzo visual, con modo enfoque (Pomodoro). Se instala como app en celular, tablet y computadora.

**Producción:** <https://kefai-task.up.railway.app>

## Mockups oficiales

Capturas reales de la app en producción con las cuentas demo. Escritorio a 2880×1800 (1440×900 @2x) e iPhone 17 Pro a 1206×2622 (402×874 @3x). Archivos en [`docs/mockups/`](docs/mockups/).

### Cuentas demo

Todas usan la contraseña **`KefaiDemo-2026!`**. Se puede entrar con el usuario o con el correo. Son cuentas de demostración: no guardes datos reales en ellas.

| # | Perfil | Usuario | Correo | Tema | Qué muestra |
|---|---|---|---|---|---|
| 02 | Valentina · Estudiante de Ingeniería | `demo.valentina` | valentina@demo.kefai.app | Índigo | Ramos con subcategorías, parciales con fecha, proyecto de título y racha de enfoque de 12 días |
| 03 | Mateo · Diseñador freelance | `demo.mateo` | mateo@demo.kefai.app | Terracota | Un cliente por tarjeta, entregas urgentes, tareas bloqueadas y administración |
| 04 | Camila · Fundadora de startup | `demo.camila` | camila@demo.kefai.app | Océano | Roadmap, calidad, marketing e inversionistas con notas y etiquetas |
| 05 | Sofía · Creadora de contenido | `demo.sofia` | sofia@demo.kefai.app | Ciruela | Calendario editorial, redes y colaboraciones con marcas |
| 06 | Diego · Desarrollador remoto | `demo.diego` | diego@demo.kefai.app | Noche (oscuro) | Sprint, ruta de aprendizaje con pasos desbloqueables y bienestar como compromiso semanal; racha de enfoque de 21 días |
| 07 | Isabel · Hogar y familia | `demo.isabel` | isabel@demo.kefai.app | Bosque | Casa, viaje familiar y finanzas, con plantilla mensual |

Cada cuenta incluye además el mes anterior casi completado, una plantilla mensual guardada e historial de enfoque.

### Galería

| | Escritorio | iPhone |
|---|---|---|
| **01 · Acceso** | <img src="docs/mockups/01-acceso-escritorio.png" width="420"> | <img src="docs/mockups/01-acceso-iphone.png" width="150"> |
| **02 · Estudiante** (Índigo) | <img src="docs/mockups/02-estudiante-escritorio.png" width="420"> | <img src="docs/mockups/02-estudiante-iphone.png" width="150"> |
| **03 · Freelance** (Terracota) | <img src="docs/mockups/03-freelance-escritorio.png" width="420"> | <img src="docs/mockups/03-freelance-iphone.png" width="150"> |
| **04 · Startup** (Océano) | <img src="docs/mockups/04-startup-escritorio.png" width="420"> | <img src="docs/mockups/04-startup-iphone.png" width="150"> |
| **05 · Creadora** (Ciruela) | <img src="docs/mockups/05-creadora-escritorio.png" width="420"> | <img src="docs/mockups/05-creadora-iphone.png" width="150"> |
| **06 · Desarrollador** (Noche) | <img src="docs/mockups/06-desarrollador-escritorio.png" width="420"> | <img src="docs/mockups/06-desarrollador-iphone.png" width="150"> |
| **07 · Hogar** (Bosque) | <img src="docs/mockups/07-hogar-escritorio.png" width="420"> | <img src="docs/mockups/07-hogar-iphone.png" width="150"> |
| **08 · Modo enfoque** | <img src="docs/mockups/08-enfoque-escritorio.png" width="420"> | <img src="docs/mockups/08-enfoque-iphone.png" width="150"> |
| **09 · Detalle y estructura (iPhone)** | <img src="docs/mockups/09-detalle-tarea-iphone.png" width="150"> | <img src="docs/mockups/09-estructura-iphone.png" width="150"> |
| **10 · Personalización** | <img src="docs/mockups/10-personalizar-escritorio.png" width="420"> | |

### Regenerar cuentas y mockups

Las fechas de las tareas son relativas al día en que se siembran las cuentas, así los mockups nunca se ven desactualizados.

```powershell
node scripts/demo/seed.mjs       # crea o actualiza las 6 cuentas demo en producción
node scripts/demo/capture.mjs    # vuelve a generar docs/mockups/*.png (Edge o Chrome)
```

Para probar contra el entorno local, pasa la URL: `node scripts/demo/seed.mjs http://localhost:5173`. Los perfiles y su contenido están en [`scripts/demo/personas.mjs`](scripts/demo/personas.mjs).

## Inicio local en Windows

1. Instala [Node.js LTS](https://nodejs.org/) y Python 3.12 o superior.
2. Haz doble clic en `iniciar.bat`.
3. Crea una cuenta desde la pantalla de acceso o entra con la que ya registraste.

El iniciador prepara las dependencias, crea la base SQLite local y abre el frontend y el servidor de desarrollo. Cierra la ventana **KEFAI API** y la terminal del frontend para apagar ambos procesos.

En VS Code también puedes abrir esta carpeta y ejecutar **Iniciar KEFAI** desde **Terminal > Ejecutar tarea**.

Para arrancar manualmente:

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py runserver 0.0.0.0:8000
```

En otra terminal:

```powershell
cd frontend
npm install
npm run dev -- --host 0.0.0.0
```

La app local puede abrirse desde otro dispositivo de la misma red usando la dirección IP local de la computadora y el puerto `5173`. Para entrar desde fuera de esa red se necesita publicar el servicio bajo un dominio con HTTPS; no expongas el servidor de desarrollo a Internet.

## Instalar en celular o tablet

Publica KEFAI bajo un dominio HTTPS y abre ese dominio en el navegador:

- **Android/Chrome:** menú ⋮ → **Instalar aplicación** o **Agregar a pantalla principal**.
- **iPhone/iPad/Safari:** **Compartir** → **Agregar a pantalla de inicio**.

La interfaz móvil separa **Workspace**, donde se visualizan y modifican las categorías en el lienzo, de **Detalles**, donde se puede explorar y editar la información de cada categoría, subsección o tarea. Selecciona una categoría desde la lista de detalles para abrir sus propiedades, tareas y subsecciones. Las vistas se adaptan a pantalla táctil y a las áreas seguras del dispositivo. La app instalada conserva la interfaz para abrirla sin conexión. El service worker se registra en el build de producción; el servidor Vite de desarrollo no incluye este comportamiento offline. Las peticiones de cuenta y base de datos nunca se guardan en la caché del service worker; los cambios se guardan primero en el navegador y se sincronizan al volver la conexión.

## Publicar en Railway (app web + API + PostgreSQL)

Producción actual: <https://kefai-task.up.railway.app>

El repositorio trae `railway.json` y `Dockerfile.api` en la raíz: Railway compila la app web (Vite + PWA) y la sirve desde el mismo servicio que la API de Django, bajo un único dominio. Además **aplica las migraciones antes de cada despliegue** (crea y actualiza las tablas de usuarios, espacios de trabajo e historial) y comprueba `/api/health/`.

1. En <https://railway.com> crea un proyecto: **New Project → Deploy from GitHub repo → `Sai1ss/KEFAI`** (conecta la cuenta Sai1ss si lo pide).
2. Deja **Settings → Source → Root Directory vacío** (se construye desde la raíz con `Dockerfile.api`; no hace falta tocar Config-as-code).
3. En el lienzo del proyecto: **+ Create → Database → PostgreSQL**. Railway crea la base de datos con su usuario y contraseña.
4. En el servicio de la API → **Variables**, añade:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (referencia a la base; usa la red privada de Railway).
   - `DJANGO_SECRET_KEY` = una clave larga y aleatoria (50+ caracteres).
   - `DEBUG` = `0`
   - `DJANGO_ALLOWED_HOSTS` = tu dominio propio, por ejemplo `kefaitask.com,www.kefaitask.com` (cada dominio permitido también es origen de confianza para CSRF).
5. **Settings → Networking → Generate Domain**. Railway asigna algo como `kefai-production.up.railway.app`; ese dominio se añade solo a los hosts permitidos.
6. Comprueba `https://TU-DOMINIO.up.railway.app/api/health/` → `{"status": "ok"}`.
7. Dominio propio: **Settings → Networking → Custom Domain**, crea en tu proveedor de DNS los registros que indica Railway (CNAME y TXT `_railway-verify`) y añade el dominio a `DJANGO_ALLOWED_HOSTS`. La app web ya va incluida en el mismo servicio.

Para crear un administrador: en Railway, servicio de la API → **⋯ → Shell** (o `railway run`) y ejecuta `python manage.py createsuperuser`.

## Código fuente

1. Crea un repositorio **privado** vacío en <https://github.com/new> (sin README ni .gitignore).
2. En esta carpeta:

   ```powershell
   git remote add origin https://github.com/TU-USUARIO/kefai.git
   git push -u origin main
   ```

   La primera vez Git abrirá el navegador para iniciar sesión en GitHub. `.env`, la base SQLite local, `node_modules` y los respaldos están excluidos por `.gitignore`.

## Publicar en App Store y Google Play

La versión actual es una aplicación web instalable (PWA); **todavía no incluye proyectos nativos de iOS/Android ni está lista para subirse a las tiendas**. Capacitor es una opción para empaquetar el frontend React, pero una envoltura web sin experiencia móvil propia puede no superar la revisión de Apple (guía 4.2, funcionalidad mínima). Las tiendas revisan y deciden cada publicación; seguir estos pasos no garantiza aprobación.

### 1. Preparar el servicio público

1. Registra un dominio propio y configura el DNS a un hosting/VPS permanente. Publica frontend y backend con HTTPS y PostgreSQL, siguiendo la sección de despliegue de arriba; no uses `localhost`, Vite ni el servidor Django de desarrollo como backend de producción.
2. Ahora el frontend llama a `/api` en el mismo origen y utiliza cookies de sesión/CSRF `same-origin`. En una app nativa empaquetada, `/api` apuntaría al propio WebView, no a tu servidor. Antes de compilar, hay que configurar la URL pública de la API y resolver de forma segura credenciales, cookies, CORS/CSRF y dominio permitido; probar login, sincronización y sesiones en iOS y Android.
3. Publica una política de privacidad accesible por URL que describa cuentas, correo, datos del workspace, almacenamiento local, sincronización, retención, respaldo y cómo solicitar la eliminación.
4. Implementa eliminación de cuenta y datos desde la app y un enlace web para solicitarla. Este flujo/endpoint aún no existe en el backend; es requisito de las políticas de cuenta de Apple y Google Play para apps que permiten crear cuentas.

### 2. Identidad y proyectos móviles

1. Decide el identificador permanente de la app antes de generar los proyectos nativos: un ID inverso de un dominio que controles, por ejemplo `cl.tudominio.kefai`. Será el **Bundle ID** de Apple y el `applicationId` de Android; no uses el ejemplo literalmente ni lo cambies después de publicar.
2. Una vez decidido el ID y resuelto el endpoint autenticado del backend, instala Capacitor en `frontend` siguiendo la [guía oficial](https://capacitorjs.com/docs/getting-started). La secuencia inicial para Android es:

   ```powershell
   cd frontend
   npm install @capacitor/core @capacitor/android
   npm install --save-dev @capacitor/cli
   npx cap init KEFAI cl.tudominio.kefai --web-dir dist
   npx cap add android
   npm run build
   npx cap sync
   ```

   Reemplaza `cl.tudominio.kefai` por el identificador real antes de ejecutar `cap init`. Para iOS añade `@capacitor/ios` y crea/sincroniza esa plataforma desde macOS. No configures `server.url` hacia una página web remota como sustituto de empaquetar la app.
3. Android se puede compilar en Windows con Android Studio/JDK/SDK configurados. Para iOS necesitas macOS y Xcode (en un Mac propio o un servicio Mac); Windows por sí solo no puede generar ni firmar el build para App Store.
4. Crea iconos nativos y pantallas de inicio en los tamaños requeridos por cada plataforma (el SVG PWA existente no basta para todos los recursos de tienda), capturas reales de los dispositivos, nombre, descripción y categoría. Prueba en móviles físicos, incluyendo conexión intermitente, restauración de sesión, conflictos y actualización.
5. Para que la app ofrezca valor nativo y tenga opciones de revisión, prioriza una experiencia móvil claramente diseñada y funciones útiles propias (por ejemplo, edición cómoda offline con cola de sincronización y notificaciones elegidas por el usuario), no solo mostrar el sitio dentro de un WebView.

### 3. Cuentas, pruebas y envío

- **Apple:** inscríbete en el [Apple Developer Program](https://developer.apple.com/programs/enroll/) como persona u organización; la membresía normalmente cuesta USD 99 por año (puede variar por país/moneda). En App Store Connect crea la ficha, completa privacidad y clasificación por edades, sube el build firmado y envíalo a revisión. Deja el backend operativo y proporciona al equipo revisor una cuenta de prueba y notas de acceso. Consulta las [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).
- **Google Play:** crea la cuenta de Play Console y completa la verificación de identidad. El registro tiene una tarifa única de USD 25; las cuentas personales nuevas pueden tener requisitos adicionales de prueba cerrada y verificación de dispositivo. Sube un Android App Bundle (`.aab`) firmado, completa la ficha, la sección Data safety, privacidad y eliminación de cuenta. Consulta los [requisitos de publicación](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en) y revisa el requisito vigente de [API objetivo](https://developer.android.com/google/play/requirements/target-sdk) al momento del envío.

El backend y dominio aún deben desplegarse, y el identificador nativo definitivo depende del dominio que elijas. No he creado los proyectos nativos todavía: primero hay que fijar ese ID y resolver el acceso autenticado desde WebView para evitar dejar una configuración de publicación incorrecta.

## Alternativa: servidor propio con Docker Compose

El despliegue propio usa Docker Compose, PostgreSQL y Caddy para obtener y renovar automáticamente el certificado HTTPS. Requiere una computadora/VPS encendida y un dominio cuyo DNS apunte a ella; permite el acceso desde cualquier red.

1. Instala Docker con Docker Compose y configura el DNS del dominio.
2. En la carpeta del proyecto, copia `.env.example` a `.env`.
3. Cambia `PUBLIC_DOMAIN` por tu dominio. Crea contraseñas aleatorias largas con letras y números para `POSTGRES_PASSWORD` y `DJANGO_SECRET_KEY`; evita caracteres especiales en la contraseña de PostgreSQL porque se usa en la URL de conexión.
4. Abre los puertos TCP `80` y `443` del firewall/router y ejecuta:

   ```powershell
   docker compose up -d --build
   ```

5. Abre `https://tu-dominio` y registra tu cuenta. Conserva `.env` fuera de Git y no reutilices esas claves en otros servicios.

PostgreSQL conserva sus datos en un volumen Docker y el servicio genera respaldos diarios en `backups/`. Los respaldos contienen información personal: restringe el acceso a esa carpeta, copia los respaldos cifrados a otra ubicación y establece una política de retención adecuada. Un volumen o respaldo en la misma máquina no protege contra la pérdida total de esa máquina.

El frontend, API y base de datos no deben publicarse por separado en puertos abiertos. Caddy es la única entrada pública y fuerza el uso del dominio HTTPS para sesiones y CSRF.

## Cuenta, privacidad y sincronización

- Cada cuenta tiene un único documento privado; las rutas de la API requieren sesión autenticada y no exponen los endpoints anteriores sin aislamiento por usuario.
- Las contraseñas las valida Django y se guardan con el hasher de Django, nunca en texto plano. La sesión viaja en cookie `HttpOnly`, `SameSite=Lax`, y las operaciones de escritura requieren CSRF.
- El frontend conserva primero una copia local por cuenta. En cuanto hay conexión, sube el documento completo mediante autosincronización y consulta actualizaciones de otros dispositivos cada 12 segundos.
- Cada guardado lleva una revisión. Si dos dispositivos cambian el workspace a la vez, el servidor rechaza la versión obsoleta en lugar de sobrescribirla; puedes conservar la copia del servidor o la de este dispositivo. Usa **Exportar** antes de resolver si quieres un respaldo descargable.
- Si se abre la app sin conexión, ofrece continuar explícitamente con la última copia guardada de la cuenta en ese navegador. Los cambios quedan marcados como locales y se sincronizan —o muestran un conflicto si otro dispositivo avanzó— al volver a conectar.
- La copia local del workspace y el identificador de la última cuenta se guardan en el almacenamiento del navegador, que no está cifrado por la app. Protege el dispositivo con su bloqueo de pantalla y no uses esta función en equipos compartidos.
- El rebranding a KEFAI conserva intencionalmente el prefijo interno anterior de almacenamiento del navegador y los nombres técnicos de la base de datos para no perder los datos ni romper despliegues existentes.
- **Historial en la nube:** el servidor guarda automáticamente la versión anterior del espacio de trabajo antes de sobrescribirla (como máximo una copia cada 15 minutos; se conservan las 30 más recientes y una por día durante 30 días). Desde **Personalizar → Historial en la nube** puedes restaurar cualquiera; antes de restaurar se guarda también la versión actual.
- **Cuenta:** desde **Personalizar → Cuenta** puedes cambiar la contraseña, descargar todos tus datos en JSON y eliminar la cuenta (borra de forma permanente la cuenta, el espacio de trabajo y su historial).
- Tras 8 intentos fallidos de inicio de sesión desde el mismo dispositivo, el acceso a esa cuenta se bloquea 15 minutos.
- Moverse por el lienzo, hacer zoom o filtrar no cuenta como cambio: no se sincroniza ni provoca conflictos entre dispositivos.
- Las cuentas son privadas, no compartidas. Usa una contraseña única y respaldos para recuperar el acceso. Este despliegue no incluye correo de recuperación de contraseña; habilítalo con un proveedor SMTP de confianza antes de ofrecer cuentas a otras personas.
- Si ya hay trabajo guardado en el navegador, al iniciar sesión se pregunta antes de copiarlo a la cuenta. La copia local no se borra al importarla.
- **Continuar solo en este dispositivo** no sincroniza. Puedes conectar una cuenta más tarde.

## Organización mensual y personalización

- Guarda el mes actual como plantilla y crea el siguiente cuando quieras. Cada periodo conserva su propio historial; las tareas nuevas comienzan pendientes y las fechas se ajustan al mismo día del mes nuevo o al último día disponible.
- Las nuevas categorías y subsecciones reciben acentos de color distintos; cada una se puede personalizar desde su panel de detalles, también con un color elegido libremente.
- **Personalizar** permite elegir paletas, acentos personalizados, cuadrícula, reducción de movimiento y visibilidad de tareas completadas. Los fondos de las paletas se mantienen ajustados para legibilidad. Estos ajustes pertenecen al documento del usuario y se sincronizan.
- Arrastra las tarjetas, redimensiónalas, anida subsecciones y organiza cada mes sin perder versiones anteriores.
- Exporta o importa un respaldo JSON desde la barra de herramientas.

## Desarrollo y comprobaciones

Frontend:

```powershell
cd frontend
npm run build
```

Backend:

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test
```

La API de desarrollo usa SQLite. El despliegue Compose utiliza PostgreSQL y falla al iniciar si faltan las claves seguras o el dominio permitido.
