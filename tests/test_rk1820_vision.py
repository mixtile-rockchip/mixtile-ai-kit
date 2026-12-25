"""Exercise application discovery, placement and normalized grounding results."""
from dataclasses import dataclass
from pathlib import Path
import json
import os
import tempfile
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "portal"))
from device_profile import group_applications
from rk1820_vision import boxes, select_video
import rk1820_examples
import rk1820_models
from model_catalog import Catalog


@dataclass(frozen=True)
class Model:
    name: str
    counts: tuple = (1,)


class VisionTests(unittest.TestCase):
    def test_installed_apps_merge_without_duplicating_host_entries(self):
        host = [dict(id=name, title=name, action="Run", description="", mode="download")
                for name in ("video", "pose", "grounding")]
        self.assertEqual(rk1820_examples.catalog(host, [], {}, 2), [])
        installed = {name: rk1820_models.Model(name, task, (1,), Path(name), "sample")
                     for name, task in (("YOLOv5s", "detect"), ("YOLO26s-Pose", "pose"),
                                        ("Qwen3-VL-2B-Instruct", "vision"))}
        catalog = group_applications(host, rk1820_examples.catalog(host, [], installed, 2))
        self.assertEqual(len([r for r in catalog if r.get("targets")]), 3)
        for row, expected in zip(catalog, ("YOLOv5s", "YOLO26s-Pose", "Qwen3-VL-2B-Instruct")):
            self.assertEqual(row["targets"]["rk3588"]["mode"], "download")
            other = row["targets"]["rk1820"]
            self.assertEqual(other["choices"], [expected])
            if row["id"] == "pose":
                self.assertIn("RTSP", other["rtsp"])

    def test_catalog_offers_only_compatible_downloads_before_install(self):
        seed = Path(__file__).resolve().parents[1] / "portal/web/assets/online-models.json"
        packages = [p for p in json.loads(seed.read_text())["packages"] if p["platforms"] == ["RK1820"]]
        offered = {name for name, *_ in rk1820_examples.downloadable()}
        for pkg in packages:
            if pkg["name"] in offered:
                for path in pkg["required_files"]:
                    self.assertIn(Path(path).suffix, {".rknn", ".weight", ".bin", ".gguf", ".json", ".txt", ".safetensors"})
        packages = Catalog._package_rows([], packages)
        host = [dict(id=name, title=name, action="Run", description="", mode="download", state="installable")
                for name in ("video", "chat", "grounding", "depth")]
        rows = group_applications(host, rk1820_examples.catalog(host, packages, {}, 2))
        targets = {r["id"]: r["targets"]["rk1820"] for r in rows if "targets" in r}
        self.assertEqual(set(targets), {"video", "chat", "grounding"})
        self.assertEqual(targets["video"]["state"], "installable")
        self.assertEqual(targets["video"]["choices"], [])
        self.assertEqual(len(targets["video"]["models"]), 4)
        choices = {m["name"]: m for m in targets["chat"]["models"]}
        self.assertEqual(choices["Qwen3-4B"]["cards"], [2])
        self.assertEqual(choices["Qwen3-VL-2B"]["cards"], [1, 2])
        self.assertNotIn("Laya-w8a16-8-512-normal", choices)
        self.assertEqual([s["source"] for s in choices["Qwen2.5-0.5B-Instruct-w4a16-8-36352"]["downloads"]],
                         ["ModelScope", "Hugging Face"])
        for model in choices.values():
            self.assertTrue(all(s["size"] > 0 and s["platforms"] == ["RK1820"] for s in model["downloads"]))
        single = {r["task"]: r for r in rk1820_examples.catalog(host, packages, {}, 1)}
        self.assertNotIn("Qwen3-4B", [m["name"] for m in single["chat"]["models"]])
        self.assertEqual([m["name"] for m in single["grounding"]["models"]], ["Qwen3-VL-2B"])
        self.assertEqual(rk1820_examples.catalog(host, packages, {}, 0), [])

        folder = Path("YOLO26s-640x640-w8a8-1")
        model = rk1820_models.Model("YOLO26s", "detect", (1,), folder, "sample")
        ready = {r["task"]: r for r in rk1820_examples.catalog(host, packages, {"YOLO26s":model}, 2)}
        for task in ("detect", "video"):
            row = ready[task]
            self.assertEqual(row["choices"], ["YOLO26s"])
            self.assertEqual(row["models"][0]["package"], folder.name)
            self.assertNotIn("downloads", row["models"][0])
            self.assertEqual(sum(m["package"] == folder.name for m in row["models"]), 1)
            self.assertTrue(any("downloads" in m for m in row["models"]))

    def test_video_model_and_placement(self):
        name = "YOLOv5s"
        request = dict(model=name, cards=2)
        models = SimpleNamespace(installed=lambda: {name: Model(name)})
        with patch.dict(sys.modules, rk1820_models=models):
            model, cards, devices = select_video("video", request, ("a", None, "c", None))
            self.assertEqual((model.counts, cards, devices), ((1, 2), 2, []))
            with self.assertRaises(ValueError):
                select_video("video", request, (None, "b"))
            with self.assertRaises(ValueError):
                select_video("pose", dict(model=name), ("a",))
            with self.assertRaises(ValueError):
                select_video("video", dict(model="YOLOv6s"), ("a",))

    def test_downloaded_chat_pair_uses_bundled_runner_for_quick_test(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("Qwen3-4B", "Qwen3.5-4B"):
                folder = root / name
                folder.mkdir()
                (folder / ".complete").touch()
                (folder / "context.json").write_text(json.dumps(dict(
                    model=name, native_context_tokens=32768, compiled_context_tokens=32768,
                    verified_context_tokens=32768, verified_cards=[2])))
                model = rk1820_models.Model(name, "chat", (2,), folder, "segments")
                with patch.object(rk1820_models.runtime, "environment", return_value={}):
                    args, env = rk1820_models.command(model, ["a", "b"], "Hi", None, root)
                self.assertEqual(args[0], rk1820_models.TOOLS / "apps" /
                                 ("chat-tail" if name == "Qwen3-4B" else "chat-pair"))
                self.assertEqual("RK1820_TAIL" in env, name == "Qwen3-4B")
                self.assertEqual(args[args.index("--device-id") + 1], "a#b")
                self.assertEqual(args[args.index("--ctx-size") + 1], "2048")
                result = rk1820_models.parse(model, "Hi", "\x1eTOKEN5061\n\x1eTOKEN726973\n", root)
                self.assertEqual(result, {"text": "Paris"})

    def test_qwen3_context_selects_matching_graphs_and_rope(self):
        name = "Qwen3-4B"
        with tempfile.TemporaryDirectory() as tmp, patch.object(rk1820_models, "TOOLS", Path(tmp)):
            folder = Path(tmp) / name
            fast = folder / "2k"
            fast.mkdir(parents=True)
            (folder / ".complete").touch()
            tools = Path(tmp) / "apps"
            tools.mkdir()
            (tools / "chat-pair").write_bytes(b"x")
            for base, window in ((folder, 32768), (fast, 2048)):
                (base / "context.json").write_text(json.dumps(dict(
                    model=name, native_context_tokens=32768, compiled_context_tokens=window,
                    verified_context_tokens=window, verified_cards=[2])))
                for suffix in ("_seg0.rknn", "_seg1.rknn", "_seg0.safetensors"):
                    (base / (name + suffix)).write_bytes(b"x")
            model = rk1820_models.Model(name, "chat", (2,), folder, "segments")
            for ctx in (1024, 2048, 4096, 8192, 16384, 32768):
                chosen = model.for_context(ctx)
                base = fast if ctx <= 2048 else folder
                args = rk1820_models.chat_command(chosen, ["a", "b"], ctx)
                self.assertEqual(args[0], tools / ("chat-pair" if ctx <= 2048 else "chat-tail"))
                for flag in ("--model", "--rope-tensor", "--weight", "--vocab", "--embed"):
                    self.assertEqual(Path(args[args.index(flag) + 1]).parent,
                                     base if flag in ("--model", "--rope-tensor") else folder)
            with patch.object(rk1820_models.runtime, "environment", return_value={}):
                args, env = rk1820_models.command(model, ["a", "b"], "Hi", None, folder)
            self.assertEqual(args[0], tools / "chat-pair")
            self.assertNotIn("RK1820_TAIL", env)
            (fast / (name + "_seg0.safetensors")).unlink()
            self.assertIs(model.for_context(2048), model)

    def test_qwen3_upgrade_only_downloads_added_profile(self):
        seed = Path(__file__).resolve().parents[1] / "portal/web/assets/online-models.json"
        package = next(p for p in json.loads(seed.read_text())["packages"]
                       if p["name"] == "Qwen3-4B" and p["platforms"] == ["RK1820"])
        pin = package["pinned"]
        sizes = {path: s[0] for path, s in pin["files"].items()}
        self.assertEqual(set(package["required_files"]), set(sizes))
        self.assertEqual(package["size"], sum(sizes.values()))
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, AI_CENTER_ROOT=tmp):
            folder = Path(tmp) / "rk1820" / package["name"]
            folder.mkdir(parents=True)
            marker = folder / ".complete"
            marker.write_text(pin["extension"]["from"])
            delta = sum(s for path, s in sizes.items() if path.startswith("2k/"))
            self.assertTrue(0 < delta < 40 * 1024**2)
            self.assertEqual(Catalog._package_rows([], [package])[0]["size"], delta)
            marker.write_text(pin["revision"])
            self.assertEqual(Catalog._package_rows([], [package])[0]["size"], package["size"])

    def test_grounding_distinguishes_no_match_from_invalid_coordinates(self):
        result = '[{"bbox_2d":[306,45,666,775],"label":"coffee cup"}]'
        self.assertEqual(boxes("```json\n" + result + "\n```"), [[306, 45, 666, 775]])
        self.assertEqual(boxes("[]"), [])
        for raw in ("No object", "[{}]", '{"bbox_2d":[120,0,40,80]}',
                    '{"bbox_2d":[0,0,1001,1000]}', '{"bbox_2d":[false,0,10,10]}'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                boxes(raw)

    def test_downloaded_vlm_uses_shared_weights_and_card_specific_graphs(self):
        import rk1820_models as models
        name = "Qwen3-VL-2B-Instruct"
        with tempfile.TemporaryDirectory() as tmp, patch.object(models, "TOOLS", Path(tmp)), \
                patch.dict("os.environ", AI_CENTER_ROOT=tmp):
            root = Path(tmp) / "rk1820/Qwen3-VL-2B"
            single = root / "single-card"
            single.mkdir(parents=True)
            (Path(tmp) / "bin").mkdir()
            (Path(tmp) / "bin/vision-pair").write_bytes(b"x")
            for suffix in ("_seg0.weight", "_seg1.weight", ".tokenizer.gguf", ".embed.bin"):
                (root / (name + suffix)).write_bytes(b"x")
            for folder, count in ((root, 2), (single, 1)):
                for segment in ("_seg0.rknn", "_seg1.rknn"):
                    (folder / (name + segment)).write_bytes(b"x")
                meta = dict(model=name, native_context_tokens=262144, compiled_context_tokens=count * 16384,
                            verified_context_tokens=count * 8192, verified_cards=[count])
                (folder / "context.json").write_text(json.dumps(meta))
            self.assertFalse(list(models.segment_packages(name)))
            (root / ".complete").write_text("version")
            self.assertEqual(list(models.segment_packages(name)), [(16384, root, (2,)), (8192, single, (1,))])
            model = models.Model(name, "vision", (1,), single, "segments")
            args = models.chat_command(model, ["card"])
            self.assertEqual(args[args.index("--model") + 1], single / (name + "_seg0.rknn"))
            self.assertEqual(args[args.index("--weight") + 1], str(root / (name + "_seg0.weight")))
            self.assertTrue(model.encoder.is_file())
            (root / (name + "_seg0.weight")).unlink()
            self.assertFalse(list(models.segment_packages(name)))
