"""Ark Image Studio v2 — Native PyWebView2 Desktop Entry Point."""
from __future__ import annotations

import os
import secrets
import socket
import sys
import threading
import time
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parent
for _candidate in (REPO_DIR, REPO_DIR.parent):
    if (_candidate / "image_library.py").is_file() and str(_candidate) not in sys.path:
        sys.path.insert(0, str(_candidate))
        break
if str(REPO_DIR) not in sys.path:
    sys.path.insert(0, str(REPO_DIR))

from image_library import data_dir  # noqa: E402


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class DesktopApi:
    def __init__(self) -> None:
        self._window = None

    def attach(self, window) -> None:
        self._window = window

    def save_image_as(self, asset_id: str) -> dict:
        import webview
        import shutil
        from backend import db

        with db._db_lock:
            conn = db.get_conn()
            try:
                row = conn.execute("SELECT file_path, original_name FROM assets WHERE id = ?", (asset_id,)).fetchone()
            finally:
                conn.close()
        if not row or not os.path.isfile(row["file_path"]):
            return {"success": False, "error": "File not found"}
        src = Path(row["file_path"])
        result = self._window.create_file_dialog(
            webview.FileDialog.SAVE,
            save_filename=f"ark_{asset_id}{src.suffix}",
            file_types=("Images (*.jpg;*.jpeg;*.png;*.webp)", "All files (*.*)"),
        )
        dest = result[0] if isinstance(result, (tuple, list)) and result else (result or "")
        if dest:
            shutil.copy2(src, dest)
            return {"success": True, "path": dest}
        return {"success": False, "error": "Cancelled"}

    def open_library_folder(self) -> None:
        from backend import db
        target = str(db.LIBRARY_ROOT.resolve())
        if os.name == "nt":
            os.startfile(target)


def main() -> None:
    dev_mode = "--dev" in sys.argv
    debug_mode = dev_mode or ("--debug" in sys.argv)
    browser_mode = "--browser" in sys.argv
    token = secrets.token_urlsafe(32)
    os.environ["ARK_V2_TOKEN"] = token
    os.environ.pop("SSLKEYLOGFILE", None)

    import uvicorn
    import webview
    from backend.app import FRONTEND_DIST, app

    if not dev_mode and not FRONTEND_DIST.is_dir():
        raise RuntimeError(
            f"Frontend build not found at {FRONTEND_DIST}. Run 'cd frontend && npm ci && npm run build' or launch with --dev."
        )

    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(("127.0.0.1", 0))
    sock.listen(128)
    port = sock.getsockname()[1]

    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)
    worker = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    worker.start()

    # Wait until FastAPI lifespan (DB init + library sync) has finished and server is ready
    deadline = time.monotonic() + 60.0
    while not server.started and worker.is_alive() and time.monotonic() < deadline:
        time.sleep(0.05)
    if not server.started:
        server.should_exit = True
        sock.close()
        raise RuntimeError("Ark v2 backend failed to start within 60 seconds.")

    url = (
        f"http://localhost:5173/?apiPort={port}&token={token}"
        if dev_mode
        else f"http://127.0.0.1:{port}/?session={token}&token={token}"
    )
    print(f"Ark Studio v2 listening at {url}", flush=True)

    if browser_mode:
        import webbrowser
        webbrowser.open(url)
        try:
            while worker.is_alive():
                time.sleep(0.5)
        except KeyboardInterrupt:
            pass
        server.should_exit = True
        worker.join(timeout=5)
        sock.close()
        return

    api = DesktopApi()
    state = data_dir()
    state.mkdir(parents=True, exist_ok=True)
    window = webview.create_window(
        "Ark Image Studio v2",
        url,
        js_api=api,
        width=1480,
        height=920,
        min_size=(1100, 700),
        background_color="#050507",
        confirm_close=True,
    )
    api.attach(window)
    webview.start(
        gui="edgechromium",
        debug=debug_mode,
        private_mode=True,
        storage_path=str(state / "webview2_v2"),
    )
    server.should_exit = True
    worker.join(timeout=5)
    sock.close()


if __name__ == "__main__":
    main()
