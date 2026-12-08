@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在啟動本機網頁伺服器... 關閉這個視窗即停止。
where python >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080/
  python -m http.server 8080
  goto :eof
)
where py >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080/
  py -m http.server 8080
  goto :eof
)
where npx >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080/
  npx --yes http-server -p 8080 -c-1 .
  goto :eof
)
echo 找不到 Python 或 Node.js，請先安裝其中一個：
echo   https://www.python.org/downloads/
pause
