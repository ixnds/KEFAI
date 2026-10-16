# KEFAI

Workspace personal para organizar proyectos por meses, categorías, subsecciones y tareas. Está pensado para instalarse como app web en celular, tablet y computadora.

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
7. Dominio propio: **Settings → Networking → Custom Domain**, crea en tu proveedor de DNS los registros que indica Railway (CNAME y TXT `_railway-verify`) y añade el dominio a `DJANGO_ALLOWED_HOSTS`. No necesitas Vercel: la app web ya va incluida.

Para crear un administrador: en Railway, servicio de la API → **⋯ → Shell** (o `railway run`) y ejecuta `python manage.py createsuperuser`.

## Publicar gratis en Internet (Vercel + Render + Neon)

Arquitectura: **Vercel** sirve la app (rápida, CDN, HTTPS) y reenvía `/api` a la **API Django en Render**; los datos viven en **PostgreSQL de Neon**. Para el navegador todo ocurre en el mismo dominio, así que las cookies de sesión y CSRF funcionan sin CORS. Los tres tienen plan gratuito sin tarjeta.

> Limitación del plan gratuito de Render: la API se duerme tras 15 minutos sin uso y tarda unos 30-60 s en despertar. La app sigue funcionando con la copia local mientras tanto y sincroniza cuando la API responde.

1. **GitHub:** sube este proyecto a un repositorio privado (ver más abajo). Vercel y Render despliegan automáticamente con cada `git push` a `main`. GitHub Actions ejecuta el build y los tests (`.github/workflows/ci.yml`).
2. **Neon (base de datos):** crea una cuenta en <https://neon.tech>, crea un proyecto (región cercana, por ejemplo `AWS US East`) y copia la *connection string* (`postgresql://usuario:clave@ep-xxx.neon.tech/neondb?sslmode=require`).
3. **Render (API):** en <https://render.com> elige **New → Blueprint**, conecta el repositorio y Render leerá `render.yaml` (servicio `kefai-api`). Completa las variables que pide:
   - `DATABASE_URL`: la cadena de Neon.
   - `DJANGO_ALLOWED_HOSTS`: `kefai-api.onrender.com` (el dominio real que te asigne Render).
   - `DJANGO_CSRF_TRUSTED_ORIGINS`: `https://TU-APP.vercel.app` (lo sabrás en el paso 4; puedes volver a editarlo).
   - `DJANGO_SECRET_KEY` se genera solo.
   Comprueba que `https://kefai-api.onrender.com/api/health/` responde `{"status": "ok"}`.
4. **Vercel (app):** en <https://vercel.com> elige **Add New → Project**, importa el repositorio y en **Root Directory** selecciona `frontend`. Si Render te asignó un nombre distinto de `kefai-api.onrender.com`, cámbialo antes en `frontend/vercel.json`. Despliega y copia tu URL (`https://TU-APP.vercel.app`).
5. Vuelve a Render y pon esa URL en `DJANGO_CSRF_TRUSTED_ORIGINS` (si añades un dominio propio en Vercel, añádelo separado por coma).
6. Abre la URL de Vercel, crea tu cuenta y comparte el enlace. En el celular se instala como app desde el navegador (ver "Instalar en celular o tablet").

Para crear un administrador: en Render abre **Shell** del servicio y ejecuta `python manage.py createsuperuser`; el panel queda en `https://TU-APP.vercel.app/admin/`.

### Subir a GitHub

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

## Despliegue con HTTPS y PostgreSQL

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
