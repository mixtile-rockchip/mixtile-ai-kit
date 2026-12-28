"""Search API contract and cache behavior without an RK1820."""
from array import array
import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

PORTAL = Path(__file__).resolve().parents[1] / "portal"
sys.path.insert(0, str(PORTAL))
from device_profile import group_applications
from model_catalog import Catalog
import rk1820_examples as examples
import rk1820_models as models
import smart_search as search

GME = models.Model(examples.GME, "embedding", (1,), Path(examples.GME_PACKAGE), "search")
QWEN = models.Model("Qwen3-Embedding-0.6B", "embedding", (1,), Path("Qwen3-Embedding-0.6B-w4a16-8-2048"), "sample")


class SearchTests(unittest.TestCase):
    def test_one_application_before_and_after_download(self):
        seed = json.loads((PORTAL / "web/assets/online-models.json").read_text())
        packages = Catalog._package_rows([], [p for p in seed["packages"] if p["name"] in (examples.GME_PACKAGE, QWEN.folder.name)])
        host = [dict(id="embedding", mode="download", state="installable")]
        with patch("rk1820_examples.os.access", return_value=True):
            for installed in ({}, {m.name: m for m in (QWEN, GME)}):
                rows = examples.catalog(host, packages, installed, 1)
                apps = group_applications(host, rows)
                self.assertEqual(len(apps), 1)
                target = apps[0]["targets"]["rk1820"]
                choices = target["models"]
                self.assertEqual(choices[0]["package"], examples.GME_PACKAGE)
                self.assertEqual([m["image_search"] for m in choices], [True, False])
                self.assertEqual(target["mode"], "rk1820" if installed else "download")

    def test_collection_validation(self):
        for data in [dict(passages=[]), dict(passages=["x"] * 8), dict(passages=["a" * 241]),
                     dict(images=["../private.jpg"]), dict(images=[{"media":"AAAA"}]),
                     dict(images=["coffee.jpg"], passages=["x"])]:
            with self.subTest(data=data), self.assertRaises(ValueError):
                search.inputs(GME, dict(data, prompt="cat"))
        with self.assertRaises(ValueError):
            search.inputs(QWEN, dict(prompt="cat", images=["coffee.jpg"]))
        with self.assertRaises(ValueError):
            search.inputs(GME, dict(prompt="<image>"))

    def test_cosine_similarity(self):
        query = search.normalized(array("f", (0, 3)).tobytes())
        self.assertEqual(search.rank(query, [[0, -1], [0, 1], [1, 0]]),
                         [dict(index=1, score=1), dict(index=2, score=0), dict(index=0, score=-1)])
        for invalid in ([0, 0], [float("nan")], [float("inf")]):
            with self.assertRaises(search.jobs.Failed):
                search.normalized(array("f", invalid).tobytes())

    def test_query_runs_each_time_and_cache_is_per_session(self):
        session = search.Session("a", (GME.name, 1, None))
        session.job = dict(devices=["A"], stop=threading.Event())
        def encode(batch):
            return [[1, 0] if data == b"cat" else [0, 1] for _, data in batch], 75
        cat, dog, boat = map(search.text, ("cat", "dog", "boat"))
        with patch.object(session, "encode", side_effect=encode) as run:
            first = session.run(cat, [dog, cat, cat])
            self.assertEqual([hit["index"] for hit in first["results"]], [1, 2, 0])
            self.assertEqual(first["indexed"], 2)
            self.assertEqual(session.run(dog, [cat, dog])["indexed"], 0)
            run.assert_called_with([dog])
            self.assertEqual(session.run(cat, [cat, boat])["indexed"], 1)
            self.assertEqual(len(session.cache), 2)
        self.assertFalse(search.Session("b", session.placement).cache)

    def test_preload_indexes_candidates_without_a_query(self):
        for model in (GME, QWEN, search.MINILM):
            session = search.Session("a", (model.name, 1, None))
            session.job = dict(devices=["A"], stop=threading.Event())
            query, candidates = search.inputs(model, dict(action="load", passages=["one", "two"]))
            self.assertIsNone(query)
            with patch.object(session, "encode", side_effect=[([[1, 0], [0, 1]], 100), ([[0, 1]], 40)]) as run:
                info = session.run(query, candidates)
                self.assertTrue(info["loaded"])
                self.assertNotIn("embedding", info)
                self.assertNotIn("results", info)
                run.assert_called_once_with(candidates)
                self.assertEqual(session.run(None, candidates)["indexed"], 0)
                answer = session.run(search.text("two"), candidates)
                self.assertEqual(answer["results"][0]["index"], 1)
                self.assertEqual(answer["indexed"], 0)
                self.assertEqual(run.call_count, 2)
                run.assert_called_with([search.text("two")])
        with self.assertRaises(ValueError):
            search.search(GME, dict(action="load"))
        with self.assertRaises(ValueError):
            search.search(GME, dict(action="load"), "a" * 32, reuse=False)

    def test_one_shot_and_failed_load_release_the_card(self):
        pool = search.jobs.Pool(lambda: [dict(bus="A", state="Free")])
        with tempfile.TemporaryDirectory() as folder, patch.object(search.jobs, "WORK", Path(folder)), \
                patch.object(search.jobs, "POOL", pool), patch.object(models.runtime, "environment", return_value={}), \
                patch.object(search.chat_sessions, "Worker") as worker:
            with patch.object(search.Session, "encode", return_value=([[1, 0]], 72)):
                self.assertEqual(search.search(GME, dict(prompt="coffee"))["embedding"], [1, 0])
            self.assertFalse(pool.leases)
            worker.return_value.read.side_effect = search.jobs.Failed("load failed")
            with self.assertRaises(search.jobs.Failed):
                search.search(GME, dict(prompt="coffee"), "a" * 32)
            self.assertFalse(search.SESSIONS)
            self.assertFalse(pool.leases)
            self.assertEqual(worker.return_value.close.call_count, 2)
            self.assertEqual(list(Path(folder).iterdir()), [])
