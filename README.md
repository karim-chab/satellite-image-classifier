# GeoScene Classifier

A computer-vision web app for satellite imagery. Upload a satellite / Google Earth / Google Maps screenshot and get its scene class (45 NWPU-RESISC45 classes: airport, beach, forest, harbor, stadium, ...).

- Backend: FastAPI + Keras 3 running on **PyTorch** (no TensorFlow needed, works on Windows).
- Frontend: React + Vite + TypeScript.

## Project layout
```
backend/    FastAPI service (POST /predict, GET /health) + tests
frontend/   React + TypeScript (Vite) UI
model/      resisc45_model.keras, the trained CNN (~22 MB, committed directly)
training/   Kaggle notebooks used to train and export the model
```

## 1. Model
The trained model is already in `model/resisc45_model.keras`. If you retrain, drop the new `resisc45_model.keras` (and its `resisc45_model.json` class list, if exported) into `model/`.

Optional: put sample images in `frontend/public/samples/`.

## 2. Run (Windows, needs Python 3.10–3.13 and Node 20+)
Double-click **start-backend.bat**. First run installs everything (a few minutes). Wait for `Uvicorn running on http://127.0.0.1:8000`.

Double-click **start-frontend.bat**. Then open http://localhost:5173

Next times: just double-click the two files again.

## 2b. Run on macOS (Apple Silicon or Intel)
Open **MAC-START-HERE.txt** for the step-by-step version. Short version:

1. Install Python 3.12 (python.org or `brew install python@3.12`) and Node.js LTS (nodejs.org or `brew install node@22`).
2. Once, in Terminal inside this folder: `chmod +x *.command && xattr -dr com.apple.quarantine .`
3. Double-click **start-backend.command**, wait for `Uvicorn running on http://127.0.0.1:8000`.
4. Double-click **start-frontend.command**. The browser opens http://localhost:5173.

Notes: on Apple Silicon the scripts force native arm64 Python (not Rosetta). On Intel Macs they install PyTorch 2.2.2 (the last Intel build), which needs Python 3.10 to 3.12.

## Manual commands (Windows PowerShell, in this folder)
```
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe -m uvicorn --app-dir backend app:app --port 8000
```
Second terminal:
```
cd frontend
npm install
npm run dev
```

## Manual commands (macOS Terminal, in this folder)
```
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python -m uvicorn --app-dir backend app:app --port 8000
```
Second terminal:
```
cd frontend
npm install
npm run dev
```

## Training
- `training/RESISC45_kaggle.ipynb`: Kaggle GPU training, saves an app-ready model at every best epoch.
- `training/RESISC45_crash_proof.ipynb`: same training with checkpointing so a Kaggle session crash doesn't lose progress.
- `training/RESISC45_CNN_Scene_Classification.ipynb`: the original training notebook.
- `training/RESISC45_export_only.ipynb`: turns an existing .keras into app files.
