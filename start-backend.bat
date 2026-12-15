@echo off
cd /d "%~dp0"
if not exist .venv (
  python -m venv .venv
  .venv\Scripts\python.exe -m pip install --upgrade pip
  .venv\Scripts\python.exe -m pip install -r backend\requirements.txt
)
.venv\Scripts\python.exe -m uvicorn --app-dir backend app:app --port 8000
pause
