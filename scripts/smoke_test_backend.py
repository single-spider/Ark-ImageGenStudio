"""End-to-end backend smoke tests against isolated synthetic temporary directories."""
from __future__ import annotations

import base64
import io
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

from PIL import Image

REPO_DIR = Path(__file__).resolve().parents[1]
if str(REPO_DIR) not in sys.path:
    sys.path.insert(0, str(REPO_DIR))


class BackendSmokeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory(prefix="ark-backend-smoke-")
        cls.work_dir = Path(cls._tmp.name)

        from scripts.synthetic_studio import _annotate_db_records, seed_synthetic_workspace

        cls.data_dir, cls.library_root = seed_synthetic_workspace(cls.work_dir)
        os.environ["ARK_LEGACY_ROOT"] = str(cls.work_dir / "isolated-legacy")
        os.environ["ARK_STUDIO_DATA"] = str(cls.data_dir)
        os.environ["ARK_LIBRARY_ROOT"] = str(cls.library_root)
        os.environ["ARK_V2_TOKEN"] = "smoke-test-token"

        _annotate_db_records(
            "import_20260101_100000_000001",
            "output_20260101_101000_000003",
            "import_20260101_101500_000004",
        )

        from fastapi.testclient import TestClient
        from backend.app import app

        cls._client_cm = TestClient(app, client=("127.0.0.1", 50000))
        cls.client = cls._client_cm.__enter__()
        cls.headers = {"x-ark-token": "smoke-test-token"}

    @classmethod
    def tearDownClass(cls) -> None:
        cls._client_cm.__exit__(None, None, None)
        cls._tmp.cleanup()

    def test_auth_gate_rejects_missing_token_on_api(self) -> None:
        res = self.client.get("/api/bootstrap")
        self.assertEqual(res.status_code, 401)

    def test_bootstrap_and_synthetic_assets(self) -> None:
        boot = self.client.get("/api/bootstrap", headers=self.headers)
        self.assertEqual(boot.status_code, 200)
        payload = boot.json()
        self.assertGreaterEqual(payload["total_assets"], 6)
        self.assertGreaterEqual(len(payload["vault_categories"]), 6)
        self.assertGreaterEqual(len(payload["mod_packs"]), 2)

        assets_res = self.client.get("/api/assets", headers=self.headers)
        self.assertEqual(assets_res.status_code, 200)
        items = assets_res.json()["items"]
        self.assertGreaterEqual(len(items), 6)

        # Verify static image & thumbnail routes work for synthetic records
        first = items[0]
        img_res = self.client.get(first["image_url"])
        self.assertEqual(img_res.status_code, 200)
        thumb_res = self.client.get(first["thumb_url"])
        self.assertEqual(thumb_res.status_code, 200)

    def test_fts_search_spaces_and_lineage_chain(self) -> None:
        keepers = self.client.get("/api/assets?space=keepers", headers=self.headers).json()["items"]
        self.assertTrue(any(a["id"] == "import_20260101_100000_000001" for a in keepers))

        others = self.client.get("/api/assets?space=others", headers=self.headers).json()["items"]
        self.assertEqual(len(others), 1)

        fts = self.client.get("/api/assets?search=canyon", headers=self.headers).json()["items"]
        self.assertTrue(any(a["id"] == "output_20260101_101000_000003" for a in fts))

        chain = self.client.get("/api/assets/output_20260101_100500_000002/chain", headers=self.headers).json()
        node_ids = [n["asset"]["id"] for n in chain["nodes"]]
        self.assertIn("import_20260101_100000_000001", node_ids)
        self.assertIn("output_20260101_101000_000003", node_ids)

    def test_working_storage_review_and_restore(self):
        buf = io.BytesIO()
        Image.new("RGB", (10, 12), "teal").save(buf, format="PNG")
        data = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
        parent = "output_20260101_100500_000002"

        def ingest(kind):
            res = self.client.post("/api/assets/import", headers=self.headers, json={
                "base64_data": data, "kind": kind, "parent_id": parent, "reuse": True,
                "tags": ["example"],
            })
            self.assertEqual(res.status_code, 200, res.text)
            return res.json()

        asset = ingest("annotation")["asset"]
        self.assertEqual(asset["library_category"], "working")
        self.assertEqual(asset["vault_tags"], ["example"])
        self.assertTrue(ingest("annotation")["reused"])
        self.assertEqual(ingest("version")["asset"]["library_category"], "generated")
        self.assertEqual(ingest("others")["asset"]["library_category"], "others")
        self.client.post("/api/assets/sync", headers=self.headers)
        for state in ["maybe", "rejected", "keeper", "scratchpad", "restore"]:
            batch = self.client.post("/api/assets/batch", headers=self.headers,
                                     json={"ids": [asset["id"]], "curation_state": state})
            self.assertEqual(batch.json()["updated"], [asset["id"]])
        items = self.client.get("/api/assets", headers=self.headers).json()["items"]
        restored = next(a for a in items if a["id"] == asset["id"])
        self.assertEqual(restored["curation_state"], "keeper")
        self.assertEqual(restored["parent_id"], parent)
        self.assertEqual(restored["asset_type"], "annotation")
        page = self.client.get("/api/assets?limit=2&offset=1", headers=self.headers)
        self.assertEqual(page.json()["items"], items[1:3])

    def test_import_tag_patch_batch_and_delete(self) -> None:
        buf = io.BytesIO()
        Image.new("RGBA", (64, 64), (120, 80, 200, 255)).save(buf, format="PNG")
        b64 = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

        imp = self.client.post(
            "/api/assets/import",
            headers=self.headers,
            json={
                "base64_data": b64,
                "filename": "mask_edit.png",
                "vault_category": "Characters",
                "parent_id": "import_20260101_100000_000001",
            },
        )
        self.assertEqual(imp.status_code, 200)
        asset = imp.json()["asset"]
        self.assertTrue(asset["image_url"].startswith("/library/source/import_"))
        self.assertIn(".png", asset["image_url"])
        self.assertEqual(asset["parent_id"], "import_20260101_100000_000001")

        # Tag patch + FTS lookup
        patched = self.client.patch(
            f"/api/assets/{asset['id']}",
            headers=self.headers,
            json={"curation_state": "final", "vault_tags": ["smoke-tag", "alpha"]},
        )
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["asset"]["vault_tags"], ["smoke-tag", "alpha"])

        mirror = self.library_root / "Finals" / f"{asset['id']}.png"
        self.assertTrue(mirror.is_file())

        # Batch move to trash + empty-trash cleans mirror
        batch = self.client.post(
            "/api/assets/batch",
            headers=self.headers,
            json={"ids": [asset["id"]], "curation_state": "trash"},
        )
        self.assertEqual(batch.status_code, 200)
        emptied = self.client.post("/api/assets/empty-trash", headers=self.headers)
        self.assertIn(asset["id"], emptied.json()["deleted"])
        self.assertFalse(mirror.exists())

    def test_dry_run_generation_and_websocket_events(self) -> None:
        with self.client.websocket_connect("/ws?token=smoke-test-token") as ws:
            gen = self.client.post(
                "/api/generate",
                headers=self.headers,
                json={
                    "prompt": "Synthetic dry-run verification",
                    "model_name": "Seedream 5.5",
                    "model_code": "dola-seedream-5-5-261028",
                    "px_size": "512x512",
                    "base_res": "1K",
                    "aspect_ratio": "1:1",
                    "dry_run": True,
                    "batch": 1,
                    "ref_ids": ["import_20260101_100000_000001"],
                    "ref_roles": {"import_20260101_100000_000001": "Reference"},
                },
            )
            self.assertEqual(gen.status_code, 200)
            job_id = gen.json()["jobs"][0]["id"]

            deadline = time.monotonic() + 10.0
            final_job = None
            while time.monotonic() < deadline:
                jobs = self.client.get("/api/jobs", headers=self.headers).json()["jobs"]
                match = next((j for j in jobs if j["id"] == job_id), None)
                if match and match["status"] in ("done", "error"):
                    final_job = match
                    break
                time.sleep(0.15)

            self.assertIsNotNone(final_job)
            self.assertEqual(final_job["status"], "done", final_job)
            result_id = final_job["result_asset_id"]
            self.assertTrue((self.library_root / "Generated Images" / f"{result_id}.jpg").is_file())

            # Verify WebSocket broadcasted events for this dry-run job
            seen_types = set()
            for _ in range(10):
                msg = ws.receive_json()
                seen_types.add(msg["type"])
                if msg["type"] == "asset_added":
                    break
            self.assertIn("asset_added", seen_types)


if __name__ == "__main__":
    unittest.main(verbosity=2)
