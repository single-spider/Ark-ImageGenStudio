# Ark Image Studio — Local Runtime Architecture & Handover Reference

This document gives GitHub-based developers full architectural context for the **Ark Image Studio** local master ecosystem and the standalone `Ark-ImageGenStudio` (v2) repository.

---

## 1. Local Master Ecosystem & Related Applications

The local master directory (`ImageGen Ui/`) hosts several interconnected applications sharing a common storage contract (`image_library.py`):

| Component | Entry / Files | Role |
|---|---|---|
| **Ark Studio v2 (this repo)** | `desktop_v2.py`, `backend/`, `frontend/` | React 19 + Konva 10 + GridStack 12 frontend backed by FastAPI, SQLite (WAL + FTS5), Watchdog, WebSocket events, and PyWebView2. |
| **Shared Storage & Identity** | `image_library.py` | Pure-stdlib contract defining `data_dir()`, `downloads_dir()`, `library_root()`, deterministic `library_id()`, `contained_file()`, `atomic_json()`, `heartbeat()`, `poll_interval()`, and `sorter_health()`. Vendored directly into this repo. |
| **Ark Studio v1 (Eel Web UI)** | `main.py`, `gallery_scan.py`, `web/index.html`, `web/gallery*.js` | Legacy Eel + Bottle desktop web app. Shares `~/.ark-image-studio` config/lineage/metadata and `Downloads/Images` folders with v2. Includes `split_image` panel splitting not yet ported to v2. |
| **Ark Studio v1 (PyWebView2)** | `desktop_app.py`, `desktop_bridge.py`, `web/desktop-bridge.js`, `ArkStudio.spec`, `build_desktop.ps1`, `installer/ArkStudio.iss` | Native WebView2 wrapper around `main.py` using a session-cookie WSGI gate (`LocalAssets`) and PyInstaller/Inno Setup packaging. |
| **Downloads Sorter Service** | `download_sorter.py`, `install_sorter.ps1`, `DOWNLOAD_SORTER.md` | Independent background Windows service (`pythonw`) using ONNX `anime-person-n.onnx` (`PersonDetector`, score >= 0.3) to move loose images in `Downloads` into `Source Images/` or `Others/`, writing per-file metadata to `library_metadata/<id>.json` and an atomic journal (`moves.jsonl`). Polls every `1s` when `studio-heartbeat.json` is fresh (<= 6s), else `5s`. |
| **Firefox Local Bridge** | `extension/firefox/`, `native_bridge/host.py`, `native_bridge/install.ps1` | Native Messaging bridge allowing the hosted GitHub Pages build (`https://single-spider.github.io/Ark-ImageGenStudio/`) to drive a local FastAPI instance in an explicitly approved Firefox tab. |
| **Earlier Legacy / Auxiliary Tools** | `imagegen_ui.py` (CustomTkinter v2.1), `imagegen_ui_basic.py` (Tkinter), `corrector.py` (HTML patcher), `web/masking.py` (Tk mask tool) | Superseded desktop utilities; adjacent folders in the master workspace (`blender_tools/`, `facefusion/`, `Colab_Gen/`) are separate external workflows. |

---

## 2. Filesystem & Environment Contract

### Environment Variables
- `ARK_STUDIO_DATA`: Overrides the metadata/DB/config directory. Defaults to `~/.ark-image-studio`.
- `ARK_LIBRARY_ROOT`: Overrides the canonical image folders root. Defaults to `<Downloads>/Images` (resolved via Windows `SHGetKnownFolderPath` on Windows, `~/Downloads/Images` on POSIX).
- `ARK_LEGACY_ROOT`: Optional override pointing to a v1 workspace containing `web/generation_history/` and `Images/` for one-time consolidation. Auto-detected only when running nested inside a `v2/` folder alongside `main.py` or `web/generation_history/`.
- `ARK_V2_TOKEN`: When non-empty, enables `session_gate` authentication on `/api/*` and `/ws` and restricts clients to loopback (`127.0.0.1`, `::1`).

### Canonical Directory Layout
```text
<ARK_LIBRARY_ROOT>/                  # Default: ~/Downloads/Images
├── Source Images/                   # library_category = "source" (imports, splits, positive sorter hits)
├── Generated Images/                # library_category = "generated" (output_<timestamp>.jpg)
├── Others/                          # library_category = "others" (negative/unclassified downloads)
├── Reference Vault/<SafeCategory>/  # NTFS hardlinks (or copies fallback) for vault-categorized assets
└── Finals/                          # NTFS hardlinks for assets with curation_state = "final"

<ARK_STUDIO_DATA>/                   # Default: ~/.ark-image-studio
├── studio.db                        # SQLite WAL + FTS5 index (v2)
├── ark_studio_config.json           # API key, base_url, pro_endpoint_id, model, usage counters
├── presets.json                     # Prompt presets
├── collections.json                 # Legacy/shared collections registry
├── image_tree.json                  # Legacy single-parent lineage graph {"sources": [...], "lineage": {...}}
├── studio-heartbeat.json            # Updated every ~1.5s by v2 (or 1s by v1) for download_sorter.py
├── sorter-status.json               # Written by download_sorter.py; read via sorter_health()
├── thumbnails/thumb_<id>.jpg        # 640px LANCZOS JPEG thumbnails (v2) / 320px (v1)
├── json/<id>.json                   # Per-asset prompt/model/ref metadata created by studio
└── library_metadata/<id>.json       # Per-download metadata created by download_sorter.py
```

### Deterministic Asset ID Rules (`image_library.library_id`)
- `generated` files named `output_*` -> stem (`output_YYYYMMDD_HHMMSS_ffffff`)
- `source` files named `import_*` or `split_*` -> stem
- All other files (including `Others/` and external downloads) -> `download_<sha256("{category}/{filename}")[:24]>`

---

## 3. Backend Architecture & API Endpoints (`backend/app.py`)

### Runtime Lifecycle (`lifespan`)
1. `db.init_db()` creates SQLite tables, FTS5 virtual table, and seeds `vault_categories` and `mod_packs`.
2. `db.consolidate_legacy_media()` migrates any v1 `LEGACY_HISTORY_DIR` / `Images/` files (only when `LEGACY_ROOT` is explicitly configured or detected in a nested `v2/` workspace).
3. `db.sync_library_to_db()` scans `LIBRARY_DIRS`, computes dimensions/thumbnails, indexes metadata + `image_tree.json` edges, and prunes missing files.
4. `jobs.queue.start()` spawns the single background worker thread executing generation jobs.
5. `watchdog.observers.Observer` watches `LIBRARY_DIRS` (non-recursive, ignoring `Reference Vault` and `Finals`) with a `0.45s` debounce to call `db.sync_library_to_db()` and emit `library_synced`.
6. `_heartbeat_and_wal_loop()` updates `studio-heartbeat.json` every `1.5s` and runs `PRAGMA wal_checkpoint(PASSIVE)` roughly every 3 minutes.

### Auth & Middleware
- `session_gate`: When `ARK_V2_TOKEN` is set, rejects non-loopback `request.client.host` (`403`) and requires matching token on `/api/*` via `x-ark-token` header, `ark_v2_session` cookie, or `?token=` query param (`401`). Visiting `/?session=<token>` sets the `HttpOnly; SameSite=Strict` `ark_v2_session` cookie.
- Static media routes (`/library/{category}/{filename}`, `/library-thumbnails/{filename}`, `/generation_history/{filename}`) use `contained_file()` / `is_relative_to()` path-traversal checks.
- Note: CORS allows `http://localhost:5173` and `http://127.0.0.1:5173`.

### REST & WebSocket Endpoints

| Method & Path | Purpose | Notes / Payload |
|---|---|---|
| `GET /api/bootstrap` | Initial app payload | Returns `config`, `presets`, `collections`, `vault_categories`, `mod_packs`, `jobs` (25), `sorter` (`sorter_health`), `total_assets`. |
| `POST /api/config` | Save `ark_studio_config.json` | Atomic JSON write. Blocked in Firefox Bridge. |
| `POST /api/presets` | Save `presets.json` | Atomic JSON write. |
| `POST /api/collections` | Save `collections.json` | Atomic JSON write. |
| `POST /api/mod-packs` | Replace `mod_packs` table | Expects `list[dict]` with `id`, `name`, `items`. |
| `POST /api/vault-categories` | Replace `vault_categories` table | Expects `list[dict]` with `id`, `name`, `icon`, `color`. |
| `GET /api/assets` | Query indexed assets | Query params: `space` (`all`, `keepers`, `finals`, `vault`, `generations`, `others`, `originals`, `scratchpad`, `trash`, `archived`), `search` (FTS5 prefix match), `vault_category`, `collection_id` (or `__uncollected__`), `aspect` (`portrait`, `landscape`, `square`), `model`, `sort` (`newest`, `oldest`, `name`), `limit` (default `5000`). Returns `{items, count}` enriched with lineage. |
| `POST /api/assets/sync` | Rescan disk into SQLite | Returns `{total, removed}`. |
| `GET /api/assets/{asset_id}/chain` | Ancestor/child chain | Walks `parent_id` up to root and most-recent child forward; returns `{root_id, active_id, nodes}` with `children`, `child_count`, and `satellite_refs`. |
| `PATCH /api/assets/{asset_id}` | Update curation, vault, tags | Body `AssetPatch`: `curation_state`, `vault_category`, `clear_vault`, `vault_tags`. Updates FTS, syncs NTFS mirrors, emits `asset_updated`. |
| `POST /api/assets/batch` | Batch update curation/vault | Body `BatchAssetPatch`: `ids`, `curation_state`, `vault_category`, `clear_vault`. Updates FTS, syncs mirrors, emits `library_synced`. |
| `POST /api/assets/empty-trash` | Permanently delete `trash` items | Removes image, thumbnail, `json/<id>.json`, mirrors, DB/FTS rows; re-parents lineage children to grandparent. Blocked in Firefox Bridge. |
| `POST /api/assets/import` | Import base64 image | Body `ImportRequest`: `base64_data`, `filename`, `vault_category?`, `parent_id?`. Preserves `.png`/`.webp`/`.jpg`, validates `parent_id`, writes `image_tree.json`, indexes DB, emits `asset_added`. |
| `DELETE /api/assets/{asset_id}` | Permanently delete one asset | Deletes files, metadata, mirrors, DB/FTS rows, re-parents lineage children, emits `asset_deleted`. Blocked in Firefox Bridge. |
| `POST /api/generate` | Enqueue 1..4 generation jobs | Body `GenerateRequest`: `prompt`, `model_name`, `model_code`, `px_size`, `base_res`, `aspect_ratio`, `watermark`, `dry_run`, `batch`, `ref_ids`, `ref_roles`. |
| `GET /api/jobs` | Recent 40 jobs | Returns `{jobs}`. |
| `GET /api/logs` | Recent 120 workflow logs | In-memory `WorkflowLogBuffer` (`maxlen=200`). |
| `POST /api/jobs/{job_id}/cancel` | Cancel queued job | Marks `canceled` in DB & memory; emits `job_update`. |
| `POST /api/dry-run` | Test BytePlus API key & auth | Calls `client.images.generate` with invalid model name; distinguishes auth failures from expected invalid-model responses without consuming quota. |
| `WS /ws` | Live event stream | Requires `?token=` or `ark_v2_session` cookie when `ARK_V2_TOKEN` is set. Emits `job_update`, `workflow_log`, `asset_added`, `asset_updated`, `asset_deleted`, `library_synced`. |

---

## 4. SQLite Schema (`studio.db`)

Configured with `PRAGMA journal_mode = WAL`, `synchronous = NORMAL`, `busy_timeout = 5000`, serialized via `db._db_lock`.

- **`assets`**: `id TEXT PRIMARY KEY`, `file_path TEXT`, `thumb_path TEXT`, `image_url TEXT`, `thumb_url TEXT`, `library_category TEXT`, `asset_type TEXT`, `width INTEGER`, `height INTEGER`, `aspect_ratio REAL`, `timestamp_ms INTEGER`, `file_version TEXT`, `prompt TEXT`, `model TEXT`, `model_code TEXT`, `exact_pixels TEXT`, `original_name TEXT`, `curation_state TEXT DEFAULT 'draft'`, `vault_category TEXT`, `vault_tags TEXT DEFAULT '[]'`, `metadata_json TEXT DEFAULT '{}'`. Indexed on `timestamp_ms DESC`, `curation_state`, `vault_category`, `library_category`.
- **`assets_fts`** (`VIRTUAL TABLE ... USING fts5`): `id UNINDEXED`, `prompt`, `original_name`, `model`, `vault_category`, `vault_tags`.
- **`lineage`**: `child_id TEXT PRIMARY KEY`, `parent_id TEXT`, `prompt TEXT`, `ref_ids_json TEXT DEFAULT '[]'`, `ref_roles_json TEXT DEFAULT '{}'`. Indexed on `parent_id`.
- **`vault_categories`**: `id TEXT PRIMARY KEY`, `name TEXT`, `icon TEXT`, `color TEXT`, `sort_order INTEGER`. Seeded with 6 defaults (`Characters`, `Creatures`, `Poses`, `Anatomy`, `Outfits`, `Styles`).
- **`mod_packs`**: `id TEXT PRIMARY KEY`, `name TEXT`, `data_json TEXT`, `sort_order INTEGER`. Seeded with `guardrails` and `camera` packs.
- **`jobs`**: `id TEXT PRIMARY KEY`, `status TEXT`, `prompt TEXT`, `model_name TEXT`, `model_code TEXT`, `px_size TEXT`, `ref_ids_json TEXT`, `result_asset_id TEXT`, `error TEXT`, `created_at INTEGER`, `updated_at INTEGER`.

---

## 5. Reference Vault, Categorization, Lineage, Clipboard & Browser Bridge

### Reference Vault & Categorization
- **Curation states**: `draft`, `keeper`, `final`, `scratchpad`, `trash`, `archived`. Setting `curation_state = "final"` creates an NTFS hardlink (or copy) in `<ARK_LIBRARY_ROOT>/Finals/`.
- **Vault categories**: Assigning `vault_category` mirrors the file into `<ARK_LIBRARY_ROOT>/Reference Vault/<Category>/` and updates FTS5.
- **Tags (`vault_tags`)**: Stored as a JSON array in SQLite `assets.vault_tags` and indexed in `assets_fts`. In the React frontend, `frontend/src/lib/asset-tags.ts` (`useAssetTags`) mirrors tags in `localStorage` (`ark-asset-tags-v1`), synchronizes them from `/api/assets` via `syncTags()`, persists edits via `PATCH /api/assets/{id}`, and filters via `tag:<term>` in Gallery / Full Library search.

### Lineage & Multi-Parent References
- Every generation (`jobs.py`) and derived import (`POST /api/assets/import` with `parent_id`) writes:
  1. `lineage` row in SQLite (`parent_id = ref_ids[0]`, full ordered `ref_ids_json`, `ref_roles_json`).
  2. Metadata JSON (`<ARK_STUDIO_DATA>/json/<id>.json`) with `ref_id` & `ref_ids`.
  3. Legacy `image_tree.json` entry (`lineage[id] = {"parent": primary_ref, "prompt": ...}` or `sources` list) for v1 compatibility.
- `_enrich_with_lineage()` attaches `parent_id`, `root_id`, `ref_ids`, and `child_count` to `/api/assets` responses. The frontend consumes this in `IterationDeck` (workspace drawer) and `LineagePacksView` (Full Library "Lineage stacks view").

### Clipboard & Canvas Integration
- `frontend/src/lib/clipboard-images.ts` provides user-initiated helpers:
  - `pastedImages(DataTransfer)` extracts pasted image files for Ctrl+V / paste events.
  - `readClipboardImage()` reads image blobs via `navigator.clipboard.read()`.
  - `writeClipboardPng(Blob)` copies exported Konva canvas PNGs via `navigator.clipboard.write()`.
- `CanvasSurface` and `InfiniteBoard` call `onImport(file, parentId)` (routes through `POST /api/assets/import` with `parent_id`, persisting lineage) or `onAttach(file)` (imports and attaches as a reference slot).

### Firefox Local Bridge
- `extension/firefox/` (`manifest.json` MV2, `background.js`, `content.js`, `popup.js`) communicates over `window.postMessage` (`ark-bridge-request-v1` / `ark-bridge-response-v1` / `ark-bridge-event-v1`) strictly on `https://single-spider.github.io/Ark-ImageGenStudio/`.
- `native_bridge/host.py` speaks length-prefixed JSON over stdin/stdout to launch FastAPI on an ephemeral `127.0.0.1` port wrapped in `guarded(app, token)`.
- **Security boundary**: The page never receives `ARK_V2_TOKEN`. `background.js` injects `x-ark-token` only on allowlisted API routes and media URLs from the approved top-level tab, strips `api_key` / `base_url` / `pro_endpoint_id` from `/api/bootstrap`, and blocks `/api/config`, `DELETE /api/assets/*`, and `/api/assets/empty-trash` in both `background.js` and `host.py` (`allowed()`).

---

## 6. Remaining Limitations & Known Compatibility Gaps

1. **Unused backend endpoints in v2 UI**: `/api/bootstrap` returns `vault_categories`, `mod_packs`, `presets`, and `collections`, and `POST` endpoints exist for all four, plus `PATCH /api/assets/{id}` supports `vault_category`. However, the current `feat/canvas-v2` React UI does not yet render UI editors for `mod_packs`, `presets`, `collections`, or `vault_category` assignment (it currently uses `curation_state`, `vault_tags`, and folder-derived `collection` names).
2. **Legacy `split_image` endpoint absent in v2**: `main.py` exposes `split_image(img_id, direction, cut_percentages)`, which is not yet ported to `backend/app.py`.
3. **Top-level `src/` directory**: A legacy prototype `src/` tree exists at the repository root and is excluded from the `frontend/` Vite build.
4. **Windows-only native features**: `desktop_v2.py` (`gui="edgechromium"`), `native_bridge/install.ps1`, `os.startfile`, NTFS hardlinks (`os.link` falls back to `shutil.copy2` on cross-device/non-NTFS), and `download_sorter.py` Windows `CreateFileW` probes target Windows; the FastAPI backend + React web UI run cross-platform on Linux, macOS, and Windows.
5. **Visual review requires Playwright**: `frontend/scripts/visual-review.mjs` and `frontend/scripts/backend-visual-smoke.mjs` expect `playwright` installed transiently (`npm install --no-save --package-lock=false playwright@1.56.1`).
