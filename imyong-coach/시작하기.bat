@echo off
chcp 65001 >nul
rem ============================================================
rem  임용 2차 AI 코치 실행 도우미 (Windows)
rem  더블클릭하면 다음을 차례로 합니다.
rem   1. git으로 받은 폴더면 최신 버전 받기
rem   2. 처음이거나 프로그램 구성이 바뀌었으면 설치
rem   3. API 키 파일 준비 (이 컴퓨터의 %APPDATA%\imyong-coach 에 보관한 키를 불러옴)
rem   4. 처음이거나 업데이트 후면 실사용 모드로 준비(빌드)
rem   5. 프로그램을 켜고 브라우저 열기
rem  주의: 첫 두 줄(echo off, chcp)보다 앞에 한글을 두지 마세요.
rem ============================================================
setlocal
cd /d "%~dp0"
title 임용 2차 AI 코치

echo.
echo  ==========================================
echo    임용 2차 AI 코치를 준비합니다
echo  ==========================================
echo.

if not exist "package.json" goto :not_extracted

where node >nul 2>nul
if errorlevel 1 goto :no_node
rem Node.js 22.13 이상만 통과 (Node 20은 지원이 끝났고, AI 연결·점검 도구가 22 이상을 요구)
node -e "var v=process.versions.node.split('.').map(Number);process.exit(v[0]>22||(v[0]===22&&v[1]>=13)?0:1)"
if errorlevel 1 goto :old_node

rem ── 이미 켜져 있으면 브라우저만 열기
where curl >nul 2>nul
if errorlevel 1 goto :update
curl -sf -o nul -m 2 http://127.0.0.1:3000/api/gemini/config
if errorlevel 1 goto :update
echo  프로그램이 이미 켜져 있어요. 브라우저를 엽니다.
start "" http://localhost:3000
timeout /t 3 >nul
exit /b 0

:update
rem ── git으로 받은 폴더면 최신 버전 받기 (ZIP으로 받았다면 업데이트.bat을 쓰세요)
if /i "%~1"=="--pulled" goto :deps
if exist "..\.git" goto :git_pull
if exist ".git" goto :git_pull
goto :deps

:git_pull
where git >nul 2>nul
if errorlevel 1 goto :deps
echo  [1/5] 최신 버전을 확인합니다...
rem 업데이트로 이 파일 자체가 바뀔 수 있어서, 받은 뒤에는 새 파일로 처음부터 다시 시작합니다.
rem (cmd는 실행 중인 bat 파일을 한 줄씩 다시 읽기 때문에 반드시 같은 줄에 두어야 함)
git pull --ff-only && "%~f0" --pulled
echo  [!] 업데이트를 받지 못했어요. 인터넷 연결을 확인하세요. 지금 버전으로 계속합니다.
echo.

:deps
if not exist "node_modules\next\package.json" goto :install
node scripts\build-stamp.mjs deps-check
if errorlevel 1 goto :install
goto :env

:install
echo  [2/5] 필요한 프로그램을 설치합니다. 처음이거나 업데이트 후에만 해요. 1~3분쯤 걸려요...
echo.
rem npm ci: 설치 목록(package-lock.json)을 고쳐 쓰지 않아 다음 git pull과 충돌하지 않음. 실패하면 npm install로
call npm ci
if not errorlevel 1 goto :installed
call npm install
if errorlevel 1 goto :install_failed

:installed
node scripts\build-stamp.mjs deps-write
echo.

:env
set "KEY_DIR=%APPDATA%\imyong-coach"
set "KEY_BACKUP=%APPDATA%\imyong-coach\env.local"
if exist ".env.local" goto :check_key
if not exist "%KEY_BACKUP%" goto :new_key
copy /y "%KEY_BACKUP%" ".env.local" >nul
echo  [3/5] 이 컴퓨터에 보관해 둔 API 키 설정을 불러왔어요.
goto :check_key

:new_key
copy /y ".env.example" ".env.local" >nul
echo  [3/5] API 키 파일을 만들었어요. 곧 메모장이 열리면
echo        GEMINI_API_KEY= 바로 뒤에 키를 붙여 넣고, 저장한 다음 메모장을 닫으세요.
notepad ".env.local"

:check_key
findstr /r /c:"^GEMINI_API_KEY=[A-Za-z0-9_-]" ".env.local" >nul
if errorlevel 1 goto :empty_key
if not exist "%KEY_DIR%" mkdir "%KEY_DIR%"
copy /y ".env.local" "%KEY_BACKUP%" >nul
goto :build

:empty_key
echo  [!] .env.local 파일에 API 키가 비어 있어요. 화면은 열리지만 AI 분석은 할 수 없어요.
echo      키를 넣으려면 이 창을 닫고 notepad .env.local 로 연 뒤 다시 실행하세요.
echo.

:build
node scripts\build-stamp.mjs build-check
if not errorlevel 1 goto :run
echo  [4/5] 프로그램을 준비합니다. 처음이거나 업데이트 후에만 해요. 1~2분쯤 걸려요...
echo.
call npm run build
if errorlevel 1 goto :build_failed
node scripts\build-stamp.mjs build-write
echo.

:run
echo  [5/5] 프로그램을 켭니다. 준비되면 브라우저가 자동으로 열려요.
echo        이 검은 창을 닫으면 프로그램이 꺼집니다. 다 쓴 뒤에 닫으세요.
echo        브라우저 주소는 항상 http://localhost:3000 으로 열어 주세요.
echo.
call :open_browser
call npm run start
echo.
echo  프로그램이 꺼졌어요. 다시 쓰려면 이 파일을 다시 실행하세요.
echo  (켜지자마자 꺼졌다면 다른 프로그램이 3000번 포트를 쓰고 있을 수 있어요. 컴퓨터를 다시 시작해 보세요.)
pause
exit /b 0

:build_failed
echo.
echo  [!] 준비(빌드) 중 문제가 생겨 개발 모드로 켭니다. 조금 느릴 수 있어요.
echo      위에 나온 오류 메시지를 캡처해서 알려 주세요.
echo.
call :open_browser
call npm run dev
pause
exit /b 1

:open_browser
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 180; $i++) { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 -Uri 'http://127.0.0.1:3000/' | Out-Null; break } catch { Start-Sleep -Seconds 1 } }; Start-Process 'http://localhost:3000'"
exit /b 0

:not_extracted
echo  [!] 필요한 파일을 찾지 못했어요. ZIP 파일 안에서 바로 실행했다면,
echo      먼저 ZIP의 압축을 모두 푼 뒤 imyong-coach 폴더 안의 이 파일을 실행하세요.
pause
exit /b 1

:no_node
echo  [!] Node.js가 설치되어 있지 않아요.
echo      열리는 nodejs.org 페이지에서 LTS 버전을 내려받아 설치한 뒤 이 파일을 다시 실행하세요.
start "" "https://nodejs.org/ko/download"
pause
exit /b 1

:old_node
echo  [!] 설치된 Node.js 버전이 낮아요. 22.13 이상이 필요해요(24 LTS 권장).
echo      열리는 nodejs.org 페이지에서 LTS 버전을 내려받아 설치한 뒤 이 파일을 다시 실행하세요.
start "" "https://nodejs.org/ko/download"
pause
exit /b 1

:install_failed
echo.
echo  [!] 설치에 실패했어요. 위에 나온 오류 메시지를 캡처해서 알려 주세요.
echo      학교 인터넷이 막혀 있을 수 있으니 다른 네트워크에서도 시도해 보세요.
pause
exit /b 1
