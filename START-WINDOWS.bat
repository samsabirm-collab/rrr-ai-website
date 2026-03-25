@echo off
echo ================================================
echo  RRR AI Receptionists ^& Agents — Starting...
echo ================================================
node --version >nul 2>&1
IF %ERRORLEVEL% NEQ 0 (echo Node.js not found. Download at nodejs.org & pause & exit /b 1)
IF NOT EXIST "node_modules" (echo Installing... & npm install)
IF NOT EXIST ".env" (copy .env.example .env & echo Created .env — fill in your Stripe keys! & pause)
echo.
echo Server starting at http://localhost:3000
echo.
node server.js
pause
