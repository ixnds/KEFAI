from pathlib import Path
from os import environ
from urllib.parse import parse_qs, unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent.parent

# En una plataforma de despliegue (Railway/Render) DEBUG queda apagado salvo que
# se pida explícitamente: nunca se muestran páginas de error internas al público.
ON_PLATFORM = bool(environ.get('RAILWAY_ENVIRONMENT_NAME') or environ.get('RENDER'))
DEBUG = environ.get('DEBUG', '0' if ON_PLATFORM else '1') == '1'
SECRET_KEY = environ.get('DJANGO_SECRET_KEY', 'local-development-only-change-before-deploy')
if not DEBUG and SECRET_KEY == 'local-development-only-change-before-deploy':
    raise RuntimeError('DJANGO_SECRET_KEY debe configurarse antes de desplegar.')
ALLOWED_HOSTS = ['*'] if DEBUG else [
    host.strip()
    for host in environ.get('DJANGO_ALLOWED_HOSTS', '').split(',')
    if host.strip()
]
# Railway y Render publican el dominio asignado al servicio en estas variables.
PLATFORM_HOSTNAMES = [
    hostname
    for hostname in (environ.get('RAILWAY_PUBLIC_DOMAIN'), environ.get('RENDER_EXTERNAL_HOSTNAME'))
    if hostname
]
if not DEBUG:
    ALLOWED_HOSTS.extend(PLATFORM_HOSTNAMES)
    if environ.get('RAILWAY_ENVIRONMENT_NAME'):
        # Railway comprueba /api/health/ con este Host al desplegar.
        ALLOWED_HOSTS.append('healthcheck.railway.app')
if not DEBUG and not ALLOWED_HOSTS:
    raise RuntimeError('DJANGO_ALLOWED_HOSTS debe incluir el dominio público de KEFAI.')

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'workspace_app',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'workspace_app.middleware.SlidingSessionMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'workspace_project.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'workspace_project.wsgi.application'

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': BASE_DIR / 'db.sqlite3',
    },
}


def database_sslmode(parsed):
    """`sslmode` de la URL si viene; si no, SSL obligatorio salvo en redes privadas."""
    requested = parse_qs(parsed.query).get('sslmode')
    if requested:
        return requested[0]
    hostname = parsed.hostname or ''
    if hostname in ('database', 'db', 'localhost', '127.0.0.1') or hostname.endswith('.railway.internal'):
        return 'prefer'
    return 'require'


database_url = environ.get('DATABASE_URL')
if ON_PLATFORM and not database_url and not environ.get('ALLOW_SQLITE_IN_PRODUCTION'):
    # SQLite dentro de un contenedor se borra en cada despliegue: perderíamos cuentas y datos.
    raise RuntimeError(
        'Falta DATABASE_URL. En Railway añade al servicio la variable '
        'DATABASE_URL = ${{Postgres.DATABASE_URL}} para usar la base de datos PostgreSQL.'
    )
if database_url:
    parsed_database = urlparse(database_url)
    if parsed_database.scheme in ('postgres', 'postgresql'):
        DATABASES['default'] = {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': unquote(parsed_database.path.lstrip('/')),
            'USER': unquote(parsed_database.username or ''),
            'PASSWORD': unquote(parsed_database.password or ''),
            'HOST': parsed_database.hostname or '',
            'PORT': parsed_database.port or 5432,
            'CONN_MAX_AGE': 60,
            'CONN_HEALTH_CHECKS': True,
            'OPTIONS': {'sslmode': database_sslmode(parsed_database)},
        }
    else:
        raise RuntimeError('DATABASE_URL debe usar PostgreSQL.')

# Cada dominio permitido (p. ej. kefaitask.com) es también un origen de confianza para CSRF.
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in environ.get('ALLOWED_ORIGINS', '').split(',')
    if origin.strip()
]
CSRF_TRUSTED_ORIGINS = [
    f'https://{hostname.lstrip(".")}'
    for hostname in ALLOWED_HOSTS
    if hostname != '*' and hostname != 'healthcheck.railway.app'
] + [
    origin.strip()
    for origin in environ.get('DJANGO_CSRF_TRUSTED_ORIGINS', '').split(',')
    if origin.strip()
] + ALLOWED_ORIGINS
# "Mantener sesión iniciada": 180 días, renovados cada día de uso (SlidingSessionMiddleware).
SESSION_COOKIE_AGE = 60 * 60 * 24 * 180
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_SAMESITE = 'Lax'
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = 'DENY'
DATA_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
SECURE_SSL_REDIRECT = not DEBUG
# El chequeo de salud del hosting llega por HTTP interno.
SECURE_REDIRECT_EXEMPT = [r'^api/health/?$', r'^api/system/health/?$']
SECURE_HSTS_SECONDS = 31536000 if not DEBUG else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = not DEBUG
SECURE_HSTS_PRELOAD = not DEBUG
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'

# Caché en memoria del proceso: suficiente para el límite de intentos en una sola instancia.
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'kefai',
    },
}

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STORAGES = {
    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
    'staticfiles': {
        'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage'
        if not DEBUG else 'django.contrib.staticfiles.storage.StaticFilesStorage',
    },
}

# App web (build de Vite) servida por el mismo servicio: un solo dominio para la
# app y la API. Dockerfile.api la copia en frontend_dist/; en desarrollo no existe
# y el frontend se sirve con Vite.
FRONTEND_DIST = Path(environ.get('FRONTEND_DIST', BASE_DIR / 'frontend_dist'))
if FRONTEND_DIST.is_dir():
    WHITENOISE_ROOT = FRONTEND_DIST
    WHITENOISE_MIMETYPES = {'.webmanifest': 'application/manifest+json'}

    def WHITENOISE_IMMUTABLE_FILE_TEST(path, url):  # noqa: N802 (nombre de ajuste de WhiteNoise)
        # Vite añade un hash al nombre de todo lo que hay en /assets/.
        return url.startswith('/assets/')

    def WHITENOISE_ADD_HEADERS_FUNCTION(headers, path, url):  # noqa: N802
        # El documento, el service worker y el manifiesto siempre se revalidan
        # para que las actualizaciones de la PWA lleguen enseguida.
        if url in ('/', '/index.html', '/sw.js', '/manifest.webmanifest') or url.startswith('/workbox-'):
            headers['Cache-Control'] = 'no-cache'

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {'console': {'class': 'logging.StreamHandler'}},
    'root': {'handlers': ['console'], 'level': environ.get('DJANGO_LOG_LEVEL', 'WARNING')},
}
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Configuración del ecosistema KEFAI Jarvis (Gemini API + tokens sin secretos hardcodeados).
KEFAI_VERSION = environ.get('KEFAI_VERSION', '2.0.0-jarvis')
GEMINI_MODEL = environ.get('GEMINI_MODEL', 'gemini-4-hydrogen')
KEFAI_LAST_HUB_SYNC = environ.get('KEFAI_LAST_HUB_SYNC', '')

# Recuperación de contraseña con enlace seguro de un solo uso (caduca en 60 minutos).
PASSWORD_RESET_TIMEOUT = 60 * 60
EMAIL_HOST_USER = environ.get('EMAIL_HOST_USER', environ.get('GMAIL_IMAP_USER', '')).strip()
EMAIL_HOST_PASSWORD = environ.get('EMAIL_HOST_PASSWORD', environ.get('GMAIL_APP_PASSWORD', '')).strip()
EMAIL_HOST = environ.get('EMAIL_HOST', 'smtp.gmail.com' if EMAIL_HOST_USER else '').strip()
EMAIL_PORT = int(environ.get('EMAIL_PORT', '587'))
EMAIL_USE_TLS = environ.get('EMAIL_USE_TLS', '1') != '0'
EMAIL_TIMEOUT = 10
DEFAULT_FROM_EMAIL = environ.get(
    'DEFAULT_FROM_EMAIL',
    f'KEFAI <{EMAIL_HOST_USER}>' if EMAIL_HOST_USER else 'KEFAI <no-reply@kefai.app>',
)
EMAIL_BACKEND = environ.get(
    'EMAIL_BACKEND',
    'django.core.mail.backends.smtp.EmailBackend'
    if (EMAIL_HOST and EMAIL_HOST_USER and EMAIL_HOST_PASSWORD)
    else 'django.core.mail.backends.console.EmailBackend',
)

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_RENDERER_CLASSES': [
        'rest_framework.renderers.JSONRenderer',
    ],
}
