@echo off
setlocal

pushd "%~dp0.."

echo.
echo === DevKit Manual npm Publish ===
echo.

for /f "delims=" %%v in ('node -p "require('./package.json').version"') do set PKG_VERSION=%%v
echo Package: @nocap-lab/devkit@%PKG_VERSION%
echo.

echo [1/5] Checking npm authentication...
call npm whoami >nul 2>&1
if errorlevel 1 (
  echo Not logged in. Starting npm login...
  call npm login
  if errorlevel 1 goto :fail
)
for /f "delims=" %%u in ('npm whoami') do set NPM_USER=%%u
echo Logged in as: %NPM_USER%
echo.

echo [2/5] Running syntax, test, and docs checks...
call npm run check
if errorlevel 1 goto :fail
call npm test
if errorlevel 1 goto :fail
call npm run docs:check
if errorlevel 1 goto :fail
echo.

echo [3/5] Previewing npm tarball...
call npm pack --dry-run
if errorlevel 1 goto :fail
echo.

set /p CONFIRM=Publish @nocap-lab/devkit@%PKG_VERSION% to npm? [y/N]: 
if /I not "%CONFIRM%"=="y" if /I not "%CONFIRM%"=="yes" (
  echo Cancelled. Nothing was published.
  popd
  exit /b 0
)

echo.
echo [4/5] Publishing to npm (browser/OTP 2FA prompt may open)...
call npm publish
if errorlevel 1 goto :fail
echo.

echo [5/5] Verifying live npm version...
call npm view @nocap-lab/devkit version
popd
exit /b 0

:fail
echo.
echo Publish stopped because a step failed.
popd
exit /b 1
