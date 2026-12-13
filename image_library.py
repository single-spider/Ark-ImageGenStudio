"""Shared library paths and safe file identity; no desktop-app side effects."""
import hashlib
import json
import os
import time
from pathlib import Path

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff", ".avif"}
CATEGORIES = {"source": "Source Images", "generated": "Generated Images", "others": "Others", "working": "Working"}


def data_dir():
    # User-profile storage is stable across Store-host virtualization and future installers.
    return Path(os.environ.get("ARK_STUDIO_DATA", Path.home() / ".ark-image-studio"))


def downloads_dir():
    # Respect Windows' redirected Downloads known folder (rather than assuming C:).
    if os.name == "nt":
        import ctypes
        import uuid
        guid = (ctypes.c_ubyte * 16).from_buffer_copy(uuid.UUID("374de290-123f-4565-9164-39c4925e467b").bytes_le)
        value = ctypes.c_wchar_p()
        result = ctypes.windll.shell32.SHGetKnownFolderPath(ctypes.byref(guid), 0, None, ctypes.byref(value))
        if result == 0:
            try:
                return Path(value.value)
            finally:
                ctypes.windll.ole32.CoTaskMemFree(value)
    return Path.home() / "Downloads"


def library_root():
    return downloads_dir() / "Images"


def library_id(category, filename):
    stem = Path(filename).stem
    # Preserve app IDs so references and lineage continue to work.
    if category == "generated" and stem.startswith("output_"):
        return stem
    if category == "source" and stem.startswith(("import_", "split_")):
        return stem
    if stem.startswith(("arkwork_", "arkedit_", "arkother_")):
        return stem
    digest = hashlib.sha256(f"{category}/{filename}".encode("utf-8")).hexdigest()[:24]
    return f"download_{digest}"


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {} if default is None else default


def atomic_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".{os.getpid()}.tmp")
    with temporary.open("w", encoding="utf-8") as handle:
        json.dump(value, handle, indent=2, ensure_ascii=False)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(temporary, path)


def contained_file(directory, filename):
    directory = Path(directory).resolve()
    candidate = (directory / filename).resolve()
    if candidate.parent != directory or Path(filename).name != filename:
        raise ValueError("File must be directly inside the intended directory")
    return candidate


def heartbeat(path=None):
    atomic_json(path or data_dir() / "studio-heartbeat.json", {"time": time.time(), "pid": os.getpid()})


def poll_interval(path=None, now=None):
    stamp = read_json(path or data_dir() / "studio-heartbeat.json").get("time", 0)
    now = time.time() if now is None else now
    try:
        age = now - float(stamp)
        return 1 if 0 <= age <= 6 else 5
    except (TypeError, ValueError):
        return 5


def sorter_health(status, now=None):
    """Status files outlive processes: never present an old heartbeat as active."""
    now = time.time() if now is None else now
    if not isinstance(status, dict) or not status:
        return {"state": "unknown", "label": "Downloads sorter: not started"}
    try:
        age = now - float(status.get("time", 0))
    except (TypeError, ValueError):
        age = -1
    if not 0 <= age <= 30:
        return {"state": "stale", "label": "Downloads sorter: stopped or not responding"}
    if status.get("error"):
        return {"state": "error", "label": "Downloads sorter: error", "detail": str(status["error"])}
    if status.get("waiting_for_legacy_app_pid"):
        return {"state": "waiting", "label": "Downloads sorter: waiting for the previous app to close"}
    interval = 1 if status.get("interval") == 1 else 5
    return {"state": "active", "label": f"Downloads sorter: active · {interval}s checks"}
