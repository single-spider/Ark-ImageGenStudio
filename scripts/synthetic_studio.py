"""Launch Ark Image Studio v2 against an isolated synthetic test library.

Never reads or writes ~/.ark-image-studio or ~/Downloads/Images. Intended for
local manual testing and headless browser screenshot verification.
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import shutil
import socket
import sys
import tempfile
import time
from pathlib import Path

from PIL import Image, ImageDraw

REPO_DIR = Path(__file__).resolve().parents[1]
if str(REPO_DIR) not in sys.path:
    sys.path.insert(0, str(REPO_DIR))


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _paint_synthetic_image(
    path: Path,
    size: tuple[int, int],
    bg: tuple[int, int, int],
    accent: tuple[int, int, int],
    label: str,
    fmt: str = "JPEG",
) -> None:
    width, height = size
    im = Image.new("RGB", (width, height), color=bg)
    draw = ImageDraw.Draw(im)

    # Diagonal bands + focal orb so visual diffs/crops/histograms have clear geometry
    for step in range(0, width + height, max(40, width // 10)):
        shade = tuple(min(255, c + 16) for c in bg)
        draw.line([(step, 0), (0, step)], fill=shade, width=8)

    cx, cy = width // 2, int(height * 0.42)
    radius = min(width, height) // 4
    draw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=accent, outline=(245, 242, 235), width=6)
    draw.rectangle([32, 32, width - 32, height - 32], outline=accent, width=4)
    draw.text((48, height - 64), f"ARK SYNTHETIC TEST :: {label}", fill=(240, 240, 245))

    path.parent.mkdir(parents=True, exist_ok=True)
    if fmt == "PNG":
        im.save(path, "PNG")
    else:
        im.save(path, "JPEG", quality=90)


def seed_synthetic_workspace(work_dir: Path) -> tuple[Path, Path]:
    data_dir = work_dir / "data"
    library_root = work_dir / "library"
    source_dir = library_root / "Source Images"
    gen_dir = library_root / "Generated Images"
    others_dir = library_root / "Others"
    json_dir = data_dir / "json"

    for folder in (data_dir, source_dir, gen_dir, others_dir, json_dir):
        folder.mkdir(parents=True, exist_ok=True)

    now_ms = int(time.time() * 1000)

    # 1. Source portrait
    src_a = "import_20260101_100000_000001"
    _paint_synthetic_image(source_dir / f"{src_a}.jpg", (768, 1024), (24, 34, 48), (229, 169, 60), "Source Portrait")
    (json_dir / f"{src_a}.json").write_text(json.dumps({
        "type": "import",
        "originalName": "synthetic_character_study.jpg",
        "timestamp": "2026-01-01T10:00:00",
        "timestamp_ms": now_ms - 600_000,
    }, indent=2), encoding="utf-8")

    # 2. First generation child of src_a
    gen_a = "output_20260101_100500_000002"
    _paint_synthetic_image(gen_dir / f"{gen_a}.jpg", (1024, 1024), (30, 26, 46), (139, 92, 246), "Gen Iteration 1")
    (json_dir / f"{gen_a}.json").write_text(json.dumps({
        "prompt": "Warm amber studio portrait with atmospheric rim lighting and crisp detail",
        "model": "Seedream 5.5",
        "model_code": "dola-seedream-5-5-261028",
        "base_resolution": "1K",
        "aspect_ratio": "1:1",
        "exact_pixels": "1024x1024",
        "referenceUsed": True,
        "ref_id": src_a,
        "ref_ids": [src_a],
        "timestamp": "2026-01-01T10:05:00",
        "timestamp_ms": now_ms - 500_000,
    }, indent=2), encoding="utf-8")

    # 3. Grandchild iteration (landscape)
    gen_b = "output_20260101_101000_000003"
    _paint_synthetic_image(gen_dir / f"{gen_b}.jpg", (1152, 864), (19, 38, 36), (52, 211, 153), "Gen Iteration 2")
    (json_dir / f"{gen_b}.json").write_text(json.dumps({
        "prompt": "Wide cinematic canyon vista at dusk, misty emerald ridges, volumetric glow",
        "model": "Seedream 5.5",
        "model_code": "dola-seedream-5-5-261028",
        "base_resolution": "1K",
        "aspect_ratio": "4:3",
        "exact_pixels": "1152x864",
        "referenceUsed": True,
        "ref_id": gen_a,
        "ref_ids": [gen_a],
        "timestamp": "2026-01-01T10:10:00",
        "timestamp_ms": now_ms - 400_000,
    }, indent=2), encoding="utf-8")

    # 4. PNG source reference
    src_b = "import_20260101_101500_000004"
    _paint_synthetic_image(source_dir / f"{src_b}.png", (800, 1200), (42, 24, 34), (244, 114, 182), "PNG Reference", fmt="PNG")
    (json_dir / f"{src_b}.json").write_text(json.dumps({
        "type": "import",
        "originalName": "synthetic_pose_ref.png",
        "timestamp": "2026-01-01T10:15:00",
        "timestamp_ms": now_ms - 300_000,
    }, indent=2), encoding="utf-8")

    # 5. Multi-ref generation
    gen_c = "output_20260101_102000_000005"
    _paint_synthetic_image(gen_dir / f"{gen_c}.jpg", (1280, 720), (22, 28, 44), (56, 189, 248), "Multi-Ref Composite")
    (json_dir / f"{gen_c}.json").write_text(json.dumps({
        "prompt": "Multi-reference composite combining character study and dramatic lighting",
        "model": "Seedream 5.0 Pro",
        "model_code": "dola-seedream-5-0-pro-260628",
        "base_resolution": "1K",
        "aspect_ratio": "16:9",
        "exact_pixels": "1280x720",
        "referenceUsed": True,
        "ref_id": src_b,
        "ref_ids": [src_b, src_a],
        "timestamp": "2026-01-01T10:20:00",
        "timestamp_ms": now_ms - 200_000,
    }, indent=2), encoding="utf-8")

    # 6. External download in Others/
    _paint_synthetic_image(others_dir / "synthetic_palette_swatch.jpg", (900, 900), (36, 32, 26), (251, 146, 60), "Others Swatch")

    # Safe, secret-free config + lineage tree
    (data_dir / "ark_studio_config.json").write_text(json.dumps({
        "api_key": "",
        "base_url": "https://ark.ap-southeast.bytepluses.com/api/v3",
        "model": "Seedream 5.5",
    }, indent=2), encoding="utf-8")
    (data_dir / "presets.json").write_text(json.dumps({
        "Studio Portrait": "crisp studio lighting, clean silhouette, rich shadow detail",
        "Atmospheric Vista": "wide cinematic framing, volumetric mist, natural film grain",
    }, indent=2), encoding="utf-8")
    (data_dir / "collections.json").write_text(json.dumps({
        "collections": {},
        "activeCollectionId": None,
        "hideCollectedInAll": False,
    }, indent=2), encoding="utf-8")
    (data_dir / "image_tree.json").write_text(json.dumps({
        "sources": [src_a, src_b],
        "lineage": {
            gen_a: {"parent": src_a, "prompt": "Warm amber studio portrait"},
            gen_b: {"parent": gen_a, "prompt": "Wide cinematic canyon vista"},
            gen_c: {"parent": src_b, "prompt": "Multi-reference composite"},
        },
    }, indent=2), encoding="utf-8")

    return data_dir, library_root


def _annotate_db_records(src_a: str, gen_b: str, src_b: str) -> None:
    from backend import db

    db.init_db()
    db.sync_library_to_db()
    with db._db_lock:
        conn = db.get_conn()
        try:
            conn.execute(
                "UPDATE assets SET curation_state='keeper', vault_category='Characters', vault_tags=? WHERE id=?",
                (json.dumps(["character", "synthetic-test"]), src_a),
            )
            conn.execute(
                "UPDATE assets SET curation_state='keeper', vault_category='Poses', vault_tags=? WHERE id=?",
                (json.dumps(["pose", "synthetic-test"]), src_b),
            )
            conn.execute(
                "UPDATE assets SET curation_state='final', vault_tags=? WHERE id=?",
                (json.dumps(["landscape", "final-pick"]), gen_b),
            )
            for aid in (src_a, src_b, gen_b):
                row = conn.execute("SELECT * FROM assets WHERE id=?", (aid,)).fetchone()
                if row:
                    db._upsert_fts(conn, dict(row))
            conn.commit()
        finally:
            conn.close()
    for aid in (src_a, src_b, gen_b):
        db.sync_asset_mirrors(aid)


def main() -> None:
    parser = argparse.ArgumentParser(description="Launch Ark Studio v2 with synthetic test images.")
    parser.add_argument("--port", type=int, default=8688, help="Port to bind (0 selects a free loopback port).")
    parser.add_argument("--work-dir", type=Path, default=None, help="Directory for synthetic data/library (defaults to a temp dir).")
    parser.add_argument("--token", type=str, default="", help="Session token (ignored when --no-token is passed).")
    parser.add_argument("--no-token", action="store_true", help="Disable session token auth for simple local browsing.")
    parser.add_argument("--prepare-only", action="store_true", help="Seed synthetic library + DB, print paths as JSON, and exit.")
    args = parser.parse_args()

    cleanup_dir = None
    if args.work_dir is not None:
        work_dir = args.work_dir.resolve()
        work_dir.mkdir(parents=True, exist_ok=True)
    else:
        cleanup_dir = tempfile.TemporaryDirectory(prefix="ark-synthetic-")
        work_dir = Path(cleanup_dir.name)

    try:
        data_dir, library_root = seed_synthetic_workspace(work_dir)
        os.environ["ARK_LEGACY_ROOT"] = str(data_dir / "isolated-legacy")
        os.environ["ARK_STUDIO_DATA"] = str(data_dir)
        os.environ["ARK_LIBRARY_ROOT"] = str(library_root)
        token = "" if args.no_token else (args.token or secrets.token_urlsafe(24))
        os.environ["ARK_V2_TOKEN"] = token

        _annotate_db_records(
            "import_20260101_100000_000001",
            "output_20260101_101000_000003",
            "import_20260101_101500_000004",
        )

        if args.prepare_only:
            print(json.dumps({
                "dataDir": str(data_dir),
                "libraryRoot": str(library_root),
                "workDir": str(work_dir),
            }), flush=True)
            return

        import uvicorn
        from backend.app import FRONTEND_DIST, app

        port = args.port or _free_port()
        base_url = f"http://127.0.0.1:{port}"
        launch_url = f"{base_url}/?session={token}&token={token}" if token else f"{base_url}/"
        ready_payload = {
            "baseUrl": base_url,
            "launchUrl": launch_url,
            "port": port,
            "token": token,
            "dataDir": str(data_dir),
            "libraryRoot": str(library_root),
            "frontendBuilt": FRONTEND_DIST.is_dir(),
        }
        print(f"ARK_SYNTHETIC_READY {json.dumps(ready_payload)}", flush=True)
        if not FRONTEND_DIST.is_dir():
            print("Note: frontend/dist not found; start Vite (`npm run dev`) and open ?apiPort=" + str(port) + (f"&token={token}" if token else ""), flush=True)

        uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
    finally:
        if cleanup_dir is not None:
            try:
                cleanup_dir.cleanup()
            except OSError:
                shutil.rmtree(cleanup_dir.name, ignore_errors=True)


if __name__ == "__main__":
    main()
