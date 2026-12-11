# Ark ImageGenStudio

Ark Image Studio v2: a React + Konva + GridStack image-generation and asset-management studio backed by a local FastAPI / SQLite (WAL + FTS5) server and optional Windows PyWebView2 desktop shell.

For full architectural details (endpoints, SQLite schema, Reference Vault, lineage, clipboard, Firefox bridge, and local master ecosystem mapping), see [docs/LOCAL_RUNTIME_ARCHITECTURE.md](docs/LOCAL_RUNTIME_ARCHITECTURE.md).

## Browser preview

[Open Ark Studio preview](https://single-spider.github.io/Ark-ImageGenStudio/)

The GitHub Pages site runs in static mock mode (no FastAPI backend, provider calls, or local filesystem access).

---

## Quickstart: Local Full-Stack Development

### Prerequisites
- **Node.js 22+** and `npm`
- **Python 3.11+**

### 1. Install frontend and Python backend dependencies

```sh
cd frontend
npm ci
npm run build
cd ..

python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

For the Windows PyWebView2 desktop window (`desktop_v2.py`), install `pip install -r requirements-desktop.txt` instead.

### 2. Run with an isolated synthetic test library (recommended for dev & testing)

Never risk touching `~/.ark-image-studio` or `~/Downloads/Images` during development. Launch the backend with synthetic PIL images, lineage edges, tags, and vault metadata in a temporary directory:

```sh
python scripts/synthetic_studio.py --port 8688 --no-token
```

Then open `http://127.0.0.1:8688/` in any browser (requires `frontend/dist` from `npm run build`).

To use Vite HMR on port `5173` against the synthetic backend:

```sh
# Terminal 1
python scripts/synthetic_studio.py --port 8688 --token dev-token

# Terminal 2
cd frontend && npm run dev
# Open http://127.0.0.1:5173/?apiPort=8688&token=dev-token
```

### 3. Run against your real local library

```sh
# Serves built frontend + local ~/.ark-image-studio and ~/Downloads/Images
uvicorn backend.app:app --host 127.0.0.1 --port 8688
```

Or on Windows with the native PyWebView2 shell:

```powershell
python desktop_v2.py        # uses frontend/dist
python desktop_v2.py --dev  # pairs with Vite dev server on :5173
```

---

## Smoke Tests & Browser Screenshots

### Backend & API smoke tests (isolated temp dirs)
```sh
python scripts/smoke_test_backend.py
python -m compileall -q backend desktop_v2.py native_bridge image_library.py scripts
python native_bridge/test_policy.py
```

### Headless browser screenshots with live FastAPI + synthetic images
```sh
cd frontend
npm run build
npm install --no-save --package-lock=false playwright@1.56.1
npx playwright install chromium
node scripts/backend-visual-smoke.mjs
```
Captures and `report.json` are written to `frontend/visual-review-backend/`. For mock-mode multi-viewport visual regression, run `node scripts/visual-review.mjs` (see [docs/VISUAL_REVIEW.md](docs/VISUAL_REVIEW.md)).

---

## Repository Layout

- `image_library.py`: Shared path, ID, atomic JSON, path-containment, and heartbeat contract compatible with Ark v1 and `download_sorter.py`.
- `backend/`: FastAPI app (`app.py`), SQLite WAL/FTS5 store (`db.py`), async generation queue & WebSocket bus (`jobs.py`).
- `frontend/`: Vite + React 19 + TypeScript + Konva 10 + GridStack 12 application (`npm run build` outputs `frontend/dist/`). Note: the legacy root `src/` folder is not used by the Vite build.
- `desktop_v2.py`: Windows PyWebView2 desktop launcher.
- `scripts/synthetic_studio.py` & `scripts/smoke_test_backend.py`: Isolated synthetic test launcher and API/WebSocket smoke test suite.
- `extension/firefox/` & `native_bridge/`: Experimental Firefox Local Bridge (see [docs/FIREFOX_LOCAL_BRIDGE.md](docs/FIREFOX_LOCAL_BRIDGE.md)).
