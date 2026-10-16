@echo off
setlocal
set "PROJECT_DIR=%~dp0"
set "BACKEND_DIR=%PROJECT_DIR%backend"
set "FRONTEND_DIR=%PROJECT_DIR%frontend"

where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js LTS. Instala Node.js desde https://nodejs.org/ y vuelve a intentarlo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo No se encontro npm. Reinstala Node.js LTS y asegurate de incluir npm.
  pause
  exit /b 1
)

where py >nul 2>nul
if errorlevel 1 (
  echo No se encontro Python 3. Instala Python 3.12 o superior y vuelve a intentarlo.
  pause
  exit /b 1
)

if not exist "%BACKEND_DIR%\.venv\Scripts\python.exe" (
  echo Preparando el entorno de la API...
  py -3 -m venv "%BACKEND_DIR%\.venv"
  if errorlevel 1 (
    echo No se pudo crear el entorno de Python.
    pause
    exit /b 1
  )
)

echo Comprobando dependencias del servidor...
"%BACKEND_DIR%\.venv\Scripts\python.exe" -m pip install -r "%BACKEND_DIR%\requirements.txt"
if errorlevel 1 (
  echo No se pudieron instalar las dependencias del servidor.
  pause
  exit /b 1
)

echo Preparando la base de datos local...
"%BACKEND_DIR%\.venv\Scripts\python.exe" "%BACKEND_DIR%\manage.py" migrate --noinput
if errorlevel 1 (
  echo No se pudo preparar la base de datos.
  pause
  exit /b 1
)

if not exist "%FRONTEND_DIR%\node_modules" (
  echo Instalando dependencias de la aplicacion...
  pushd "%FRONTEND_DIR%"
  call npm install
  if errorlevel 1 (
    popd
    echo No se pudieron instalar las dependencias del frontend.
    pause
    exit /b 1
  )
  popd
)

start "KEFAI API" "%BACKEND_DIR%\.venv\Scripts\python.exe" "%BACKEND_DIR%\manage.py" runserver 0.0.0.0:8000
pushd "%FRONTEND_DIR%"
call npm run dev -- --host 0.0.0.0 --open
set "EXIT_CODE=%ERRORLEVEL%"
popd
exit /b %EXIT_CODE%
