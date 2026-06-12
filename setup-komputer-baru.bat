@echo off
chcp 65001 >nul
echo ================================================
echo   SETUP INVENTARIS InvenTrack - Komputer Baru
echo ================================================
echo.

:: --- Cek Node.js ---
echo [1/5] Memeriksa Node.js...
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js tidak ditemukan!
    echo Silakan install dari: https://nodejs.org (pilih LTS)
    pause
    exit /b 1
)
for /f "tokens=*" %%i in ('node --version') do echo       Node.js: %%i

:: --- Cek npm ---
npm --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] npm tidak ditemukan!
    pause
    exit /b 1
)

echo.
echo [2/5] Install dependencies...
call npm run install-all
if %errorlevel% neq 0 (
    echo [ERROR] Gagal install dependencies!
    pause
    exit /b 1
)
echo       Dependencies OK

echo.
echo [3/5] Memeriksa konfigurasi .env...
if not exist "server\.env" (
    echo       File .env tidak ditemukan, membuat dari template...
    copy "server\.env.example" "server\.env" >nul 2>&1
    echo [PERHATIAN] Harap edit file server\.env sesuai konfigurasi MySQL komputer ini!
    echo Buka: server\.env
    notepad "server\.env"
) else (
    echo       File .env ditemukan
)

echo.
echo [4/5] Build frontend...
call npm run build
if %errorlevel% neq 0 (
    echo [ERROR] Build frontend gagal!
    pause
    exit /b 1
)
echo       Build OK

echo.
echo [5/5] Setup selesai!
echo.
echo ================================================
echo   CARA MENJALANKAN APLIKASI:
echo ================================================
echo.
echo   Jalankan perintah berikut:
echo      npm start
echo.
echo   Lalu buka browser di: http://localhost:5000
echo.
echo   Untuk akses dari jaringan, gunakan IP komputer ini.
echo   Cek IP dengan perintah: ipconfig
echo.
pause

