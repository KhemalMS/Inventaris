@echo off
chcp 65001 >nul
title Inventaris InvenTrack - Server

echo.
echo  ================================================
echo    INVENTARIS InvenTrack - Server Manager
echo  ================================================
echo.

:: --- Matikan proses node lama jika ada ---
echo  [1/3] Memeriksa proses Node.js yang berjalan...
taskkill /F /IM node.exe >nul 2>&1
if %errorlevel% equ 0 (
    echo        Server lama dihentikan.
) else (
    echo        Tidak ada server lama yang berjalan.
)
echo.

:: --- Tampilkan IP jaringan ---
echo  [2/3] Alamat IP komputer ini (untuk akses dari jaringan):
echo.
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
    set ip=%%a
    set ip=!ip: =!
    echo           http://%%a:5000
)
for /f "tokens=1-2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do echo        http:%%b:5000
echo.
echo        Akses lokal   : http://localhost:5000
echo.

:: --- Jalankan server ---
echo  [3/3] Menjalankan server...
echo  ================================================
echo.

cd /d "%~dp0"
node server/index.js

echo.
echo  ================================================
echo    Server dihentikan.
echo  ================================================
echo.
pause

